"""Add basic audit events for sensitive actions.

Revision ID: e5f6a7b8c9d0
Revises: c2d3e4f5a6b7
"""
from alembic import op
import sqlalchemy as sa


revision = "e5f6a7b8c9d0"
down_revision = "c2d3e4f5a6b7"
branch_labels = None
depends_on = None


INDEXES = (
    ("ix_audit_events_actor_user_id", ["actor_user_id"]),
    ("ix_audit_events_action", ["action"]),
    ("ix_audit_events_entity", ["entity_type", "entity_id"]),
)


def _index_exists(connection, name):
    return name in {
        index["name"] for index in sa.inspect(connection).get_indexes("audit_events")
    }


def upgrade():
    # DDL do MySQL não é transacional: uma falha pode deixar parte aplicada.
    op.create_table(
        "audit_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("entity_type", sa.String(length=60), nullable=False),
        sa.Column("entity_id", sa.String(length=60), nullable=True),
        sa.Column("result", sa.String(length=20), nullable=False),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        if_not_exists=True,
    )
    connection = op.get_bind()
    for name, columns in INDEXES + (("ix_audit_events_occurred_at", ["occurred_at"]),):
        if not _index_exists(connection, name):
            op.create_index(name, "audit_events", columns)


def downgrade():
    # No MySQL o índice de actor_user_id é necessário pela FK; remover a tabela
    # já remove o índice e a constraint na ordem correta.
    op.drop_table("audit_events", if_exists=True)
