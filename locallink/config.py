from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    brevo_sender_email: str | None = None
    brevo_api_key: SecretStr | None = None
    secure_cookies: bool = False
    offer_signing_key: str | None = None
    run_booking_expiry: bool = False
    booking_timeout_hours: int = Field(default=24, ge=1)
    r2_account_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    r2_bucket: str | None = None
    r2_access_key_id: SecretStr | None = None
    r2_secret_access_key: SecretStr | None = None
    database_url: str = (
        "postgresql+psycopg://locallink:locallink_dev@127.0.0.1:15432/locallink"
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    @model_validator(mode="after")
    def validate_photo_storage(self):
        settings = (
            self.r2_account_id,
            self.r2_bucket,
            self.r2_access_key_id,
            self.r2_secret_access_key,
        )
        if any(settings) and not all(settings):
            raise ValueError(
                "Set all four R2 settings to enable portfolio photo storage"
            )
        return self
