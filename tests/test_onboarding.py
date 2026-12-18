import base64
from io import BytesIO

import pytest
from botocore.response import StreamingBody
from botocore.stub import ANY, Stubber
from sqlalchemy import select
from sqlalchemy.orm import Session

from locallink.config import Settings
from locallink.models import Category, Proof, Service
from locallink.portfolio import R2Portfolio


def post(client, path, data):
    return client.post(
        "/api" + path, json=data, headers={"X-Requested-With": "LocalLink"}
    )


def register(client, email="pro@example.test", role="professional"):
    client.site = "customer" if role == "customer" else "workspace"
    response = client.verified_registration(
        "/api/auth/register",
        headers={"X-Requested-With": "LocalLink"},
        json=dict(
            email=email,
            name="Fictional Provider",
            password="fictional-test-password",
            role=role,
        ),
    )
    assert response.status_code == 201, response.text
    client.headers["X-CSRF-Token"] = response.json()["csrf"]
    return response.json()


def admin_login(client):
    client.site = "workspace"
    response = post(
        client,
        "/auth/login",
        dict(email="admin@example.test", password="fictional-test-password"),
    )
    assert response.status_code == 200
    client.headers["X-CSRF-Token"] = response.json()["csrf"]


def listing_payload(client):
    category = next(
        c for c in client.get("/api/catalog").json() if c["name"] == "education"
    )
    return dict(
        category_id=category["id"],
        title="Algebra tutoring",
        description="Fictional teaching services.",
        experience=3,
        area="Demo town",
        price="400.00",
        unit="hour",
        service_ids=[],
        custom_services=["Algebra"],
    )


@pytest.mark.parametrize(
    ("first_role", "second_role"),
    [("customer", "professional"), ("professional", "customer")],
)
def test_dual_enrollment_csrf_and_authorization(app, first_role, second_role):
    _, client = app
    assert client.get("/api/professional/listings").status_code == 401
    assert (
        post(
            client,
            "/auth/register",
            dict(
                email="evil@example.test",
                name="Test",
                password="fictional-test-password",
                role="admin",
            ),
        ).status_code
        == 422
    )
    user = register(client, role=first_role)["user"]
    assert client.get("/api/admin/listings").status_code == 403
    professional_access = 200 if first_role == "professional" else 403
    assert client.get("/api/professional/listings").status_code == professional_access

    assert post(client, "/auth/enroll", {"role": second_role}).status_code == 403
    first_site = client.site
    client.site = "customer" if second_role == "customer" else "workspace"
    assert client.get("/api/auth/me").status_code == 401
    second_session = post(
        client,
        "/auth/login",
        {"email": user["email"], "password": "fictional-test-password"},
    )
    assert second_session.status_code == 200
    assert second_session.json()["user"] == {**user, "roles": []}
    client.headers["X-CSRF-Token"] = second_session.json()["csrf"]
    enrolled = post(client, "/auth/enroll", {"role": second_role})
    assert enrolled.status_code == 200
    assert enrolled.json() == {**user, "roles": [second_role]}
    repeated = post(client, "/auth/enroll", {"role": second_role})
    assert repeated.status_code == 200
    assert repeated.json() == enrolled.json()
    assert client.get("/api/auth/me").json()["user"] == enrolled.json()
    assert client.get("/api/professional/listings").status_code == (
        200 if second_role == "professional" else 403
    )
    assert client.get("/api/admin/listings").status_code == 403
    client.headers["X-CSRF-Token"] = "wrong"
    assert post(client, "/auth/logout", {}).status_code == 403
    client.headers["X-CSRF-Token"] = client.get("/api/auth/me").json()["csrf"]
    assert post(client, "/auth/logout", {}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    client.site = first_site
    assert client.get("/api/auth/me").json()["user"] == user


def test_independent_review_custom_services_and_privacy(app):
    application, client = app
    register(client)
    payload = listing_payload(client)
    first_submission = post(client, "/professional/listings", payload)
    assert first_submission.status_code == 201, first_submission.text
    first = first_submission.json()["id"]
    assert first_submission.json()["status"] == "pending"
    labour = next(c for c in client.get("/api/catalog").json() if c["name"] == "labour")
    plumbing = next(s for s in labour["services"] if s["name"] == "Plumbing")
    second_submission = post(
        client,
        "/professional/listings",
        {
            **payload,
            "category_id": labour["id"],
            "title": "Plumbing visit",
            "description": "Fictional plumbing services.",
            "unit": "visit",
            "service_ids": [plumbing["id"]],
            "custom_services": [],
        },
    )
    assert second_submission.status_code == 201, second_submission.text
    second = second_submission.json()["id"]
    own_listings = client.get("/api/professional/listings").json()
    assert {item["id"]: item["title"] for item in own_listings} == {
        first: "Algebra tutoring",
        second: "Plumbing visit",
    }
    assert client.get("/api/listings").json() == []
    register(client, email="other@example.test")
    assert client.get("/api/professional/listings").json() == []
    admin_login(client)
    assert (
        post(
            client, f"/admin/listings/{first}/review", {"decision": "approved"}
        ).status_code
        == 422
    )
    service = post(
        client,
        "/admin/services",
        {"category_id": payload["category_id"], "name": "Algebra"},
    ).json()
    duplicate = post(
        client,
        "/admin/services",
        {"category_id": payload["category_id"], "name": " algebra "},
    ).json()
    assert duplicate["id"] == service["id"]
    result = post(
        client,
        f"/admin/listings/{first}/review",
        {"decision": "approved", "resolutions": {"Algebra": service["id"]}},
    )
    assert result.status_code == 200, result.text
    public = client.get("/api/listings").json()
    assert [p["id"] for p in public] == [first]
    assert "email" not in public[0] and "custom_services" not in public[0]
    queue = client.get("/api/admin/listings")
    assert queue.status_code == 200
    assert {item["id"]: item["status"] for item in queue.json()} == {
        first: "approved",
        second: "pending",
    }
    with Session(application.state.engine) as db:
        db.get(Service, service["id"]).active = False
        db.commit()
    assert client.get("/api/listings").json() == []


def test_invalid_service_and_category_suggestion(app):
    application, client = app
    register(client)
    payload = listing_payload(client)
    with Session(application.state.engine) as db:
        service = db.scalar(
            select(Service).join(Category).where(Category.name == "labour")
        )
        payload["service_ids"] = [service.id]
    assert post(client, "/professional/listings", payload).status_code == 422
    payload["service_ids"] = []
    payload["custom_services"] = []
    assert post(client, "/professional/listings", payload).status_code == 422
    suggestion = post(
        client, "/professional/category-suggestions", {"name": "Personal care"}
    )
    assert suggestion.status_code == 201
    assert suggestion.json() == {"status": "pending"}
    assert post(client, "/auth/enroll", {"role": "admin"}).status_code == 422
    assert client.get("/api/admin/category-suggestions").status_code == 403
    assert "personal care" not in {c["name"] for c in client.get("/api/catalog").json()}
    admin_login(client)
    queue = client.get("/api/admin/category-suggestions")
    assert queue.status_code == 200
    assert [(item["name"], item["status"]) for item in queue.json()] == [
        ("Personal care", "pending")
    ]


def test_private_proof_and_owner_corrections(app):
    _, client = app
    register(client)
    payload = listing_payload(client)
    listing_id = post(client, "/professional/listings", payload).json()["id"]
    proof = dict(
        filename="fictional.pdf",
        kind="certificate",
        content_type="application/pdf",
        content=base64.b64encode(b"%PDF-fictional test fixture").decode(),
    )
    assert (
        post(client, f"/professional/listings/{listing_id}/proofs", proof).status_code
        == 201
    )
    proof_id = client.get("/api/professional/listings").json()[0]["proofs"][0]["id"]
    assert client.get(f"/api/proofs/{proof_id}").status_code == 200
    assert client.get(f"/api/portfolio/{proof_id}").status_code == 404
    assert (
        post(
            client,
            f"/professional/listings/{listing_id}/proofs",
            {**proof, "public_requested": True},
        ).status_code
        == 422
    )
    register(client, email="stranger@example.test")
    assert client.get(f"/api/proofs/{proof_id}").status_code == 404
    assert (
        client.put(f"/api/professional/listings/{listing_id}", json=payload).status_code
        == 404
    )
    admin_login(client)
    assert client.get(f"/api/proofs/{proof_id}").status_code == 200
    assert (
        post(
            client,
            f"/admin/listings/{listing_id}/review",
            {"decision": "changes_requested", "reason": "Explain the scope"},
        ).status_code
        == 200
    )
    response = post(
        client,
        "/auth/login",
        dict(email="pro@example.test", password="fictional-test-password"),
    )
    client.headers["X-CSRF-Token"] = response.json()["csrf"]
    assert (
        client.put(f"/api/professional/listings/{listing_id}", json=payload).status_code
        == 200
    )
    result = client.get("/api/professional/listings").json()[0]
    assert result["status"] == "pending"
    assert result["reviews"][0]["reason"] == "Explain the scope"


PHOTO_BYTES = b"\x89PNG\r\n\x1a\nfictional fixture"


@pytest.fixture
def r2_store(app, monkeypatch):
    application, _ = app
    store = R2Portfolio(
        Settings(
            r2_account_id="a" * 32,
            r2_bucket="fictional-photos",
            r2_access_key_id="fictional-access-key",
            r2_secret_access_key="fictional-secret-key",
        )
    )
    monkeypatch.setattr(application.state, "portfolio_store", store)
    with Stubber(store.client) as stub:
        yield store, stub
        stub.assert_no_pending_responses()


@pytest.mark.parametrize("storage", ["database", "r2"])
def test_portfolio_requires_approval_and_owner_consent(app, storage, request):
    application, client = app
    register(client)
    payload = listing_payload(client)
    listing_id = post(client, "/professional/listings", payload).json()["id"]
    photo = dict(
        filename="fictional.png",
        kind="photo",
        content_type="image/png",
        content=base64.b64encode(PHOTO_BYTES).decode(),
        public_requested=True,
    )
    if storage == "r2":
        store, stub = request.getfixturevalue("r2_store")
        stub.add_response(
            "put_object",
            {},
            {
                "Bucket": store.bucket,
                "Key": ANY,
                "Body": PHOTO_BYTES,
                "ContentType": "image/png",
            },
        )
    assert (
        post(client, f"/professional/listings/{listing_id}/proofs", photo).status_code
        == 201
    )
    proof_id = client.get("/api/professional/listings").json()[0]["proofs"][0]["id"]
    assert client.get(f"/api/portfolio/{proof_id}").status_code == 404
    with Session(application.state.engine) as db:
        proof = db.get(Proof, proof_id)
        key = proof.object_key
        assert bool(key) == (storage == "r2")
        assert proof.content == (None if key else PHOTO_BYTES)
    assert (
        post(
            client,
            f"/professional/listings/{listing_id}/proofs",
            {**photo, "filename": "private.png", "public_requested": False},
        ).status_code
        == 201
    )
    private_id = client.get("/api/professional/listings").json()[0]["proofs"][-1]["id"]
    assert client.get(f"/api/proofs/{private_id}").content == PHOTO_BYTES
    admin_login(client)
    service = post(
        client,
        "/admin/services",
        dict(category_id=payload["category_id"], name="Algebra"),
    ).json()
    assert (
        post(
            client,
            f"/admin/listings/{listing_id}/review",
            dict(decision="approved", resolutions={"Algebra": service["id"]}),
        ).status_code
        == 200
    )
    if key:
        stub.add_response(
            "get_object",
            {"Body": StreamingBody(BytesIO(PHOTO_BYTES), len(PHOTO_BYTES))},
            {"Bucket": store.bucket, "Key": key},
        )
    response = client.get(f"/api/portfolio/{proof_id}")
    assert response.status_code == 200
    assert response.content == PHOTO_BYTES
    assert response.headers["cache-control"] == "no-store"
    assert client.get(f"/api/portfolio/{private_id}").status_code == 404
    assert client.get("/api/listings").json()[0]["portfolio"] == [proof_id]
    assert (
        post(
            client,
            f"/admin/listings/{listing_id}/review",
            dict(decision="hidden", reason="Withdrawn"),
        ).status_code
        == 200
    )
    assert client.get(f"/api/portfolio/{proof_id}").status_code == 404


def test_r2_upload_failure_leaves_the_listing_and_proofs_intact(app, r2_store):
    _, client = app
    store, stub = r2_store
    register(client)
    listing_id = post(client, "/professional/listings", listing_payload(client)).json()[
        "id"
    ]
    stub.add_client_error(
        "put_object",
        service_error_code="ServiceUnavailable",
        http_status_code=503,
        expected_params={
            "Bucket": store.bucket,
            "Key": ANY,
            "Body": PHOTO_BYTES,
            "ContentType": "image/png",
        },
    )
    response = post(
        client,
        f"/professional/listings/{listing_id}/proofs",
        {
            "filename": "fictional.png",
            "kind": "photo",
            "content_type": "image/png",
            "content": base64.b64encode(PHOTO_BYTES).decode(),
            "public_requested": True,
        },
    )
    assert response.status_code == 503
    [listing] = client.get("/api/professional/listings").json()
    assert listing["proofs"] == []
    assert listing["status"] == "pending"


@pytest.mark.parametrize("mismatch", [False, True])
def test_private_portfolio_probe_cleans_up(r2_store, monkeypatch, mismatch):
    from fastapi import HTTPException

    store, stub = r2_store
    written = {}

    def capture(**kwargs):
        written.update(kwargs)

    monkeypatch.setattr(store.client, "put_object", capture)

    def read(**kwargs):
        assert kwargs == {"Bucket": store.bucket, "Key": written["Key"]}
        assert written["ContentType"] == "image/png"
        content = b"wrong" if mismatch else written["Body"]
        return {"Body": BytesIO(content)}

    monkeypatch.setattr(store.client, "get_object", read)
    monkeypatch.setattr(
        store.client, "delete_object", lambda **kwargs: written.update(deleted=kwargs)
    )
    if mismatch:
        with pytest.raises(HTTPException, match="different bytes"):
            store.verify()
    else:
        store.verify()
    assert written["deleted"] == {"Bucket": store.bucket, "Key": written["Key"]}
