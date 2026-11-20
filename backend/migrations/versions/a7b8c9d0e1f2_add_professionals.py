"""Add professionals and their permission catalog.

Revision ID: a7b8c9d0e1f2
Revises: f3a4b5c6d7e8
"""
from alembic import op
import sqlalchemy as sa


revision = "a7b8c9d0e1f2"
down_revision = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None


PERMISSIONS = (
    ("professionals.view", "Consultar profissionais"),
    ("professionals.create", "Cadastrar profissionais"),
    ("professionals.update", "Editar profissionais"),
    ("professionals.change_status", "Alterar status de profissionais"),
)


def _create_professionals_table():
    op.create_table(
        "professionals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("registration_number", sa.String(length=40), nullable=False, unique=True),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("phone", sa.String(length=20), nullable=True),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=True,
            unique=True,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False,
                  server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
    )


def upgrade():
    connection = op.get_bind()
    # The patient-record migrations deliberately tolerate a DDL-only retry: a
    # failed deploy may leave the schema applied while Alembic's marker lags.
    # Keep this migration equally resumable from that state.
    inspector = sa.inspect(connection)
    if "professionals" not in set(inspector.get_table_names()):
        _create_professionals_table()
    existing_indexes = {
        index["name"] for index in sa.inspect(connection).get_indexes("professionals")
    }
    if "ix_professionals_registration_number" not in existing_indexes:
        op.create_index(
            "ix_professionals_registration_number",
            "professionals",
            ["registration_number"],
            unique=True,
        )
    if "ix_professionals_user_id" not in existing_indexes:
        op.create_index(
            "ix_professionals_user_id", "professionals", ["user_id"], unique=True
        )

    admin_id = connection.execute(sa.text(
        "SELECT id FROM profiles WHERE name = :name"
    ), {"name": "Administrador"}).scalar_one_or_none()
    if admin_id is not None:
        for code, description in PERMISSIONS:
            permission_id = connection.execute(sa.text(
                "SELECT id FROM permissions WHERE code = :code"
            ), {"code": code}).scalar_one_or_none()
            if permission_id is None:
                permission_id = connection.execute(sa.text(
                    "INSERT INTO permissions (code, description) VALUES (:code, :description)"
                ), {"code": code, "description": description}).lastrowid
            linked = connection.execute(sa.text(
                "SELECT 1 FROM profile_permissions "
                "WHERE profile_id = :profile_id AND permission_id = :permission_id"
            ), {"profile_id": admin_id, "permission_id": permission_id}).scalar_one_or_none()
            if linked is None:
                connection.execute(sa.text(
                    "INSERT INTO profile_permissions (profile_id, permission_id) "
                    "VALUES (:profile_id, :permission_id)"
                ), {"profile_id": admin_id, "permission_id": permission_id})


def downgrade():
    connection = op.get_bind()
    codes = [code for code, _ in PERMISSIONS]
    ids = [row[0] for row in connection.execute(sa.text(
        "SELECT id FROM permissions WHERE code IN :codes"
    ).bindparams(sa.bindparam("codes", expanding=True)), {"codes": codes}).all()]
    if ids:
        connection.execute(sa.text(
            "DELETE FROM profile_permissions WHERE permission_id IN :ids"
        ).bindparams(sa.bindparam("ids", expanding=True)), {"ids": ids})
        connection.execute(sa.text(
            "DELETE FROM permissions WHERE id IN :ids"
        ).bindparams(sa.bindparam("ids", expanding=True)), {"ids": ids})
    op.drop_index("ix_professionals_user_id", table_name="professionals")
    op.drop_index("ix_professionals_registration_number", table_name="professionals")
    op.drop_table("professionals")
