"""Professional work locality and private visit address."""

import sqlalchemy as sa
from alembic import op

revision = "0008_visit_location"
down_revision = "0007_email_verification"


def upgrade():
    op.add_column(
        "listings",
        sa.Column(
            "base_area_id",
            sa.Integer(),
            sa.ForeignKey("service_areas.id", name="fk_listing_base_area"),
        ),
    )
    op.add_column("bookings", sa.Column("visit_address", sa.String(300)))


def downgrade():
    op.drop_column("bookings", "visit_address")
    op.drop_constraint("fk_listing_base_area", "listings", type_="foreignkey")
    op.drop_column("listings", "base_area_id")
