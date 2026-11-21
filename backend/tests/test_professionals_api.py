import uuid

import pytest
from flask_migrate import upgrade

from app import create_app
from app.admin_profile import sync_admin_profile
from app.config import Config
from app.extensions import db
from app.models import (
    Permission, Profession, ProfessionalQualification, Profile,
    RegistrationBody, Specialty, SystemSettings, User,
)


BASE = "/api/v1/professionals"

CODES = {
    "professionals.view",
    "professionals.create",
    "professionals.update",
    "professionals.change_status",
}


@pytest.fixture
def app(monkeypatch, tmp_path):
    monkeypatch.setattr(
        Config, "SQLALCHEMY_DATABASE_URI", f"sqlite:///{tmp_path / 'professionals-api.db'}"
    )
    monkeypatch.setattr(Config, "SECRET_KEY", "professionals-api-secret")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    app = create_app()
    app.config["TESTING"] = True
    with app.app_context():
        upgrade()
        admin = User(username="admin", is_admin=True)
        common = User(username="common")
        linked = User(username="vinculado", full_name="Usuario Vinculado")
        inactive = User(username="inativo", full_name="Usuario Inativo", is_active=False)
        for user in (admin, common, linked, inactive):
            user.set_password("test-password-123")
            db.session.add(user)
        db.session.flush()
        sync_admin_profile(admin)
        db.session.commit()
    yield app
    with app.app_context():
        db.session.remove()
        db.engine.dispose()


def as_user(app, user_id):
    client = app.test_client()
    if user_id is not None:
        with client.session_transaction() as session:
            session["user_id"] = user_id
    return client


def write(client, method, path, payload=None):
    token = client.get("/api/v1/auth/me").json["csrf_token"]
    return getattr(client, method)(path, json=payload, headers={
        "X-CSRF-Token": token, "Origin": "http://localhost",
    })


def grant(app, user_id, *codes):
    with app.app_context():
        user = db.session.get(User, user_id)
        profile = Profile(name=f"Permissões {user_id}-{'-'.join(sorted(codes))}")
        db.session.add(profile)
        profile.permissions = Permission.query.filter(Permission.code.in_(codes)).all()
        user.profiles.append(profile)
        db.session.commit()


def user_id(app, username):
    with app.app_context():
        return User.query.filter_by(username=username.upper()).one().id


def create_payload(**overrides):
    payload = {
        "registration_number": "CRM/SP 12345",
        "full_name": "Ana Silva",
        "phone": "(11) 98888-7777",
        "email": "ana@example.com",
        "profession_id": 2,  # Psicologia: registro não obrigatório
    }
    payload.update(overrides)
    return payload


def ids_by_code(app, model):
    with app.app_context():
        return {row.code: row.id for row in model.query.all()}


def create(app, **overrides):
    client = as_user(app, 1)
    response = write(client, "post", BASE, create_payload(**overrides))
    assert response.status_code == 201, response.json
    return response.json["professional"]


@pytest.mark.parametrize("method,path", [
    ("get", BASE), ("get", BASE + "/1"), ("get", BASE + "/assignable-users"),
    ("post", BASE), ("patch", BASE + "/1"), ("patch", BASE + "/1/status"),
])
@pytest.mark.parametrize("identity,status", [(None, 401), (2, 403)])
def test_authentication_and_missing_permission(app, method, path, identity, status):
    client = as_user(app, identity)
    response = (client.get(path) if method == "get"
                else write(client, method, path, {"is_active": False}))
    assert response.status_code == status
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize("code,method,path,status", [
    ("professionals.view", "get", BASE, 200),
    ("professionals.view", "get", BASE + "/assignable-users", 200),
    ("professionals.view", "post", BASE, 403),
    ("professionals.create", "post", BASE, 201),
    ("professionals.create", "get", BASE, 403),
    ("professionals.update", "patch", BASE + "/1", 200),
    ("professionals.update", "patch", BASE + "/1/status", 403),
    ("professionals.change_status", "patch", BASE + "/1/status", 200),
    ("professionals.change_status", "patch", BASE + "/1", 403),
])
def test_each_permission_authorizes_only_its_operation(app, code, method, path, status):
    grant(app, 2, code)
    professional = create(app)
    client = as_user(app, 2)
    payload = {"full_name": "Ana Maria Silva"} if method == "patch" and path.endswith("/1") else {
        "is_active": False,
    }
    if method == "post":
        payload = create_payload(registration_number="CRM/SP 99999")
    response = write(client, method, path, payload) if method != "get" else client.get(path)
    assert response.status_code == status, response.json
    assert professional["id"] == 1


def test_status_inside_general_update_requires_change_status(app):
    grant(app, 2, "professionals.update")
    create(app)
    denied = write(as_user(app, 2), "patch", BASE + "/1", {"is_active": False})
    assert denied.status_code == 403

    grant(app, 2, "professionals.change_status")
    allowed = write(as_user(app, 2), "patch", BASE + "/1", {"is_active": False})
    assert allowed.status_code == 200
    assert allowed.json["professional"]["is_active"] is False


def test_create_normalizes_and_serializes_professional(app):
    linked_id = user_id(app, "vinculado")
    professional = create(app, user_id=linked_id)
    assert professional["registration_number"] == "CRM/SP 12345"
    assert professional["full_name"] == "ANA SILVA"
    assert professional["phone"] == "11988887777"
    assert professional["email"] == "ana@example.com"
    assert professional["user_id"] == linked_id
    assert professional["user"]["username"] == "VINCULADO"
    assert professional["is_active"] is True
    assert professional["created_at"]
    assert professional["updated_at"]

    response = as_user(app, 1).get(BASE + f"/{professional['id']}")
    assert response.status_code == 200
    assert response.json["professional"] == professional


def test_optional_contact_fields_can_be_omitted(app):
    professional = create(app, phone=None, email=None, user_id=None)
    assert professional["phone"] is None
    assert professional["email"] is None
    assert professional["user_id"] is None
    assert professional["user"] is None


@pytest.mark.parametrize("payload,field", [
    ({"registration_number": "registro#$"}, "registration_number"),
    ({"full_name": "Ana"}, "full_name"),
    ({"phone": "123"}, "phone"),
    ({"email": "invalido"}, "email"),
    ({"user_id": "1"}, "user_id"),
    ({"user_id": 0}, "user_id"),
    ({"unexpected": "x"}, None),
])
def test_create_validation_errors(app, payload, field):
    response = write(as_user(app, 1), "post", BASE, create_payload(**payload))
    assert response.status_code == 400
    if field is not None:
        assert field in response.json["errors"]


@pytest.mark.parametrize("body", [None, [], "text", {}])
def test_create_requires_json_object(app, body):
    response = write(as_user(app, 1), "post", BASE, body)
    assert response.status_code == 400


def test_optional_registration_when_profession_does_not_require_it(app):
    professional = create(app, registration_number=None)
    assert professional["registration_number"] is None


def test_registration_required_for_medicine(app):
    medicine_id = ids_by_code(app, Profession)["MED"]
    response = write(as_user(app, 1), "post", BASE, create_payload(
        profession_id=medicine_id, registration_number=None,
    ))
    assert response.status_code == 400
    assert response.json["code"] == "registration_required"


def test_duplicate_registration_within_same_body_is_rejected(app):
    profession_id = ids_by_code(app, Profession)["MED"]
    specialty_id = _seed_specialty(app, profession_id, "Cardiologia")
    body_id = ids_by_code(app, RegistrationBody)["CRM"]
    payload = create_payload(
        profession_id=profession_id, registration_number="12345",
        qualifications=[{
            "specialty_id": specialty_id,
            "registration_body_id": body_id,
            "registration_number": "12345",
        }],
    )
    first = write(as_user(app, 1), "post", BASE, payload)
    assert first.status_code == 201, first.json
    duplicate = write(as_user(app, 1), "post", BASE, payload)
    assert duplicate.status_code == 409
    assert duplicate.json["code"] == "duplicate_registration"


def _seed_specialty(app, profession_id, name):
    with app.app_context():
        specialty = Specialty(
            profession_id=profession_id, code=name.upper().replace(" ", "_"), name=name
        )
        db.session.add(specialty)
        db.session.commit()
        return specialty.id


def test_duplicate_user_link_is_rejected(app):
    linked_id = user_id(app, "vinculado")
    create(app, user_id=linked_id)
    duplicate = write(as_user(app, 1), "post", BASE, create_payload(
        registration_number="CRM/SP 22222", user_id=linked_id,
    ))
    assert duplicate.status_code == 409
    assert "Usuário" in duplicate.json["error"]


def test_inactive_user_cannot_be_linked(app):
    inactive_id = user_id(app, "inativo")
    response = write(as_user(app, 1), "post", BASE, create_payload(user_id=inactive_id))
    assert response.status_code == 400
    assert "inativo" in response.json["error"]


def test_existing_inactive_user_link_is_preserved_on_update(app):
    linked_id = user_id(app, "vinculado")
    professional = create(app, user_id=linked_id)
    with app.app_context():
        db.session.get(User, linked_id).is_active = False
        db.session.commit()
    response = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "user_id": linked_id, "full_name": "Ana Maria Silva",
    })
    assert response.status_code == 200
    assert response.json["professional"]["user_id"] == linked_id


def test_update_changes_fields_and_rejects_empty_payload(app):
    professional = create(app)
    client = as_user(app, 1)
    assert write(client, "patch", BASE + f"/{professional['id']}", {}).status_code == 400
    updated = write(client, "patch", BASE + f"/{professional['id']}", {
        "registration_number": "coren-sp 9876",
        "full_name": "Ana Paula Silva",
        "phone": "1133334444",
        "email": "ana.paula@example.com",
    })
    assert updated.status_code == 200
    body = updated.json["professional"]
    assert body["registration_number"] == "COREN-SP 9876"
    assert body["full_name"] == "ANA PAULA SILVA"
    assert body["phone"] == "1133334444"
    assert body["email"] == "ana.paula@example.com"


def test_unknown_update_field_is_rejected(app):
    professional = create(app)
    response = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "unexpected": "x",
    })
    assert response.status_code == 400
    assert response.json["fields"] == ["unexpected"]


def test_status_endpoint_requires_only_boolean(app):
    professional = create(app)
    client = as_user(app, 1)
    path = BASE + f"/{professional['id']}/status"
    assert write(client, "patch", path, {}).status_code == 400
    assert write(client, "patch", path, {"is_active": "false"}).status_code == 400

    response = write(client, "patch", path, {"is_active": False})
    assert response.status_code == 200
    assert response.json["professional"]["is_active"] is False
    assert as_user(app, 1).get(BASE + f"/{professional['id']}").json["professional"]["is_active"] is False


def test_missing_professional_returns_404(app):
    client = as_user(app, 1)
    assert client.get(BASE + "/999").status_code == 404
    assert write(client, "patch", BASE + "/999", {"full_name": "Ana Silva"}).status_code == 404
    assert write(client, "patch", BASE + "/999/status", {"is_active": False}).status_code == 404


def test_list_searches_and_paginates(app):
    create(app, registration_number="CRM/SP 12345", full_name="Ana Silva")
    create(app, registration_number="COREN/SP 98765", full_name="Bruno Costa")
    create(app, registration_number="CRM/RJ 22222", full_name="Carla Dias")

    client = as_user(app, 1)
    first = client.get(BASE + "?page=1&per_page=2")
    assert first.status_code == 200
    assert [item["full_name"] for item in first.json["professionals"]] == [
        "ANA SILVA", "BRUNO COSTA",
    ]
    assert first.json["total"] == 3
    assert first.json["page"] == 1
    assert first.json["per_page"] == 2

    second = client.get(BASE + "?page=2&per_page=2")
    assert [item["full_name"] for item in second.json["professionals"]] == ["CARLA DIAS"]

    search = client.get(BASE + "?search=ana%20silva")
    assert [item["full_name"] for item in search.json["professionals"]] == ["ANA SILVA"]

    registration = client.get(BASE + "?search=crm%20rj")
    assert [item["full_name"] for item in registration.json["professionals"]] == ["CARLA DIAS"]

    empty = client.get(BASE + "?search=***")
    assert empty.json["total"] == 0


@pytest.mark.parametrize("query", [
    "?page=0", "?per_page=0", "?per_page=101", "?page=x", "?per_page=x",
])
def test_invalid_pagination(app, query):
    assert as_user(app, 1).get(BASE + query).status_code == 400


def test_assignable_users_excludes_linked_and_inactive_users(app):
    linked_id = user_id(app, "vinculado")
    create(app, user_id=linked_id)
    response = as_user(app, 1).get(BASE + "/assignable-users")
    assert response.status_code == 200
    usernames = [user["username"] for user in response.json["users"]]
    assert "ADMIN" in usernames
    assert "COMMON" in usernames
    assert "VINCULADO" not in usernames
    assert "INATIVO" not in usernames


def _qualification_payload(app, profession_code="PSI", number="12345", **overrides):
    profession_id = ids_by_code(app, Profession)[profession_code]
    suffix = uuid.uuid4().hex[:8]
    specialty_id = _seed_specialty(
        app, profession_id, f"Especialidade {profession_code} {suffix}"
    )
    payload = {"specialty_id": specialty_id, "registration_number": number}
    payload.update(overrides)
    return payload


def test_verification_state_cannot_be_set_by_professional_payload(app):
    payload = create_payload(qualifications=[_qualification_payload(app,
        verification_status="manually_verified", evidence_note="forjado",
    )])
    response = write(as_user(app, 1), "post", BASE, payload)
    assert response.status_code == 400
    assert "verification_status" in str(response.json)
    with app.app_context():
        assert ProfessionalQualification.query.filter_by(
            verification_status="manually_verified"
        ).count() == 0


def _editable_qualification(qualification):
    return {
        field: qualification.get(field)
        for field in (
            "specialty_id", "registration_body_id", "registration_number", "uf",
            "issue_date", "valid_until", "is_primary",
        )
    }


def test_updating_qualifications_preserves_ids_and_verification(app):
    qualification = _qualification_payload(app)
    professional = create(app, qualifications=[qualification])
    qualification_id = professional["qualifications"][0]["id"]

    verified = write(as_user(app, 1), "post",
                     f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": "manually_verified",
        "evidence_note": "Conferido no site do conselho.",
    })
    assert verified.status_code == 200, verified.json

    updated = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "full_name": "Ana Paula Silva",
        "qualifications": [_editable_qualification(professional["qualifications"][0])],
    })
    assert updated.status_code == 200, updated.json
    item = updated.json["professional"]["qualifications"][0]
    assert item["id"] == qualification_id
    assert item["verification_status"] == "manually_verified"


def test_changing_registration_number_invalidates_manual_verification(app):
    professional = create(app, qualifications=[_qualification_payload(app)])
    item = professional["qualifications"][0]
    qualification_id = item["id"]

    verified = write(as_user(app, 1), "post",
                     f"/api/v1/qualifications/{qualification_id}/verify", {
        "verification_status": "manually_verified",
        "evidence_note": "Conferido no site do conselho.",
    })
    assert verified.status_code == 200, verified.json

    editable = _editable_qualification(item)
    editable["registration_number"] = "99999"
    updated = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "qualifications": [editable],
    })
    assert updated.status_code == 200, updated.json
    result = updated.json["professional"]["qualifications"][0]
    assert result["id"] == qualification_id
    assert result["registration_number"] == "99999"
    assert result["verification_status"] != "manually_verified"
    assert result["verified_at"] is None
    with app.app_context():
        qualification = db.session.get(ProfessionalQualification, qualification_id)
        assert qualification.verified_by_user_id is None
        assert qualification.evidence_note in (None, "")


def test_inactive_specialty_link_is_preserved_on_update(app):
    qualification = _qualification_payload(app, number=None)
    professional = create(app, qualifications=[qualification])
    specialty_id = professional["qualifications"][0]["specialty_id"]

    status = write(as_user(app, 1), "patch", f"/api/v1/specialties/{specialty_id}/status",
                   {"active": False})
    assert status.status_code == 200

    updated = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "full_name": "Ana Maria Silva",
        "qualifications": [_editable_qualification(professional["qualifications"][0])],
    })
    assert updated.status_code == 200, updated.json

    other_specialty = _seed_specialty(app, ids_by_code(app, Profession)["PSI"], "Outra Inativa")
    write(as_user(app, 1), "patch", f"/api/v1/specialties/{other_specialty}/status",
          {"active": False})
    new_link = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "qualifications": [{"specialty_id": other_specialty, "registration_number": "999"}],
    })
    assert new_link.status_code == 400


def test_registration_requirement_uses_qualifications_not_legacy_field(app):
    medicine_id = ids_by_code(app, Profession)["MED"]
    legacy_only = write(as_user(app, 1), "post", BASE, create_payload(
        profession_id=medicine_id, registration_number="CRM/SP 11111",
    ))
    assert legacy_only.status_code == 400
    assert legacy_only.json["code"] == "registration_required"

    with_qualification = write(as_user(app, 1), "post", BASE, create_payload(
        profession_id=medicine_id, registration_number=None,
        qualifications=[_qualification_payload(app, "MED", "12345")],
    ))
    assert with_qualification.status_code == 201, with_qualification.json


def test_master_setting_requires_registration_for_other_professions(app):
    with app.app_context():
        settings = SystemSettings.query.one()
        settings.require_registration_master = True
        db.session.commit()

    denied = write(as_user(app, 1), "post", BASE, create_payload(registration_number=None))
    assert denied.status_code == 400
    assert denied.json["code"] == "registration_required"


def test_profession_change_revalidates_registration(app):
    professional = create(app, registration_number=None)
    medicine_id = ids_by_code(app, Profession)["MED"]
    denied = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "profession_id": medicine_id,
    })
    assert denied.status_code == 400
    assert denied.json["code"] == "registration_required"

    allowed = write(as_user(app, 1), "patch", BASE + f"/{professional['id']}", {
        "profession_id": medicine_id,
        "qualifications": [_qualification_payload(app, "MED", "54321")],
    })
    assert allowed.status_code == 200, allowed.json


def test_qualification_rejects_impossible_date(app):
    payload = create_payload(qualifications=[_qualification_payload(
        app, issue_date="2026-02-30",
    )])
    response = write(as_user(app, 1), "post", BASE, payload)
    assert response.status_code == 400
    assert "qualifications.0.issue_date" in response.json["errors"]


def test_qualification_rejects_impossible_date_range(app):
    payload = create_payload(qualifications=[_qualification_payload(
        app, issue_date="2026-05-10", valid_until="2026-05-01",
    )])
    response = write(as_user(app, 1), "post", BASE, payload)
    assert response.status_code == 400
    assert "qualifications.0.valid_until" in response.json["errors"]


def test_only_one_primary_qualification(app):
    first = _qualification_payload(app, "PSI", "1111", is_primary=True)
    second = _qualification_payload(app, "PSI", "2222", is_primary=True)
    response = write(as_user(app, 1), "post", BASE, create_payload(
        qualifications=[first, second],
    ))
    assert response.status_code == 400
    assert "is_primary" in str(response.json)


def test_duplicate_registration_without_body_is_rejected(app):
    payload = create_payload(qualifications=[_qualification_payload(app, "PSI", "7777")])
    assert write(as_user(app, 1), "post", BASE, payload).status_code == 201
    duplicate = write(as_user(app, 1), "post", BASE, create_payload(
        qualifications=[_qualification_payload(app, "PSI", "7777")],
    ))
    assert duplicate.status_code == 409
    assert duplicate.json["code"] == "duplicate_registration"


def test_search_matches_qualification_registration_number(app):
    create(app, registration_number=None,
           qualifications=[_qualification_payload(app, "PSI", " Abel-123 ")])
    response = as_user(app, 1).get(BASE + "?search=abel")
    assert response.json["total"] == 1
