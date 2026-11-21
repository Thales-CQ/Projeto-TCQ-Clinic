import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.reference_catalog_service import (
    SnapshotError,
    build_snapshot,
    extract_records,
    load_snapshot,
    normalize_specialty_records,
    snapshot_path,
    stage_snapshot,
)


def _catalog():
    return SimpleNamespace(name="CID-10 (DATASUS)")


def _specialty_catalog():
    return SimpleNamespace(
        id=9,
        name="Especialidades (CBO/RNDS)",
        type="specialties",
        identity_key="code",
        field_map={
            "records_path": "concept",
            "code": "code",
            "name": "display",
            "profession": "profession_code",
            "source": "CBO/RNDS (Ministério da Saúde)",
        },
    )


def test_snapshot_path_is_portable():
    assert snapshot_path(_catalog()).name == "cid-10-datasus.json"


def _write(tmp_path, payload):
    path = snapshot_path(_catalog())
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        return load_snapshot(_catalog())
    finally:
        path.unlink(missing_ok=True)


def test_load_snapshot_accepts_recent_file(tmp_path, monkeypatch):
    from app import reference_catalog_service

    monkeypatch.setattr(reference_catalog_service, "SNAPSHOT_ROOT", tmp_path)
    fetched_at = datetime.now(timezone.utc) - timedelta(days=2)
    payload, filename = _write(tmp_path, {
        "schema_version": 1,
        "source": "teste",
        "fetched_at": fetched_at.isoformat(),
        "records": [{"code": "A00"}],
    })
    assert filename == "cid-10-datasus.json"
    assert payload["records"] == [{"code": "A00"}]


def test_load_snapshot_rejects_stale_file(tmp_path, monkeypatch):
    from app import reference_catalog_service

    monkeypatch.setattr(reference_catalog_service, "SNAPSHOT_ROOT", tmp_path)
    fetched_at = datetime.now(timezone.utc) - timedelta(days=120)
    path = snapshot_path(_catalog())
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "schema_version": 1,
        "source": "teste",
        "fetched_at": fetched_at.isoformat(),
        "records": [{"code": "A00"}],
    }, ensure_ascii=False), encoding="utf-8")
    try:
        with pytest.raises(SnapshotError, match="60 dias"):
            load_snapshot(_catalog(), max_age_days=60)
    finally:
        path.unlink(missing_ok=True)


def test_load_snapshot_rejects_future_file(tmp_path, monkeypatch):
    from app import reference_catalog_service

    monkeypatch.setattr(reference_catalog_service, "SNAPSHOT_ROOT", tmp_path)
    with pytest.raises(SnapshotError, match="futuro"):
        _write(tmp_path, {
            "schema_version": 1,
            "source": "teste",
            "fetched_at": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
            "records": [{"code": "A00"}],
        })


def test_load_snapshot_rejects_digest_mismatch(tmp_path, monkeypatch):
    from app import reference_catalog_service

    monkeypatch.setattr(reference_catalog_service, "SNAPSHOT_ROOT", tmp_path)
    with pytest.raises(SnapshotError, match="sha256"):
        _write(tmp_path, {
            "schema_version": 1,
            "source": "teste",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "records": [{"code": "A00"}],
            "sha256": "invalido",
        })


def test_extract_records_from_fhir_code_system():
    payload = {
        "resourceType": "CodeSystem",
        "concept": [{"code": "225125", "display": "MEDICO CLINICO"}],
    }
    assert extract_records(_specialty_catalog(), payload) == payload["concept"]


def test_normalize_specialty_records_filters_by_profession_rules():
    records = [
        {"code": "225125", "display": "MÉDICO CLÍNICO GERAL"},
        {"code": "2236I1", "display": "TECNICO EM ORIENTACAO E MOBILIDADE"},
        {"code": "223605", "display": "FISIOTERAPEUTA GERAL"},
        {"code": "251545", "display": "NEUROPSICOLOGO"},
        {"code": "999999", "display": "OCUPAÇÃO DESCONHECIDA"},
    ]
    normalized, invalid = normalize_specialty_records(_specialty_catalog(), records)
    assert normalized == [
        {
            "code": "225125", "name": "MEDICO CLINICO GERAL",
            "profession_code": "MED", "source": "CBO/RNDS (Ministério da Saúde)",
        },
        {
            "code": "223605", "name": "FISIOTERAPEUTA GERAL",
            "profession_code": "FIS", "source": "CBO/RNDS (Ministério da Saúde)",
        },
        {
            "code": "251545", "name": "NEUROPSICOLOGO",
            "profession_code": "PSI", "source": "CBO/RNDS (Ministério da Saúde)",
        },
    ]
    assert [item["key"] for item in invalid] == ["2236I1", "999999"]


def test_stage_snapshot_does_not_replace_current_file(tmp_path, monkeypatch):
    from app import reference_catalog_service

    monkeypatch.setattr(reference_catalog_service, "SNAPSHOT_ROOT", tmp_path)
    snapshot_path(_specialty_catalog()).write_text("original", encoding="utf-8")
    payload = build_snapshot(
        [{"code": "A01"}], "origem", "2026-11-21T00:00:00Z"
    )
    temporary = stage_snapshot(_specialty_catalog(), payload)
    try:
        assert snapshot_path(_specialty_catalog()).read_text(encoding="utf-8") == "original"
        stored = json.loads(temporary.read_text(encoding="utf-8"))
        assert stored["sha256"] == payload["sha256"]
    finally:
        temporary.unlink(missing_ok=True)
        snapshot_path(_specialty_catalog()).unlink(missing_ok=True)
