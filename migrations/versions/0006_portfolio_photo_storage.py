"""Support private object storage for public portfolio photos."""

import sqlalchemy as sa
from alembic import op

revision = "0006_portfolio_photo_storage"
down_revision = "0005_booking_reviews"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("proofs", sa.Column("object_key", sa.String(100)))
    op.alter_column("proofs", "content", existing_type=sa.LargeBinary(), nullable=True)
    op.create_check_constraint(
        "proof_has_one_storage_location",
        "proofs",
        "(content IS NULL) <> (object_key IS NULL)",
    )


def downgrade():
    if op.get_bind().scalar(
        sa.text("SELECT 1 FROM proofs WHERE object_key IS NOT NULL LIMIT 1")
    ):
        raise RuntimeError("Restore R2 photo bytes to the database before downgrading")
    op.drop_constraint("proof_has_one_storage_location", "proofs", type_="check")
    op.alter_column("proofs", "content", existing_type=sa.LargeBinary(), nullable=False)
    op.drop_column("proofs", "object_key")
