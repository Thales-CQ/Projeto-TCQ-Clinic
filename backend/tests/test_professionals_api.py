import pytest
from flask_migrate import upgrade

from app import create_app
from app.admin_profile import sync_admin_profile
from app.config import Config
from app.extensions import db
from app.models import (
    Permission, Profession, ProfessionalQualification, Profile,
    RegistrationBody, Specialty, User,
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
