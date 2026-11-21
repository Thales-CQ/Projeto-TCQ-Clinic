from datetime import date

import pytest
import sqlalchemy as sa
from flask import jsonify, redirect
from flask_migrate import downgrade, upgrade
from sqlalchemy.exc import SQLAlchemyError

from app import create_app
from app.admin_profile import sync_admin_profile
from app.audit import _result, _status_code
from app.config import Config
from app.database_safety import DatabaseTargetMismatch
from app.extensions import db
from app.models import AuditEvent, Patient, Profession, SystemSettings, User


SETTINGS_URL = "/api/v1/system-settings"
PASSWORD = "senha-original-123"


@pytest.fixture
def app(monkeypatch, tmp_path):
    monkeypatch.setattr(
        Config, "SQLALCHEMY_DATABASE_URI", f"sqlite:///{tmp_path / 'audit.db'}"
    )
    monkeypatch.setattr(Config, "SECRET_KEY", "audit-secret")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    app = create_app()
    app.config["TESTING"] = True
    with app.app_context():
        upgrade()
        admin = User(username="admin", is_admin=True)
        admin.set_password(PASSWORD)
        db.session.add(admin)
        db.session.flush()
        sync_admin_profile(admin)
        common = User(username="common")
        common.set_password(PASSWORD)
        db.session.add(common)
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


def events(app):
    with app.app_context():
        return [
            {
                "actor_user_id": event.actor_user_id,
                "action": event.action,
                "entity_type": event.entity_type,
                "entity_id": event.entity_id,
                "result": event.result,
                "details": event.details,
                "occurred_at": event.occurred_at,
            }
            for event in AuditEvent.query.order_by(AuditEvent.id).all()
        ]


def test_write_records_author_action_entity_time_and_result(app):
    response = write(app, "put", SETTINGS_URL, {
        "require_registration_master": True, "snapshot_max_age_days": 30,
    })
    assert response.status_code == 200

    recorded = events(app)
    assert len(recorded) == 1
    event = recorded[0]
    assert event["actor_user_id"] == 1
    assert event["action"] == "system_settings.update"
    assert event["entity_type"] == "system_settings"
    assert event["entity_id"] == "global"
    assert event["result"] == "success"
    assert event["occurred_at"] is not None
    assert event["details"]["method"] == "PUT"
    assert event["details"]["status"] == 200
    assert "require_registration_master" in event["details"]["fields"]


def test_failed_write_records_failure_without_changing_data(app):
    response = write(app, "put", SETTINGS_URL, {"snapshot_max_age_days": 0})
    assert response.status_code == 400

    recorded = events(app)
    assert len(recorded) == 1
    assert recorded[0]["action"] == "system_settings.update"
    assert recorded[0]["result"] == "failure"
    assert recorded[0]["details"]["status"] == 400
    with app.app_context():
        assert SystemSettings.query.one().snapshot_max_age_days == 90


def test_created_entity_id_is_recorded(app):
    with app.app_context():
        profession_id = Profession.query.filter_by(code="MED").one().id

    response = write(app, "post", "/api/v1/specialties", {
        "profession_id": profession_id, "code": "AUDITORIA", "name": "Especialidade de teste",
    })
    assert response.status_code == 201, response.json

    recorded = events(app)
    assert len(recorded) == 1
    assert recorded[0]["action"] == "specialties.create"
    assert recorded[0]["entity_type"] == "specialty"
    assert recorded[0]["entity_id"] == str(response.json["specialty"]["id"])
    assert recorded[0]["result"] == "success"


def test_self_service_password_change_is_audited_without_secrets(app):
    response = write(app, "patch", "/api/v1/auth/me/password", {
        "current_password": PASSWORD, "new_password": "nova-senha-segura-456",
    }, user_id=2)
    assert response.status_code == 200, response.json

    recorded = events(app)
    assert len(recorded) == 1
    event = recorded[0]
    assert event["actor_user_id"] == 2
    assert event["action"] == "auth.change_own_password"
    assert event["entity_id"] == "2"
    assert event["details"]["fields"] == []
    assert PASSWORD not in str(event["details"])
    assert "nova-senha-segura-456" not in str(event["details"])


def test_unauthorized_user_cannot_write_and_failure_is_recorded(app):
    response = write(app, "put", SETTINGS_URL, {"snapshot_max_age_days": 30}, user_id=2)
    assert response.status_code == 403

    recorded = events(app)
    assert len(recorded) == 1
    assert recorded[0]["actor_user_id"] == 2
    assert recorded[0]["result"] == "failure"
    with app.app_context():
        assert SystemSettings.query.one().snapshot_max_age_days == 90


def test_request_rejected_before_the_view_does_not_create_event(app):
    # O bloqueio de sessão do blueprint ocorre antes da view; nenhuma ação
    # chegou a ser executada e, portanto, não há evento para registrar.
    response = client(app).put(SETTINGS_URL, json={"snapshot_max_age_days": 30})
    assert response.status_code in (401, 403)
    assert events(app) == []


def test_audit_events_have_no_writable_or_readable_api(app):
    endpoints = {rule.endpoint for rule in app.url_map.iter_rules()}
    paths = {rule.rule for rule in app.url_map.iter_rules()}
    assert not any("audit" in endpoint for endpoint in endpoints)
    assert not any("audit" in path for path in paths)

    for method, path in (
        ("get", "/api/v1/audit-events"),
        ("post", "/api/v1/audit-events"),
        ("patch", "/api/v1/audit-events/1"),
        ("delete", "/api/v1/audit-events/1"),
    ):
        assert write(app, method, path, {}).status_code == 404
    assert events(app) == []


def test_failed_create_does_not_reuse_the_actor_as_entity_id(app):
    response = write(app, "post", "/api/v1/patients", {"campo_inexistente": 1})
    assert response.status_code == 400

    recorded = events(app)
    assert len(recorded) == 1
    assert recorded[0]["action"] == "patients.create"
    assert recorded[0]["actor_user_id"] == 1
    assert recorded[0]["result"] == "failure"
    assert recorded[0]["entity_id"] is None


def test_exception_records_failure_with_known_entity(app, monkeypatch):
    with app.app_context():
        patient = Patient(
            full_name="Paciente Teste", birth_date=date(1990, 1, 1), sex="M",
        )
        db.session.add(patient)
        db.session.commit()
        patient_id = patient.id

    cl = client(app)
    with cl.session_transaction() as session:
        session["user_id"] = 1
    token = cl.get("/api/v1/auth/me").json["csrf_token"]

    def fail_commit():
        raise SQLAlchemyError("falha simulada de banco")

    monkeypatch.setattr(db.session, "commit", fail_commit)
    response = cl.patch(
        f"/api/v1/patients/{patient_id}/status",
        json={"is_active": False},
        headers={"X-CSRF-Token": token, "Origin": "http://localhost"},
    )
    assert response.status_code == 500

    recorded = events(app)
    assert len(recorded) == 1
    assert recorded[0]["action"] == "patients.change_status"
    assert recorded[0]["result"] == "failure"
    assert recorded[0]["details"]["status"] == 500
    assert recorded[0]["entity_id"] == str(patient_id)


@pytest.mark.parametrize("error", [
    SQLAlchemyError("banco indisponível"),
    DatabaseTargetMismatch("destino de validação inválido"),
])
def test_audit_write_failure_does_not_change_response(app, monkeypatch, error):
    with app.app_context():
        engine = db.engine

    def fail_begin():
        raise error

    monkeypatch.setattr(engine, "begin", fail_begin)
    response = write(app, "put", SETTINGS_URL, {
        "require_registration_master": True, "snapshot_max_age_days": 30,
    })
    assert response.status_code == 200
    assert events(app) == []


def test_sensitive_field_names_are_redacted(app):
    response = write(app, "put", SETTINGS_URL, {
        "Password": "senha-secreta-xyz",
        "api_key": "chave-secreta-xyz",
        "Evidence_Note": "evidencia-secreta-xyz",
        "cpf": "52998224725",
        "snapshot_max_age_days": 30,
    })
    assert response.status_code == 400

    recorded = events(app)
    assert len(recorded) == 1
    details = recorded[0]["details"]
    assert details["fields"] == ["snapshot_max_age_days"]
    for secret in ("senha-secreta-xyz", "chave-secreta-xyz", "evidencia-secreta-xyz"):
        assert secret not in str(details)


def test_query_string_and_headers_are_not_recorded(app):
    cl = client(app)
    with cl.session_transaction() as session:
        session["user_id"] = 1
    token = cl.get("/api/v1/auth/me").json["csrf_token"]

    response = cl.put(
        SETTINGS_URL + "?token=segredo-na-query",
        json={"snapshot_max_age_days": 30},
        headers={
            "X-CSRF-Token": token, "Origin": "http://localhost",
            "Authorization": "Bearer segredo-no-header",
        },
    )
    assert response.status_code == 200

    details = events(app)[0]["details"]
    assert details["path"] == SETTINGS_URL
    assert "segredo-na-query" not in str(details)
    assert "segredo-no-header" not in str(details)


def test_status_code_handles_tuples_and_responses(app):
    with app.app_context():
        assert _status_code((jsonify({}), 201)) == 201
        assert _status_code((jsonify({}), {}, 302)) == 302
        assert _status_code(redirect("/")) == 302
        assert _result(200) == "success"
        assert _result(204) == "success"
        assert _result(302) == "failure"


def test_audit_migration_upgrade_and_downgrade(app):
    with app.app_context():
        downgrade(revision="c2d3e4f5a6b7")
        assert "audit_events" not in sa.inspect(db.engine).get_table_names()
        upgrade()
        inspector = sa.inspect(db.engine)
        assert "audit_events" in inspector.get_table_names()
        assert {column["name"] for column in inspector.get_columns("audit_events")} >= {
            "actor_user_id", "action", "entity_type", "entity_id", "result",
            "details", "occurred_at",
        }
        indexes = inspector.get_indexes("audit_events")
        assert {index["name"] for index in indexes} >= {
            "ix_audit_events_actor_user_id", "ix_audit_events_action",
            "ix_audit_events_entity", "ix_audit_events_occurred_at",
        }
        assert len([
            index for index in indexes if tuple(index["column_names"]) == ("action",)
        ]) == 1
        foreign_keys = inspector.get_foreign_keys("audit_events")
        assert any(
            key["referred_table"] == "users"
            and key["options"].get("ondelete") == "SET NULL"
            for key in foreign_keys
        )
