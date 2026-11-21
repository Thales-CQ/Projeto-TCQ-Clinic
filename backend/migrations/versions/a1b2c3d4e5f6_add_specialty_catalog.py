"""Adiciona catálogo importável de especialidades CBO/RNDS.

Revision ID: a1b2c3d4e5f6
Revises: e5f6a7b8c9d0
"""
import json
from datetime import datetime, timezone
from pathlib import Path

from alembic import op
import sqlalchemy as sa


revision = "a1b2c3d4e5f6"
down_revision = "e5f6a7b8c9d0"
branch_labels = None
depends_on = None


CATALOG_NAME = "Especialidades (CBO/RNDS)"
CATALOG_SOURCE = "https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json"
SOURCE_LABEL = "CBO/RNDS (Ministério da Saúde)"
FIELD_MAP = {
    "records_path": "concept",
    "code": "code",
    "name": "display",
    "profession": "profession_code",
    "source": SOURCE_LABEL,
    "rules": (
        "MED=225,2231:MEDICO;"
        "ODO=2232:CIRURGIAO DENTISTA;"
        "FAR=2234:FARMACEUTICO;"
        "ENF=2235:ENFERMEIRO;"
        "FIS=2236:FISIOTERAPEUTA;"
        "NUT=2237:NUTRICIONISTA,DIETISTA;"
        "PSI=2515:PSICOLOGO,PSICANALISTA"
    ),
}
SNAPSHOT_PATH = (
    Path(__file__).resolve().parents[2]
    / "storage" / "reference_catalogs" / "especialidades-cbo-rnds.json"
)


def _now():
    return datetime.now(timezone.utc).isoformat()


def _catalog_id(connection):
    return connection.execute(sa.text(
        "SELECT id FROM reference_catalogs WHERE name = :name"
    ), {"name": CATALOG_NAME}).scalar_one_or_none()


def upgrade():
    connection = op.get_bind()
    catalog_id = _catalog_id(connection)
    if catalog_id is None:
        connection.execute(sa.text(
            "INSERT INTO reference_catalogs "
            "(type, name, source_url, field_map, merge_strategy, identity_key, active, "
            "created_at, updated_at) "
            "VALUES ('specialties', :name, :source_url, :field_map, 'add_missing', "
            "'code', 1, :now, :now)"
        ), {
            "name": CATALOG_NAME,
            "source_url": CATALOG_SOURCE,
            "field_map": json.dumps(FIELD_MAP, ensure_ascii=False),
            "now": _now(),
        })
        catalog_id = _catalog_id(connection)

    snapshot = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    now = _now()
    for record in snapshot["records"]:
        profession_id = connection.execute(sa.text(
            "SELECT id FROM professions WHERE code = :code"
        ), {"code": record["profession_code"]}).scalar_one_or_none()
        if profession_id is None:
            continue
        item_exists = connection.execute(sa.text(
            "SELECT 1 FROM reference_catalog_items "
            "WHERE catalog_id = :catalog_id AND source_key = :source_key"
        ), {"catalog_id": catalog_id, "source_key": record["code"]}).scalar_one_or_none()
        if item_exists is None:
            connection.execute(sa.text(
                "INSERT INTO reference_catalog_items "
                "(catalog_id, source_key, payload, imported_at) "
                "VALUES (:catalog_id, :source_key, :payload, :now)"
            ), {
                "catalog_id": catalog_id,
                "source_key": record["code"],
                "payload": json.dumps(record, ensure_ascii=False, sort_keys=True),
                "now": now,
            })
        specialty_exists = connection.execute(sa.text(
            "SELECT 1 FROM specialties WHERE profession_id = :profession_id AND code = :code"
        ), {"profession_id": profession_id, "code": record["code"]}).scalar_one_or_none()
        if specialty_exists is None:
            connection.execute(sa.text(
                "INSERT INTO specialties "
                "(profession_id, code, name, description, active, catalog_id, source_code, "
                "created_at, updated_at) "
                "VALUES (:profession_id, :code, :name, :description, 1, :catalog_id, "
                ":source_code, :now, :now)"
            ), {
                "profession_id": profession_id,
                "code": record["code"],
                "name": record["name"],
                "description": record.get("source"),
                "catalog_id": catalog_id,
                "source_code": record["code"],
                "now": now,
            })


def downgrade():
    connection = op.get_bind()
    catalog_id = _catalog_id(connection)
    if catalog_id is None:
        return
    connection.execute(sa.text(
        "DELETE FROM specialties WHERE catalog_id = :catalog_id"
    ), {"catalog_id": catalog_id})
    connection.execute(sa.text(
        "DELETE FROM reference_catalog_items WHERE catalog_id = :catalog_id"
    ), {"catalog_id": catalog_id})
    connection.execute(sa.text(
        "DELETE FROM reference_catalogs WHERE id = :catalog_id"
    ), {"catalog_id": catalog_id})
