"""Add customer reviews for completed bookings."""

import sqlalchemy as sa
from alembic import op

revision = "0005_booking_reviews"
down_revision = "0004_bookings"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "booking_reviews",
        sa.Column(
            "booking_id", sa.Integer(), sa.ForeignKey("bookings.id"), primary_key=True
        ),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "rating BETWEEN 1 AND 5", name="valid_booking_review_rating"
        ),
    )


def downgrade():
    op.drop_table("booking_reviews")
