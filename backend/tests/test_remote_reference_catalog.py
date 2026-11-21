import socket

import pytest

from app import create_app
from app.config import Config
from app.reference_catalog_remote import (
    RemoteCatalogError,
    _https_get,
    fetch_remote_json,
    validate_remote_url,
)


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setattr(
        Config, "SQLALCHEMY_DATABASE_URI", "sqlite:///:memory:"
    )
    monkeypatch.setattr(Config, "SECRET_KEY", "remote-catalog-secret")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    app = create_app()
    app.config["TESTING"] = True
    return app


def _public_dns(*_args, **_kwargs):
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]


@pytest.fixture(autouse=True)
def _allow_public_host(monkeypatch):
    monkeypatch.setattr(Config, "REFERENCE_CATALOG_ALLOWED_HOSTS", ("fhir.saude.gov.br",))
    monkeypatch.setattr(Config, "REFERENCE_CATALOG_TIMEOUT_SECONDS", 2)
    monkeypatch.setattr(
        Config, "REFERENCE_CATALOG_MAX_RESPONSE_BYTES", 1024
    )
    monkeypatch.setattr(socket, "getaddrinfo", _public_dns)


def test_validate_remote_url_accepts_configured_https_host(app):
    with app.app_context():
        assert validate_remote_url(
            "https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json"
        ) == "https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json"


@pytest.mark.parametrize("url", [
    "http://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json",
    "https://example.com/catalog.json",
    "https://fhir.saude.gov.br:8443/catalog.json",
    "https://user@fhir.saude.gov.br/catalog.json",
    "https://fhir.saude.gov.br/catalog.json?token=abc",
    "https://127.0.0.1/catalog.json",
])
def test_validate_remote_url_rejects_unsafe_destinations(app, url):
    with app.app_context(), pytest.raises(RemoteCatalogError) as error:
        validate_remote_url(url)
    assert error.value.code == "remote_invalid_url"
    assert error.value.status == 400


def test_validate_remote_url_rejects_private_dns(app, monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *args, **kwargs: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443)),
    ])
    with app.app_context(), pytest.raises(RemoteCatalogError) as error:
        validate_remote_url("https://fhir.saude.gov.br/catalog.json")
    assert error.value.code == "remote_unavailable"


def test_fetch_remote_json_decodes_payload(app, monkeypatch):
    from app import reference_catalog_remote

    monkeypatch.setattr(
        reference_catalog_remote, "_https_get",
        lambda url, timeout, maximum: b'{"resourceType":"CodeSystem","concept":[]}',
    )
    with app.app_context():
        payload, url = fetch_remote_json("https://fhir.saude.gov.br/catalog.json")
    assert payload["resourceType"] == "CodeSystem"
    assert url == "https://fhir.saude.gov.br/catalog.json"


def test_fetch_remote_json_rejects_invalid_json(app, monkeypatch):
    from app import reference_catalog_remote

    monkeypatch.setattr(
        reference_catalog_remote, "_https_get",
        lambda url, timeout, maximum: b"not-json",
    )
    with app.app_context(), pytest.raises(RemoteCatalogError) as error:
        fetch_remote_json("https://fhir.saude.gov.br/catalog.json")
    assert error.value.code == "remote_invalid_response"
    assert error.value.status == 502


def test_https_client_does_not_follow_redirects(app, monkeypatch):
    from app import reference_catalog_remote

    class FakeSocket:
        def settimeout(self, _timeout):
            pass

        def connect(self, _address):
            pass

        def close(self):
            pass

    class FakeTLSContext:
        def wrap_socket(self, raw_socket, server_hostname):
            assert server_hostname == "fhir.saude.gov.br"
            return raw_socket

    class FakeResponse:
        status = 302

        def read(self, _maximum):
            return b"redirect"

    class FakeConnection:
        instances = []

        def __init__(self, *_args, **_kwargs):
            self.requests = []
            self.instances.append(self)

        def request(self, method, path, headers):
            self.requests.append((method, path, headers))

        def getresponse(self):
            return FakeResponse()

        def close(self):
            pass

    monkeypatch.setattr(
        reference_catalog_remote,
        "_resolve_public_addresses",
        lambda _host: ["93.184.216.34"],
    )
    monkeypatch.setattr(
        reference_catalog_remote.socket, "socket",
        lambda *_args, **_kwargs: FakeSocket(),
    )
    monkeypatch.setattr(
        reference_catalog_remote.ssl, "create_default_context", FakeTLSContext
    )
    monkeypatch.setattr(
        reference_catalog_remote.http.client, "HTTPSConnection", FakeConnection
    )
    with app.app_context(), pytest.raises(RemoteCatalogError) as error:
        _https_get("https://fhir.saude.gov.br/catalog.json", 2, 1024)
    assert error.value.code == "remote_http_error"
    assert FakeConnection.instances[0].requests[0][0] == "GET"
