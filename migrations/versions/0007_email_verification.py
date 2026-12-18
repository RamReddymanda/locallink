"""Verify email before granting self-service sessions."""

import sqlalchemy as sa
from alembic import op

revision = "0007_email_verification"
down_revision = "0006_portfolio_photo_storage"


def upgrade():
    op.add_column(
        "users",
        sa.Column(
            "email_status", sa.String(16), nullable=False, server_default="pending"
        ),
    )
    op.execute("""UPDATE users SET email_status='provisioned'
                  WHERE roles::jsonb @> '["admin"]'::jsonb""")
    op.execute(
        "DELETE FROM login_sessions WHERE user_id IN (SELECT id FROM users WHERE email_status='pending')"
    )
    for name, column in (
        ("auth_limits", sa.Column("attempts", sa.Integer, nullable=False)),
        ("email_challenges", sa.Column("digest", sa.String(64), nullable=False)),
    ):
        op.create_table(
            name,
            sa.Column("key", sa.String(64), primary_key=True),
            column,
            sa.Column("expires", sa.Integer, nullable=False, index=True),
        )


def downgrade():
    op.drop_table("email_challenges")
    op.drop_table("auth_limits")
    op.drop_column("users", "email_status")
