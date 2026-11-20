import pytest
from flask_migrate import upgrade

from app import create_app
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
