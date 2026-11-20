"""Importação de catálogos de referência a partir de snapshots JSON locais.

O merge é sempre ``add_missing``: registros existentes nunca são sobrescritos.
Nenhuma operação grava banco quando ``dry_run`` é verdadeiro.
"""

import hashlib
import json
from pathlib import Path

from app.extensions import db
from app.models import ReferenceCatalogItem


SNAPSHOT_ROOT = Path(__file__).resolve().parents[1] / "storage" / "reference_catalogs"
REQUIRED_SNAPSHOT_KEYS = {"schema_version", "source", "fetched_at", "records"}


class SnapshotError(ValueError):
    """Snapshot ausente, inválido ou com divergência de integridade."""


def snapshot_path(catalog):
    slug = catalog.name.strip().lower().replace(" ", "-").replace("/", "-")
    return SNAPSHOT_ROOT / f"{slug}.json"


def load_snapshot(catalog):
    """Lê e valida o snapshot JSON associado ao catálogo."""
    path = snapshot_path(catalog)
    if not path.exists():
        raise SnapshotError(f"Snapshot não encontrado: {path.name}.")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SnapshotError(f"Snapshot inválido: {exc}") from exc
    if not isinstance(payload, dict) or not REQUIRED_SNAPSHOT_KEYS <= payload.keys():
        raise SnapshotError(
            "Snapshot deve conter schema_version, source, fetched_at e records."
        )
    if not isinstance(payload["records"], list):
        raise SnapshotError("records deve ser uma lista.")
    declared = payload.get("sha256")
    if declared:
        digest = _records_digest(payload["records"])
        if declared != digest:
            raise SnapshotError("sha256 do snapshot não confere com os registros.")
    return payload, path.name


def _records_digest(records):
    canonical = json.dumps(records, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def plan_merge(catalog, records):
    """Compara os registros de entrada com o que já existe, sem gravar nada."""
    identity_key = catalog.identity_key
    existing = {
        item.source_key: item
        for item in ReferenceCatalogItem.query.filter_by(catalog_id=catalog.id).all()
    }

    added, unchanged, conflicts, invalid = [], [], [], []
    seen = set()
    for index, record in enumerate(records):
        if not isinstance(record, dict):
            invalid.append({"index": index, "reason": "registro não é objeto"})
            continue
        key = record.get(identity_key)
        if not isinstance(key, str) or not key.strip():
            invalid.append({"index": index, "reason": f"chave {identity_key} ausente"})
            continue
        key = key.strip()
        if key in seen:
            invalid.append({"index": index, "reason": f"chave duplicada: {key}"})
            continue
        seen.add(key)
        if key in existing:
            if existing[key].payload == record:
                unchanged.append(key)
            else:
                conflicts.append(key)
        else:
            added.append({"key": key, "payload": record})

    return {
        "catalog_id": catalog.id,
        "identity_key": identity_key,
        "total": len(records),
        "added": added,
        "added_count": len(added),
        "unchanged_count": len(unchanged),
        "conflict_count": len(conflicts),
        "conflicts": conflicts,
        "invalid_count": len(invalid),
        "invalid": invalid,
    }


def apply_merge(catalog, plan):
    """Grava apenas os registros ausentes; conflitos nunca sobrescrevem."""
    from datetime import datetime, timezone

    for entry in plan["added"]:
        db.session.add(ReferenceCatalogItem(
            catalog_id=catalog.id,
            source_key=entry["key"],
            payload=entry["payload"],
            imported_at=datetime.now(timezone.utc),
        ))
    catalog.last_refreshed_at = datetime.now(timezone.utc)
    db.session.flush()
    return {
        "catalog_id": catalog.id,
        "added_count": plan["added_count"],
        "unchanged_count": plan["unchanged_count"],
        "conflict_count": plan["conflict_count"],
        "invalid_count": plan["invalid_count"],
    }


def summarize_report(report):
    return {
        key: value for key, value in report.items()
        if key in {
            "catalog_id", "identity_key", "total", "added_count",
            "unchanged_count", "conflict_count", "invalid_count",
            "conflicts", "invalid",
        }
    }
