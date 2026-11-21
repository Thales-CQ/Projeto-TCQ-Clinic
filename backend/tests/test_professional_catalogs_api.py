import json

import pytest
from flask_migrate import upgrade

from app import create_app
from app.reference_catalog_remote import RemoteCatalogError
from app.admin_profile import sync_admin_profile
from app.config import Config
from app.extensions import db
from app.models import (
    Permission,
    Profession,
    Professional,
    ProfessionalQualification,
    Profile,
    ReferenceCatalog,
    ReferenceCatalogItem,
    Specialty,
    SystemSettings,
    User,
)


@pytest.fixture
def app(monkeypatch, tmp_path):
    monkeypatch.setattr(
        Config, "SQLALCHEMY_DATABASE_URI",
        f"sqlite:///{tmp_path / 'professional-catalogs.db'}",
    )
    monkeypatch.setattr(Config, "SECRET_KEY", "catalogs-secret")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    app = create_app()
    app.config["TESTING"] = True
    with app.app_context():
        upgrade()
        # Os snapshots versionados são amostras com data fixa; a política de
        # validade é exercitada em test_reference_catalog_service.py.
        SystemSettings.query.one().snapshot_max_age_days = 36500
        admin = User(username="admin", is_admin=True)
        admin.set_password("test-password-123")
        db.session.add(admin)
        db.session.flush()
        sync_admin_profile(admin)
        db.session.commit()
    yield app
    with app.app_context():
        db.session.remove()
        db.engine.dispose()


def client(app):
    return app.test_client()


def write(app, method, path, payload=None, user_id=1):
    cl = client(app)
    with cl.session_transaction() as session:
        session["user_id"] = user_id
    token = cl.get("/api/v1/auth/me").json["csrf_token"]
    return getattr(cl, method)(path, json=payload, headers={
        "X-CSRF-Token": token, "Origin": "http://localhost",
    })


def get(app, path, user_id=1):
    cl = client(app)
    with cl.session_transaction() as session:
        session["user_id"] = user_id
    return cl.get(path)


def grant(app, user_id, *codes_to_grant):
    with app.app_context():
        user = db.session.get(User, user_id)
        profile = Profile(name=f"Permissões catálogos {user_id}")
        db.session.add(profile)
        profile.permissions = Permission.query.filter(
            Permission.code.in_(codes_to_grant)
        ).all()
        user.profiles.append(profile)
        db.session.commit()


def codes(app):
    with app.app_context():
        return {row.code: row.id for row in Profession.query.all()}


def test_professions_list_and_medicine_lock(app):
    response = get(app, "/api/v1/professions")
    assert response.status_code == 200
    professions = {item["code"]: item for item in response.json["professions"]}
    assert professions["MED"]["registration_required"] is True
    assert professions["MED"]["locked"] is True
    assert professions["PSI"]["locked"] is False

    denied = write(app, "patch", f"/api/v1/professions/{professions['MED']['id']}",
                   {"registration_required": False})
    assert denied.status_code == 400
    assert denied.json["code"] == "locked_profession"

    psi = professions["PSI"]
    allowed = write(app, "patch", f"/api/v1/professions/{psi['id']}",
                    {"registration_required": True})
    assert allowed.status_code == 200
    assert allowed.json["profession"]["registration_required"] is True


def test_registration_bodies_filtered_by_profession(app):
    profession_id = codes(app)["PSI"]
    response = get(app, f"/api/v1/registration-bodies?profession_id={profession_id}")
    assert response.status_code == 200
    assert [item["code"] for item in response.json["registration_bodies"]] == ["CRP"]


def test_specialty_crud_duplicate_and_status(app):
    profession_id = codes(app)["PSI"]
    created = write(app, "post", "/api/v1/specialties", {
        "profession_id": profession_id,
        "code": "psi_clinica",
        "name": "Psicologia Clínica",
    })
    assert created.status_code == 201, created.json
    specialty_id = created.json["specialty"]["id"]

    duplicate = write(app, "post", "/api/v1/specialties", {
        "profession_id": profession_id,
        "code": " PSI_CLINICA ",
        "name": "Outra Psicologia Clínica",
    })
    assert duplicate.status_code == 409

    # Mesmo nome em profissão diferente é permitido (entidades distintas).
    med_id = codes(app)["MED"]
    other = write(app, "post", "/api/v1/specialties", {
        "profession_id": med_id, "code": "psi_clinica", "name": "Psicologia Clínica",
    })
    assert other.status_code == 201

    assignable = get(app, f"/api/v1/specialties/assignable?profession_id={profession_id}")
    assert specialty_id in [item["id"] for item in assignable.json["specialties"]]

    inactive = write(app, "patch", f"/api/v1/specialties/{specialty_id}/status",
                     {"active": False})
    assert inactive.status_code == 200
    assignable = get(app, f"/api/v1/specialties/assignable?profession_id={profession_id}")
    assert specialty_id not in [item["id"] for item in assignable.json["specialties"]]


def _seed_qualification(app, status="pending"):
    with app.app_context():
        professional = Professional(full_name="Ana Silva", profession_id=codes(app)["PSI"])
        db.session.add(professional)
        db.session.flush()
        specialty = Specialty.query.filter_by(profession_id=professional.profession_id).first()
        if specialty is None:
            specialty = Specialty(
                profession_id=professional.profession_id,
                code="CLINICA", name="Clínica",
            )
            db.session.add(specialty)
            db.session.flush()
        qualification = ProfessionalQualification(
            professional=professional,
            specialty=specialty,
            registration_number="12345",
            verification_status=status,
        )
        db.session.add(qualification)
        db.session.commit()
        return qualification.id


def test_manual_verification_requires_evidence(app):
    qualification_id = _seed_qualification(app)
    missing = write(app, "post", f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": "manually_verified",
    })
    assert missing.status_code == 400
    assert "evidence_note" in missing.json["errors"]

    ok = write(app, "post", f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": "manually_verified",
        "evidence_note": "Conferido no site do conselho em 20/11/2026.",
    })
    assert ok.status_code == 200
    assert ok.json["verification_status"] == "manually_verified"
    assert ok.json["verified_at"]
    assert ok.json["evidence_note"] == "Conferido no site do conselho em 20/11/2026."
    with app.app_context():
        qualification = db.session.get(ProfessionalQualification, qualification_id)
        assert qualification.verified_by_user_id == 1
        assert qualification.verified_at is not None


def test_reference_catalog_dry_run_then_apply_add_missing(app):
    with app.app_context():
        catalog = ReferenceCatalog.query.filter_by(type="diagnoses").one()
        catalog_id = catalog.id

    records = [
        {"code": "A00", "description": "Cólera"},
        {"code": "A01", "description": "Febres tifo-paratíficas"},
    ]
    dry = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": True, "records": records,
    })
    assert dry.status_code == 200, dry.json
    assert dry.json["dry_run"] is True
    assert dry.json["report"]["added_count"] == 2
    with app.app_context():
        assert ReferenceCatalogItem.query.filter_by(catalog_id=catalog_id).count() == 0

    applied = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": False, "records": records,
    })
    assert applied.status_code == 200
    assert applied.json["result"]["added_count"] == 2

    # Segunda aplicação não adiciona nem sobrescreve.
    again = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": False,
        "records": [{"code": "A00", "description": "ALTERADO"}, records[1]],
    })
    assert again.status_code == 200
    report = again.json["result"]
    assert report["added_count"] == 0
    assert report["unchanged_count"] == 1
    assert report["conflict_count"] == 1
    with app.app_context():
        item = ReferenceCatalogItem.query.filter_by(catalog_id=catalog_id, source_key="A00").one()
        assert item.payload["description"] == "Cólera"


def test_system_settings_get_and_update(app):
    response = get(app, "/api/v1/system-settings")
    assert response.status_code == 200
    assert response.json["settings"]["require_registration_master"] is False

    updated = write(app, "put", "/api/v1/system-settings", {
        "require_registration_master": True,
        "snapshot_max_age_days": 30,
    })
    assert updated.status_code == 200
    assert updated.json["settings"]["require_registration_master"] is True
    with app.app_context():
        assert SystemSettings.query.one().snapshot_max_age_days == 30


def test_system_settings_get_falls_back_without_stored_row(app):
    with app.app_context():
        SystemSettings.query.delete()
        db.session.commit()

    response = get(app, "/api/v1/system-settings")
    assert response.status_code == 200
    assert response.json["settings"]["require_registration_master"] is False
    assert response.json["settings"]["snapshot_max_age_days"] == 90
    assert response.json["settings"]["updated_at"] is None


def test_verification_rejects_invalid_status_and_non_string(app):
    qualification_id = _seed_qualification(app)
    invalid = write(app, "post", f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": ["manually_verified"],
    })
    assert invalid.status_code == 400
    assert "verification_status" in invalid.json["errors"]

    forbidden = write(app, "post", f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": "format_ok",
    })
    assert forbidden.status_code == 400


def test_local_snapshot_refresh_is_additive(app):
    with app.app_context():
        catalog_id = ReferenceCatalog.query.filter_by(type="diagnoses").one().id

    dry = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "local", "dry_run": True,
    })
    assert dry.status_code == 200, dry.json
    assert dry.json["report"]["added_count"] == 5
    assert dry.json["provenance"]["file"] == "cid-10-datasus.json"

    applied = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "local", "dry_run": False,
    })
    assert applied.status_code == 200
    assert applied.json["result"]["added_count"] == 5

    again = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "local", "dry_run": False,
    })
    assert again.json["result"]["added_count"] == 0
    assert again.json["result"]["unchanged_count"] == 5


def test_specialty_catalog_seed_and_additive_import(app):
    with app.app_context():
        catalog = ReferenceCatalog.query.filter_by(type="specialties").one()
        catalog_id = catalog.id
        assert catalog.name == "Especialidades (CBO/RNDS)"
        assert catalog.identity_key == "code"
        assert catalog.merge_strategy == "add_missing"
        assert catalog.field_map["records_path"] == "concept"
        assert ReferenceCatalogItem.query.filter_by(catalog_id=catalog_id).count() == 138
        assert Specialty.query.filter_by(catalog_id=catalog_id).count() == 138

    new_record = {
        "code": "225999",
        "name": "MEDICO TESTE IMPORTADO",
        "profession_code": "MED",
        "source": "CBO/RNDS (Ministério da Saúde)",
    }
    dry = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": True, "records": [new_record],
    })
    assert dry.status_code == 200, dry.json
    assert dry.json["report"]["added_count"] == 1, dry.json
    with app.app_context():
        assert Specialty.query.filter_by(code="225999").count() == 0

    applied = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": False, "records": [new_record],
    })
    assert applied.status_code == 200, applied.json
    assert applied.json["result"]["added_count"] == 1
    with app.app_context():
        specialty = Specialty.query.filter_by(code="225999").one()
        assert specialty.profession.code == "MED"
        assert specialty.catalog_id == catalog_id
        assert specialty.source_code == "225999"
        assert specialty.active is True
        assert ReferenceCatalogItem.query.filter_by(
            catalog_id=catalog_id, source_key="225999"
        ).one().payload == new_record

    again = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": False, "records": [new_record],
    })
    assert again.json["result"]["added_count"] == 0
    assert again.json["result"]["unchanged_count"] == 1

    conflicting = dict(new_record, name="MEDICO NOME ALTERADO")
    conflict = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "inline", "dry_run": False, "records": [conflicting],
    })
    assert conflict.json["result"]["conflict_count"] == 1
    with app.app_context():
        assert Specialty.query.filter_by(code="225999").one().name == "MEDICO TESTE IMPORTADO"


def test_remote_refresh_uses_configured_url_and_writes_snapshot(
    app, monkeypatch, tmp_path
):
    from app import reference_catalog_service as catalog_service

    monkeypatch.setattr(catalog_service, "SNAPSHOT_ROOT", tmp_path)
    url = "https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json"
    calls = []
    fhir_payload = {
        "resourceType": "CodeSystem",
        "concept": [
            {"code": "225998", "display": "MÉDICO CARDIOLOGISTA IMPORTADO"},
        ],
    }

    def fake_fetch(value):
        calls.append(value)
        return fhir_payload, value

    monkeypatch.setattr(
        "app.routes.professional_profiles.fetch_remote_json", fake_fetch
    )
    with app.app_context():
        catalog_id = ReferenceCatalog.query.filter_by(type="specialties").one().id

    dry = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "remote", "dry_run": True,
    })
    assert dry.status_code == 200, dry.json
    assert calls == [url]
    assert dry.json["provenance"] == {"source": "remote", "url": url}
    assert dry.json["report"]["added_count"] == 1
    assert list(tmp_path.glob("*.json")) == []

    applied = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "remote", "dry_run": False,
    })
    assert applied.status_code == 200, applied.json
    snapshot = tmp_path / "especialidades-cbo-rnds.json"
    assert snapshot.exists()
    stored = json.loads(snapshot.read_text(encoding="utf-8"))
    assert stored["records"] == [{
        "code": "225998",
        "name": "MEDICO CARDIOLOGISTA IMPORTADO",
        "profession_code": "MED",
        "source": "CBO/RNDS (Ministério da Saúde)",
    }]
    assert applied.json["provenance"]["file"] == "especialidades-cbo-rnds.json"
    with app.app_context():
        assert Specialty.query.filter_by(code="225998").one().name == (
            "MEDICO CARDIOLOGISTA IMPORTADO"
        )


def test_remote_refresh_reports_config_error(app, monkeypatch):
    def reject(value):
        raise RemoteCatalogError(
            "remote_invalid_url", "URL HTTPS fora da lista de destinos permitidos.", 400
        )

    monkeypatch.setattr(
        "app.routes.professional_profiles.fetch_remote_json", reject
    )
    with app.app_context():
        catalog_id = ReferenceCatalog.query.filter_by(type="specialties").one().id

    response = write(app, "post", f"/api/v1/reference-catalogs/{catalog_id}/refresh", {
        "source": "remote", "dry_run": True,
    })
    assert response.status_code == 400
    assert response.json["code"] == "remote_invalid_url"


def test_catalog_configuration_validates_identity_key_and_field_map(app):
    with app.app_context():
        catalog_id = ReferenceCatalog.query.filter_by(type="diagnoses").one().id

    empty_key = write(app, "put", f"/api/v1/reference-catalogs/{catalog_id}/configuration",
                      {"identity_key": "  "})
    assert empty_key.status_code == 400
    assert "identity_key" in empty_key.json["errors"]

    bad_map = write(app, "put", f"/api/v1/reference-catalogs/{catalog_id}/configuration",
                    {"field_map": {"code": 123}})
    assert bad_map.status_code == 400
    assert "field_map" in bad_map.json["errors"]

    null_active = write(app, "put", f"/api/v1/reference-catalogs/{catalog_id}/configuration",
                        {"active": None})
    assert null_active.status_code == 400
    assert "active" in null_active.json["errors"]


def test_specialty_profession_change_blocked_when_linked(app):
    qualification_id = _seed_qualification(app)
    with app.app_context():
        specialty_id = db.session.get(ProfessionalQualification, qualification_id).specialty_id
    response = write(app, "patch", f"/api/v1/specialties/{specialty_id}", {
        "profession_id": codes(app)["MED"],
    })
    assert response.status_code == 409
    assert response.json["code"] == "specialty_in_use"


def test_unauthenticated_write_returns_401_before_csrf(app):
    response = client(app).put("/api/v1/system-settings", json={
        "require_registration_master": True,
    })
    assert response.status_code == 401


def test_catalog_permissions_are_enforced(app):
    with app.app_context():
        user = User(username="catalogo", is_admin=False)
        user.set_password("test-password-123")
        db.session.add(user)
        db.session.commit()
        user_id = user.id
    grant(app, user_id, "reference_catalogs.view")

    assert get(app, "/api/v1/reference-catalogs", user_id).status_code == 200
    denied = write(app, "put", "/api/v1/system-settings", {
        "require_registration_master": True,
    }, user_id=user_id)
    assert denied.status_code == 403
