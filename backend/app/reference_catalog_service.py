"""Importação de catálogos de referência a partir de snapshots JSON locais.

O merge é sempre ``add_missing``: registros existentes nunca são sobrescritos.
Nenhuma operação grava banco quando ``dry_run`` é verdadeiro. O catálogo de
especialidades também materializa linhas em ``specialties``, mantendo a origem
em ``catalog_id``/``source_code``.
"""

import hashlib
import json
import os
import re
import unicodedata
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.extensions import db
from app.models import Profession, ReferenceCatalogItem, Specialty


SNAPSHOT_ROOT = Path(__file__).resolve().parents[1] / "storage" / "reference_catalogs"
REQUIRED_SNAPSHOT_KEYS = {"schema_version", "source", "fetched_at", "records"}
SPECIALTY_SOURCE_LABEL = "CBO/RNDS (Ministério da Saúde)"
DEFAULT_SPECIALTY_RULES = (
    "MED=225,2231:MEDICO;"
    "ODO=2232:CIRURGIAO DENTISTA;"
    "FAR=2234:FARMACEUTICO;"
    "ENF=2235:ENFERMEIRO;"
    "FIS=2236:FISIOTERAPEUTA;"
    "NUT=2237:NUTRICIONISTA,DIETISTA;"
    "PSI=2515:PSICOLOGO,PSICANALISTA"
)


class SnapshotError(ValueError):
    """Snapshot ausente, inválido ou com divergência de integridade."""


def snapshot_path(catalog):
    name = unicodedata.normalize("NFKD", catalog.name.strip())
    name = "".join(char for char in name if not unicodedata.combining(char))
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return SNAPSHOT_ROOT / f"{slug}.json"


def _fetched_at(value):
    if not isinstance(value, str):
        raise SnapshotError("fetched_at deve ser uma data ISO 8601.")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise SnapshotError("fetched_at deve ser uma data ISO 8601 válida.") from None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    if parsed > datetime.now(timezone.utc) + timedelta(minutes=5):
        raise SnapshotError("fetched_at não pode estar no futuro.")
    return parsed


def load_snapshot(catalog, *, max_age_days=None):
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
    fetched_at = _fetched_at(payload["fetched_at"])
    if max_age_days is not None:
        age = datetime.now(timezone.utc) - fetched_at
        if age > timedelta(days=max_age_days):
            raise SnapshotError(
                f"Snapshot com mais de {max_age_days} dias; atualize o arquivo antes de importar."
            )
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


# --- Catálogo de especialidades ---------------------------------------------

def _fold(value):
    text = unicodedata.normalize("NFKD", str(value).upper())
    return "".join(char for char in text if not unicodedata.combining(char))


def _folded(value):
    return " ".join(_fold(value).split())


def _first_text(record, *paths):
    for path in paths:
        value = _path_value(record, path)
        if isinstance(value, str) and value.strip():
            return value
    return None


def _path_value(record, path):
    if not isinstance(path, str) or not path.strip():
        return None
    value = record
    for part in path.strip().split("."):
        if isinstance(value, dict):
            value = value.get(part)
        elif isinstance(value, list):
            value = next((
                item.get(part) for item in value
                if isinstance(item, dict) and part in item
            ), None)
        else:
            return None
        if value is None:
            return None
    return value if isinstance(value, (str, int, float, bool)) else None


def _parse_specialty_rules(raw):
    rules = {}
    for chunk in str(raw or DEFAULT_SPECIALTY_RULES).split(";"):
        chunk = chunk.strip()
        if not chunk or "=" not in chunk:
            continue
        profession, _, definition = chunk.partition("=")
        prefixes, _, terms = definition.partition(":")
        profession = profession.strip().upper()
        prefix_list = [item.strip() for item in prefixes.split(",") if item.strip()]
        term_list = [_folded(term) for term in terms.split(",") if term.strip()]
        if profession and prefix_list:
            rules[profession] = (prefix_list, term_list)
    return rules


def _profession_for_record(code, name, rules):
    folded_name = _folded(name)
    for profession, (prefixes, terms) in rules.items():
        if not code.startswith(tuple(prefixes)):
            continue
        if not terms or any(term in folded_name for term in terms):
            return profession
    return None


def normalize_specialty_records(catalog, records):
    """Converte registros FHIR/JSON em registros canônicos de especialidade."""
    field_map = catalog.field_map or {}
    code_path = field_map.get("code") or "code"
    name_path = field_map.get("name") or "display"
    profession_path = field_map.get("profession") or "profession_code"
    source = str(field_map.get("source") or SPECIALTY_SOURCE_LABEL)
    rules = _parse_specialty_rules(field_map.get("rules") or DEFAULT_SPECIALTY_RULES)

    normalized = []
    invalid = []
    for index, record in enumerate(records or []):
        if not isinstance(record, dict):
            invalid.append({"index": index, "reason": "registro não é objeto"})
            continue
        code = _first_text(record, code_path, "code", "source_code")
        name = _first_text(record, name_path, "display", "name")
        profession = _first_text(
            record, profession_path, "profession_code", "profession"
        )
        if not all(isinstance(value, str) and value.strip()
                   for value in (code, name, profession)):
            profession = _profession_for_record(
                str(code or ""), str(name or ""), rules
            )
        if not all(isinstance(value, str) and value.strip()
                   for value in (code, name, profession)):
            invalid.append({
                "index": index,
                "key": str(code or "").strip() or None,
                "reason": "código, nome ou profissão ausentes",
            })
            continue
        code = code.strip()
        name = _folded(name)
        profession = profession.strip().upper()
        if len(code) > 40 or len(name) > 120 or len(profession) > 20:
            invalid.append({
                "index": index, "key": code,
                "reason": "código, nome ou profissão muito longos",
            })
            continue
        normalized.append({
            "code": code,
            "name": name,
            "profession_code": profession,
            "source": source,
        })
    return normalized, invalid


def extract_records(catalog, payload):
    """Extrai a lista de registros de um JSON de API externa."""
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        path = ""
        if catalog.type == "specialties":
            path = str((catalog.field_map or {}).get("records_path") or "concept")
        value = payload
        for part in path.split(".") if path else []:
            if isinstance(value, dict):
                value = value.get(part)
            elif isinstance(value, list):
                value = next((
                    item.get(part) for item in value
                    if isinstance(item, dict) and part in item
                ), None)
            else:
                value = None
            if value is None:
                break
        if isinstance(value, list):
            return value
    raise SnapshotError("A origem não forneceu uma lista de registros.")


def prepare_records(catalog, records):
    """Normaliza especialidades e devolve os registros inválidos encontrados."""
    if catalog.type != "specialties":
        return records, []
    return normalize_specialty_records(catalog, records)


def plan_for_catalog(catalog, records, invalid=None):
    if catalog.type == "specialties":
        return plan_specialty_merge(catalog, records, invalid=invalid)
    report = plan_merge(catalog, records)
    if invalid:
        report["invalid"] = list(invalid) + report["invalid"]
        report["invalid_count"] = len(report["invalid"])
        report["total"] += len(invalid)
    return report


def plan_specialty_merge(catalog, records, invalid=None):
    """Compara especialidades normalizadas com as já cadastradas, sem gravar."""
    profession_codes = sorted({
        (record.get("profession_code") or "").upper()
        for record in records if isinstance(record, dict)
    })
    profession_ids = {}
    if profession_codes:
        for profession in Profession.query.filter(
            Profession.code.in_(profession_codes)
        ).all():
            profession_ids[profession.code.upper()] = profession.id

    existing = {}
    for specialty in Specialty.query.all():
        if specialty.profession_id is None:
            continue
        existing[(specialty.profession_id, specialty.code)] = specialty

    report_invalid = list(invalid or [])
    added, unchanged, conflicts = [], [], []
    seen = set()
    for index, record in enumerate(records):
        if not isinstance(record, dict):
            report_invalid.append({"index": index, "reason": "registro não é objeto"})
            continue
        code = str(record.get("code") or "").strip()
        name = " ".join(str(record.get("name") or "").split())
        profession_code = str(record.get("profession_code") or "").strip().upper()
        key = code or None
        if not key or key in seen:
            report_invalid.append({
                "index": index, "key": key, "reason": "código ausente ou duplicado"
            })
            continue
        seen.add(key)
        profession_id = profession_ids.get(profession_code)
        if profession_id is None:
            report_invalid.append({
                "index": index, "key": key, "reason": "profissão não cadastrada"
            })
            continue
        current = existing.get((profession_id, code))
        if current is None:
            added.append({
                "key": key,
                "payload": record,
                "profession_id": profession_id,
            })
        elif current.name == name:
            unchanged.append(key)
        else:
            conflicts.append(key)

    return {
        "catalog_id": catalog.id,
        "identity_key": catalog.identity_key or "code",
        "total": len(records) + len(invalid or []),
        "added": added,
        "added_count": len(added),
        "unchanged_count": len(unchanged),
        "conflict_count": len(conflicts),
        "conflicts": conflicts,
        "invalid_count": len(report_invalid),
        "invalid": report_invalid,
    }


def apply_for_catalog(catalog, plan):
    if catalog.type == "specialties":
        return apply_specialty_merge(catalog, plan)
    return apply_merge(catalog, plan)


def apply_specialty_merge(catalog, plan):
    """Cria especialidades ausentes e seus itens de catálogo, sem sobrescrever."""
    now = datetime.now(timezone.utc)
    item_keys = {
        item.source_key
        for item in ReferenceCatalogItem.query.filter_by(catalog_id=catalog.id).all()
    }
    for entry in plan["added"]:
        key = entry["key"]
        payload = entry["payload"]
        if key not in item_keys:
            db.session.add(ReferenceCatalogItem(
                catalog_id=catalog.id,
                source_key=key,
                payload=payload,
                imported_at=now,
            ))
            item_keys.add(key)
        db.session.add(Specialty(
            profession_id=entry["profession_id"],
            code=key,
            name=payload["name"],
            description=payload.get("source"),
            active=True,
            catalog_id=catalog.id,
            source_code=key,
            created_at=now,
            updated_at=now,
        ))
    catalog.last_refreshed_at = now
    db.session.flush()
    return {
        "catalog_id": catalog.id,
        "added_count": plan["added_count"],
        "unchanged_count": plan["unchanged_count"],
        "conflict_count": plan["conflict_count"],
        "invalid_count": plan["invalid_count"],
    }


# --- Snapshot local ---------------------------------------------------------

def build_snapshot(records, source, fetched_at=None):
    fetched_at = fetched_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "schema_version": 1,
        "source": source,
        "fetched_at": fetched_at,
        "records": records,
        "sha256": _records_digest(records),
    }


def stage_snapshot(catalog, payload):
    """Valida e escreve o snapshot em arquivo temporário; não substitui o atual."""
    path = snapshot_path(catalog)
    temporary = path.with_name(
        f".{path.stem}.{os.getpid()}.{uuid.uuid4().hex}.tmp"
    )
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    json.loads(text)
    temporary.write_text(text, encoding="utf-8")
    return temporary


def commit_snapshot(temporary, catalog):
    os.replace(str(temporary), str(snapshot_path(catalog)))
    return snapshot_path(catalog).name


def discard_snapshot(temporary):
    if temporary is not None:
        try:
            Path(temporary).unlink(missing_ok=True)
        except OSError:
            pass
