"""Create accounts, catalog, listings and independent reviews."""

import sqlalchemy as sa
from alembic import op

revision = "0002_accounts_catalog"
down_revision = "0001_enable_btree_gist"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "categories",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "name",
            sa.String(length=120),
            nullable=False,
            primary_key=False,
            unique=True,
        ),
        sa.Column("active", sa.Boolean(), nullable=False, primary_key=False),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "email",
            sa.String(length=254),
            nullable=False,
            primary_key=False,
            unique=True,
        ),
        sa.Column("name", sa.String(length=120), nullable=False, primary_key=False),
        sa.Column("password_hash", sa.Text(), nullable=False, primary_key=False),
        sa.Column("roles", sa.JSON(), nullable=False, primary_key=False),
    )
    op.create_table(
        "category_suggestions",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "owner_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False, primary_key=False),
        sa.Column("status", sa.String(length=20), nullable=False, primary_key=False),
    )
    op.create_table(
        "listings",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "owner_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("categories.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("title", sa.String(length=120), nullable=False, primary_key=False),
        sa.Column("description", sa.Text(), nullable=False, primary_key=False),
        sa.Column("experience", sa.Integer(), nullable=False, primary_key=False),
        sa.Column("area", sa.String(length=120), nullable=False, primary_key=False),
        sa.Column(
            "price",
            sa.Numeric(precision=12, scale=2),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("unit", sa.String(length=20), nullable=False, primary_key=False),
        sa.Column("details", sa.Text(), nullable=False, primary_key=False),
        sa.Column("service_ids", sa.JSON(), nullable=False, primary_key=False),
        sa.Column("custom_services", sa.JSON(), nullable=False, primary_key=False),
        sa.Column("status", sa.String(length=20), nullable=False, primary_key=False),
        sa.Column("active", sa.Boolean(), nullable=False, primary_key=False),
    )
    op.create_table(
        "login_sessions",
        sa.Column("token_hash", sa.String(length=64), nullable=False, primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("csrf", sa.String(length=64), nullable=False, primary_key=False),
        sa.Column("expires", sa.Integer(), nullable=False, primary_key=False),
    )
    op.create_table(
        "services",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("categories.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False, primary_key=False),
        sa.Column(
            "key", sa.String(length=250), nullable=False, primary_key=False, unique=True
        ),
        sa.Column("active", sa.Boolean(), nullable=False, primary_key=False),
    )
    op.create_table(
        "reviews",
        sa.Column("id", sa.Integer(), nullable=False, primary_key=True),
        sa.Column(
            "listing_id",
            sa.Integer(),
            sa.ForeignKey("listings.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column(
            "reviewer_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=False,
            primary_key=False,
        ),
        sa.Column("decision", sa.String(length=20), nullable=False, primary_key=False),
        sa.Column("reason", sa.Text(), nullable=False, primary_key=False),
        sa.Column("date", sa.String(length=40), nullable=False, primary_key=False),
    )


def downgrade():
    op.drop_table("reviews")
    op.drop_table("services")
    op.drop_table("login_sessions")
    op.drop_table("listings")
    op.drop_table("category_suggestions")
    op.drop_table("users")
    op.drop_table("categories")
