"""Enable GiST equality support for future booking overlap constraints."""

from alembic import op

revision = "0001_enable_btree_gist"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")


def downgrade() -> None:
    # Leave the extension available because the database may have installed it already.
    pass
