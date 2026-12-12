from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    secure_cookies: bool = False
    offer_signing_key: str | None = None
    run_booking_expiry: bool = False
    booking_timeout_hours: int = Field(default=24, ge=1)
    database_url: str = (
        "postgresql+psycopg://locallink:locallink_dev@127.0.0.1:15432/locallink"
    )

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )
