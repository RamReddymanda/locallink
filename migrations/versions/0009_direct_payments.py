"""Record direct payment declarations against an approved booking quote."""

import sqlalchemy as sa
from alembic import op

revision = "0009_direct_payments"
down_revision = "0008_visit_location"


def upgrade():
    op.create_table(
        "direct_payments",
        sa.Column("booking_id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(18, 2), nullable=False),
        sa.Column("reported_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True)),
        sa.ForeignKeyConstraint(
            ["booking_id", "revision"],
            ["booking_quotes.booking_id", "booking_quotes.revision"],
        ),
        sa.CheckConstraint("amount > 0", name="positive_direct_payment"),
    )


def downgrade():
    op.drop_table("direct_payments")
