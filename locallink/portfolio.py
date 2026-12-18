import base64
import logging
from contextlib import closing
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException
from sqlalchemy import select

from locallink.models import Proof

logger = logging.getLogger(__name__)


class R2Portfolio:
    def __init__(self, settings):
        self.bucket = settings.r2_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=f"https://{settings.r2_account_id}.r2.cloudflarestorage.com",
            region_name="auto",
            aws_access_key_id=settings.r2_access_key_id.get_secret_value(),
            aws_secret_access_key=settings.r2_secret_access_key.get_secret_value(),
            config=Config(
                connect_timeout=3,
                read_timeout=5,
                retries={"mode": "standard", "total_max_attempts": 2},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def upload(self, content: bytes, content_type: str) -> str:
        key = f"portfolio/{uuid4().hex}"
        try:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=content, ContentType=content_type
            )
        except (BotoCoreError, ClientError) as error:
            logger.warning("Portfolio upload failed: %s", type(error).__name__)
            raise HTTPException(
                503, "Photo storage is temporarily unavailable"
            ) from None
        return key

    def verify(self):
        """Round-trip one disposable PNG using the same client as public photos."""
        content = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
            "+A8AAQUBAScY42YAAAAASUVORK5CYII="
        )
        key = self.upload(content, "image/png")
        try:
            if self.read(key) != content:
                raise HTTPException(503, "Photo storage returned different bytes")
        finally:
            try:
                self.client.delete_object(Bucket=self.bucket, Key=key)
            except (BotoCoreError, ClientError):
                raise HTTPException(
                    503, f"Could not remove verification object {key}"
                ) from None

    def read(self, key: str) -> bytes:
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
            with closing(response["Body"]) as body:
                return body.read()
        except (BotoCoreError, ClientError) as error:
            logger.warning("Portfolio download failed: %s", type(error).__name__)
            raise HTTPException(
                503, "Photo storage is temporarily unavailable"
            ) from None


def proof_bytes(proof, store):
    if proof.object_key is None:
        return proof.content
    if store is None:
        raise HTTPException(503, "Photo storage is temporarily unavailable")
    return store.read(proof.object_key)


def portfolio_ids(db, listing_ids):
    if not listing_ids:
        return {}
    photos = {}
    for listing_id, proof_id in db.execute(
        select(Proof.listing_id, Proof.id)
        .where(
            Proof.listing_id.in_(listing_ids),
            Proof.kind == "photo",
            Proof.public_requested,
        )
        .order_by(Proof.id)
    ):
        photos.setdefault(listing_id, []).append(proof_id)
    return photos
