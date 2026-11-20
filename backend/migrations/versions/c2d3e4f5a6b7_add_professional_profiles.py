"""Add professional profiles, registration catalogs and reference catalogs.

Revision ID: c2d3e4f5a6b7
Revises: a7b8c9d0e1f2
"""
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa


revision = "c2d3e4f5a6b7"
down_revision = "a7b8c9d0e1f2"
branch_labels = None
depends_on = None


PERMISSIONS = (
    ("professions.view", "Consultar profissões e conselhos"),
    ("professions.update", "Configurar exigência de registro por profissão"),
    ("system_settings.view", "Consultar configurações do sistema"),
    ("system_settings.update", "Alterar configurações do sistema"),
    ("specialties.view", "Consultar especialidades"),
    ("specialties.create", "Cadastrar especialidades"),
    ("specialties.update", "Editar especialidades"),
    ("specialties.change_status", "Alterar status de especialidades"),
    ("reference_catalogs.view", "Consultar catálogos de referência"),
    ("reference_catalogs.configure", "Configurar catálogos de referência"),
    ("reference_catalogs.refresh", "Atualizar catálogos de referência"),
    ("registrations.verify", "Conferir registro profissional"),
)

PROFESSIONS = (
    ("Medicina", "MED", True),
    ("Psicologia", "PSI", False),
    ("Nutrição", "NUT", False),
    ("Odontologia", "ODO", False),
    ("Enfermagem", "ENF", False),
    ("Farmácia", "FAR", False),
    ("Fisioterapia", "FIS", False),
)

# (profissão, código, UF, nome, pattern, máscara, URL de conferência manual)
REGISTRATION_BODIES = (
    ("MED", "CRM", None, "Conselho Regional de Medicina", r"\d{3,8}", "######", None),
    ("PSI", "CRP", None, "Conselho Regional de Psicologia", r"\d{4,8}", "######", None),
    ("NUT", "CRN", None, "Conselho Regional de Nutrição", r"\d{4,8}", "######", None),
    ("ODO", "CRO", None, "Conselho Regional de Odontologia", r"\d{3,8}", "######", None),
    ("ENF", "CORE", None, "Conselho Regional de Enfermagem", r"\d{3,8}", "######", None),
    ("FAR", "CRF", None, "Conselho Regional de Farmácia", r"\d{3,8}", "######", None),
    ("FIS", "CREFITO", None, "Conselho Regional de Fisioterapia e Terapia Ocupacional", r"\d{3,8}", "######", None),
)

REFERENCE_CATALOGS = (
    ("diagnoses", "CID-10 (DATASUS)", "code", "Classificação Estatística Internacional de Doenças, 10ª revisão"),
    ("procedures", "SIGTAP (Ministério da Saúde)", "code", "Tabela de Procedimentos, Medicamentos e OPM do SUS"),
)


def _now():
    return datetime.now(timezone.utc).isoformat()


def _tables(connection):
    return set(sa.inspect(connection).get_table_names())


def _create_tables():
    op.create_table(
        "professions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("code", sa.String(length=20), nullable=False),
        sa.Column("registration_required", sa.Boolean(), nullable=False,
                  server_default=sa.false()),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
    )
    op.create_index("ix_professions_name", "professions", ["name"], unique=True)
    op.create_index("ix_professions_code", "professions", ["code"], unique=True)

    op.create_table(
        "registration_bodies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("profession_id", sa.Integer(),
                  sa.ForeignKey("professions.id"), nullable=False),
        sa.Column("code", sa.String(length=20), nullable=False),
        sa.Column("uf", sa.String(length=2), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("number_pattern", sa.String(length=255), nullable=True),
        sa.Column("mask", sa.String(length=40), nullable=True),
        sa.Column("official_url", sa.String(length=500), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index("ix_registration_bodies_profession_id", "registration_bodies", ["profession_id"])
    op.create_index("ix_registration_bodies_code", "registration_bodies", ["code"])

    op.create_table(
        "reference_catalogs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("type", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("source_url", sa.String(length=500), nullable=True),
        sa.Column("field_map", sa.JSON(), nullable=True),
        sa.Column("merge_strategy", sa.String(length=30), nullable=False,
                  server_default="add_missing"),
        sa.Column("identity_key", sa.String(length=120), nullable=False),
        sa.Column("last_refreshed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
    )
    op.create_index("ix_reference_catalogs_type", "reference_catalogs", ["type"])
    op.create_index("ix_reference_catalogs_name", "reference_catalogs", ["name"], unique=True)

    op.create_table(
        "reference_catalog_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("catalog_id", sa.Integer(),
                  sa.ForeignKey("reference_catalogs.id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("source_key", sa.String(length=200), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.UniqueConstraint("catalog_id", "source_key", name="uq_reference_catalog_items_key"),
    )
    op.create_index("ix_reference_catalog_items_catalog_id", "reference_catalog_items", ["catalog_id"])

    op.create_table(
        "specialties",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("profession_id", sa.Integer(), sa.ForeignKey("professions.id"), nullable=False),
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("catalog_id", sa.Integer(), sa.ForeignKey("reference_catalogs.id"), nullable=True),
        sa.Column("source_code", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.UniqueConstraint("profession_id", "code", name="uq_specialties_profession_code"),
    )
    op.create_index("ix_specialties_profession_id", "specialties", ["profession_id"])
    op.create_index("ix_specialties_name", "specialties", ["name"])

    op.create_table(
        "professional_qualifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("professional_id", sa.Integer(),
                  sa.ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False),
        sa.Column("specialty_id", sa.Integer(), sa.ForeignKey("specialties.id"), nullable=False),
        sa.Column("registration_body_id", sa.Integer(),
                  sa.ForeignKey("registration_bodies.id"), nullable=True),
        sa.Column("registration_number", sa.String(length=40), nullable=True),
        sa.Column("uf", sa.String(length=2), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=True),
        sa.Column("valid_until", sa.Date(), nullable=True),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("verification_status", sa.String(length=30), nullable=False,
                  server_default="not_informed"),
        sa.Column("verified_by_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("evidence_note", sa.String(length=500), nullable=True),
        sa.Column("catalog_key", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
        sa.UniqueConstraint("professional_id", "specialty_id",
                            name="uq_qualification_professional_specialty"),
    )
    for name, cols in (
        ("ix_professional_qualifications_professional_id", ["professional_id"]),
        ("ix_professional_qualifications_specialty_id", ["specialty_id"]),
        ("ix_professional_qualifications_registration_body_id", ["registration_body_id"]),
        ("ix_professional_qualifications_verification_status", ["verification_status"]),
    ):
        op.create_index(name, "professional_qualifications", cols)

    op.create_table(
        "system_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("require_registration_master", sa.Boolean(), nullable=False,
                  server_default=sa.false()),
        sa.Column("snapshot_max_age_days", sa.Integer(), nullable=False,
                  server_default=sa.text("90")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.current_timestamp()),
    )


def _seed(connection):
    for name, code, required in PROFESSIONS:
        exists = connection.execute(sa.text(
            "SELECT 1 FROM professions WHERE code = :code"
        ), {"code": code}).scalar_one_or_none()
        if exists is None:
            connection.execute(sa.text(
                "INSERT INTO professions (name, code, registration_required, active, created_at, updated_at) "
                "VALUES (:name, :code, :required, 1, :now, :now)"
            ), {"name": name, "code": code, "required": int(required), "now": _now()})

    for profession_code, code, uf, name, pattern, mask, url in REGISTRATION_BODIES:
        profession_id = connection.execute(sa.text(
            "SELECT id FROM professions WHERE code = :code"
        ), {"code": profession_code}).scalar_one()
        exists = connection.execute(sa.text(
            "SELECT 1 FROM registration_bodies "
            "WHERE profession_id = :pid AND code = :code "
            "AND ((uf = :uf) OR (uf IS NULL AND :uf IS NULL))"
        ), {"pid": profession_id, "code": code, "uf": uf}).scalar_one_or_none()
        if exists is None:
            connection.execute(sa.text(
                "INSERT INTO registration_bodies "
                "(profession_id, code, uf, name, number_pattern, mask, official_url, active) "
                "VALUES (:pid, :code, :uf, :name, :pattern, :mask, :url, 1)"
            ), {"pid": profession_id, "code": code, "uf": uf, "name": name,
                "pattern": pattern, "mask": mask, "url": url})

    for catalog_type, name, identity_key, description in REFERENCE_CATALOGS:
        exists = connection.execute(sa.text(
            "SELECT 1 FROM reference_catalogs WHERE name = :name"
        ), {"name": name}).scalar_one_or_none()
        if exists is None:
            connection.execute(sa.text(
                "INSERT INTO reference_catalogs "
                "(type, name, source_url, field_map, merge_strategy, identity_key, active, created_at, updated_at) "
                "VALUES (:type, :name, NULL, :field_map, 'add_missing', :identity_key, 1, :now, :now)"
            ), {"type": catalog_type, "name": name,
                "field_map": '{"code": "code", "description": "description"}',
                "identity_key": identity_key, "now": _now()})
            # A descrição fica no payload do catálogo, não em coluna própria.

    if connection.execute(sa.text("SELECT 1 FROM system_settings WHERE id = 1")).scalar_one_or_none() is None:
        connection.execute(sa.text(
            "INSERT INTO system_settings (id, require_registration_master, snapshot_max_age_days, updated_at) "
            "VALUES (1, 0, 90, :now)"
        ), {"now": _now()})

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
                "SELECT 1 FROM profile_permissions WHERE profile_id = :pid AND permission_id = :permid"
            ), {"pid": admin_id, "permid": permission_id}).scalar_one_or_none()
            if linked is None:
                connection.execute(sa.text(
                    "INSERT INTO profile_permissions (profile_id, permission_id) VALUES (:pid, :permid)"
                ), {"pid": admin_id, "permid": permission_id})


def upgrade():
    connection = op.get_bind()
    existing = _tables(connection)

    if "professions" not in existing:
        _create_tables()

    # professionals.registration_number deixa de ser obrigatório e globalmente único.
    columns = {c["name"] for c in sa.inspect(connection).get_columns("professionals")}
    indexes = {i["name"]: i for i in sa.inspect(connection).get_indexes("professionals")}
    with op.batch_alter_table("professionals", schema=None) as batch_op:
        if "ix_professionals_registration_number" in indexes:
            batch_op.drop_index("ix_professionals_registration_number")
        if "profession_id" not in columns:
            batch_op.add_column(sa.Column("profession_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key(
                "fk_professionals_profession_id", "professions",
                ["profession_id"], ["id"],
            )
        batch_op.alter_column(
            "registration_number", existing_type=sa.String(length=40), nullable=True
        )
    op.create_index(
        "ix_professionals_registration_number", "professionals",
        ["registration_number"], unique=False,
    )

    _seed(connection)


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

    op.drop_index("ix_professionals_registration_number", table_name="professionals")
    with op.batch_alter_table("professionals", schema=None) as batch_op:
        batch_op.alter_column(
            "registration_number", existing_type=sa.String(length=40), nullable=False
        )
        batch_op.drop_constraint("fk_professionals_profession_id", type_="foreignkey")
        batch_op.drop_column("profession_id")
    op.create_index(
        "ix_professionals_registration_number", "professionals",
        ["registration_number"], unique=True,
    )

    op.drop_table("system_settings")
    op.drop_table("professional_qualifications")
    op.drop_table("specialties")
    op.drop_table("reference_catalog_items")
    op.drop_table("reference_catalogs")
    op.drop_table("registration_bodies")
    op.drop_table("professions")
