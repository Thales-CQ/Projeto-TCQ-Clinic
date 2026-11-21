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


EXPECTED_COLUMNS = {
    "id", "actor_user_id", "action", "entity_type", "entity_id", "result",
    "details", "occurred_at",
}

INDEXES = (
    ("ix_audit_events_actor_user_id", ["actor_user_id"]),
    ("ix_audit_events_action", ["action"]),
    ("ix_audit_events_entity", ["entity_type", "entity_id"]),
    ("ix_audit_events_occurred_at", ["occurred_at"]),
)


def upgrade():
    # DDL do MySQL não é transacional: uma falha pode deixar parte aplicada.
    connection = op.get_bind()
    inspector = sa.inspect(connection)

    if "audit_events" not in inspector.get_table_names():
        op.create_table(
            "audit_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("actor_user_id", sa.Integer(),
                      sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("action", sa.String(length=80), nullable=False),
            sa.Column("entity_type", sa.String(length=60), nullable=False),
            sa.Column("entity_id", sa.String(length=60), nullable=True),
            sa.Column("result", sa.String(length=20), nullable=False),
            sa.Column("details", sa.JSON(), nullable=True),
            sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False,
                      server_default=sa.func.current_timestamp()),
        )
        inspector = sa.inspect(connection)
    else:
        existing = {column["name"] for column in inspector.get_columns("audit_events")}
        missing = EXPECTED_COLUMNS - existing
        if missing:
            raise RuntimeError(
                "Estado parcial de audit_events; colunas ausentes: "
                + ", ".join(sorted(missing))
            )

    indexes = inspector.get_indexes("audit_events")
    existing_names = {index["name"] for index in indexes}
    covered_columns = {tuple(index["column_names"]) for index in indexes}
    for name, columns in INDEXES:
        # No MySQL a foreign key já cria índice em actor_user_id; recriá-lo
        # apenas desperdiça espaço e tempo de escrita.
        if name in existing_names or tuple(columns) in covered_columns:
            continue
        op.create_index(name, "audit_events", columns)


def downgrade():
    # No MySQL o índice de actor_user_id é necessário pela FK; remover a tabela
    # já remove o índice e a constraint na ordem correta.
    op.drop_table("audit_events", if_exists=True)
