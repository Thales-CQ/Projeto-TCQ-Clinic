import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.reference_catalog_service import SnapshotError, load_snapshot, snapshot_path


def _catalog():
    return SimpleNamespace(name="CID-10 (DATASUS)")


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
