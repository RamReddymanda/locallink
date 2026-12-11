"""Store private review proofs."""

import sqlalchemy as sa
from alembic import op

revision = "0003_private_proofs"
down_revision = "0002_accounts_catalog"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "proofs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "listing_id", sa.Integer(), sa.ForeignKey("listings.id"), nullable=False
        ),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("filename", sa.String(150), nullable=False),
        sa.Column("content_type", sa.String(40), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("public_requested", sa.Boolean(), nullable=False),
    )


def downgrade():
    op.drop_table("proofs")
