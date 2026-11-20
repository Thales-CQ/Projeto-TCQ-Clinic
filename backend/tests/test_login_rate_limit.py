import time

import pytest

from app import create_app
from app.config import Config
from app.extensions import db
from app.models import User


PASSWORD = "senha-de-teste-005"
BASE = "/api/v1/auth"


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setattr(Config, "SQLALCHEMY_DATABASE_URI", "sqlite:///:memory:")
    monkeypatch.setattr(Config, "SECRET_KEY", "chave-exclusiva-dos-testes")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    monkeypatch.setattr(Config, "LOGIN_MAX_FAILED_ATTEMPTS", 2)
    monkeypatch.setattr(Config, "LOGIN_RATE_WINDOW_SECONDS", 60)
    app = create_app()
    app.config["TESTING"] = True
    with app.app_context():
        db.create_all()
        user = User(username="admin")
        user.set_password(PASSWORD)
        db.session.add(user)
        db.session.commit()
    try:
        yield app
    finally:
        with app.app_context():
            db.session.remove()
            db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client()


def csrf_headers(client):
    response = client.get(f"{BASE}/me")
    return {"X-CSRF-Token": response.json["csrf_token"], "Origin": "http://localhost"}


def attempt(client, password="errada", username="admin"):
    return client.post(
        f"{BASE}/login",
        json={"username": username, "password": password},
        headers=csrf_headers(client),
    )


def test_failed_logins_are_limited_with_retry_after(client):
    assert attempt(client).status_code == 401
    assert attempt(client).status_code == 401

    blocked = attempt(client)
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert blocked.json["error"]
    assert "user" not in blocked.json


def test_successful_login_clears_failure_history(app, client):
    assert attempt(client).status_code == 401
    assert attempt(client, password=PASSWORD).status_code == 200
    # Um sucesso reinicia a janela: o limite não atinge quem acertou a senha.
    assert attempt(client).status_code == 401
    assert attempt(client, password=PASSWORD).status_code == 200


def test_limit_is_scoped_to_username(app, client):
    assert attempt(client, username="admin").status_code == 401
    assert attempt(client, username="admin").status_code == 401
    assert attempt(client, username="admin").status_code == 429
    assert attempt(client, username="outro").status_code == 401


def test_expired_failures_allow_login_again(app, client):
    limiter = app.extensions["login_rate_limiter"]
    assert attempt(client).status_code == 401
    assert attempt(client).status_code == 401
    assert attempt(client).status_code == 429

    with limiter._lock:
        attempts = limiter._failures[("127.0.0.1", "admin")]
        attempts.clear()
        attempts.append(time.monotonic() - limiter.window_seconds - 1)

    assert attempt(client, password=PASSWORD).status_code == 200
