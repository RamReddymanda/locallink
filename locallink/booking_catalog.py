from decimal import Decimal
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import delete, select, text

from locallink.booking_models import ListingServiceArea, PriceOption, ServiceArea
from locallink.models import User

CATALOG_LOCK = 70124


def catalog_lock(db, exclusive=False):
    if db.bind.dialect.name == "postgresql":
        sql = (
            "SELECT pg_advisory_xact_lock(:key)"
            if exclusive
            else "SELECT pg_advisory_xact_lock_shared(:key)"
        )
        db.execute(text(sql), {"key": CATALOG_LOCK})


def professional_lock(db, professional_id):
    catalog_lock(db)
    db.execute(
        select(User.id)
        .where(User.id == professional_id)
        .with_for_update(key_share=True)
    )


class PriceInput(BaseModel):
    kind: Literal["hourly", "fixed", "quote_required"]
    title: str = Field(min_length=1, max_length=120)
    amount: Decimal | None = Field(default=None, gt=0, le=99999999, decimal_places=2)
    visit_fee: Decimal | None = Field(default=None, gt=0, le=99999999, decimal_places=2)
    price_scope: Literal["labour", "whole_job", "assessment", "unspecified"]
    service_ids: list[int] = Field(default_factory=list, max_length=20)
    included_scope: str = Field(default="", max_length=3000)
    exclusions: str = Field(default="", max_length=3000)

    @model_validator(mode="after")
    def valid_amount(self):
        if (self.kind == "quote_required") != (self.amount is None):
            raise ValueError("Set an amount for hourly and fixed pricing only")
        if self.visit_fee is not None and self.kind != "quote_required":
            raise ValueError("A visit fee can only accompany a custom quote")
        return self


def listing_terms(db, listing, data):
    if data.base_area_id is not None and data.base_area_id not in (
        data.service_area_ids or []
    ):
        raise HTTPException(422, "Choose a work base in your service areas")
    if data.service_area_ids is not None:
        areas = set(data.service_area_ids)
        valid = set(
            db.scalars(
                select(ServiceArea.id).where(
                    ServiceArea.id.in_(areas), ServiceArea.active
                )
            )
        )
        if valid != areas:
            raise HTTPException(422, "Select active service areas")
        db.execute(
            delete(ListingServiceArea).where(
                ListingServiceArea.listing_id == listing.id
            )
        )
        db.add_all(
            ListingServiceArea(listing_id=listing.id, area_id=area) for area in areas
        )

    listing.base_area_id = data.base_area_id
    options = data.price_options
    if options is None:
        kinds = {
            "hour": "hourly",
            "service": "fixed",
            "visit": "quote_required",
            None: "quote_required",
        }
        options = [
            PriceInput(
                title={
                    "hour": "Hourly work",
                    "service": "Fixed service",
                    "visit": "Assessment and quote",
                    None: "Custom estimate",
                }[data.unit],
                kind=kinds[data.unit],
                amount=data.price if data.unit in {"hour", "service"} else None,
                visit_fee=data.price if data.unit == "visit" else None,
                price_scope="assessment" if data.unit == "visit" else "unspecified",
                included_scope=data.details,
            )
        ]
    for option in options:
        if not set(option.service_ids).issubset(data.service_ids):
            raise HTTPException(
                422, "Pricing options must use services from this listing"
            )
    for old in db.scalars(
        select(PriceOption).where(
            PriceOption.listing_id == listing.id, PriceOption.active
        )
    ):
        old.active = False
    db.add_all(
        PriceOption(listing_id=listing.id, **option.model_dump()) for option in options
    )


def option_data(option):
    return {
        "id": option.id,
        "kind": option.kind,
        "title": option.title,
        "amount": str(option.amount) if option.amount is not None else None,
        "visit_fee": str(option.visit_fee) if option.visit_fee is not None else None,
        "price_scope": option.price_scope,
        "included_scope": option.included_scope,
        "exclusions": option.exclusions,
        "service_ids": option.service_ids,
        "currency": "INR",
    }
