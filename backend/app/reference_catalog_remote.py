"""Busca segura de catálogos de referência em APIs externas.

A origem é configurada pelo administrador, mas a aplicação mantém o controle do
que é aceito: somente HTTPS, hosts permitidos, endereços públicos, sem
redirecionamentos, com tempo limite e limite de tamanho da resposta.
"""

import http.client
import ipaddress
import json
import socket
import ssl
import time
from urllib.parse import urlsplit

from flask import current_app


class RemoteCatalogError(Exception):
    """Falha ao consultar a API de origem de um catálogo."""

    def __init__(self, code, message, status):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def _allowed_hosts():
    return {
        str(host).strip().lower()
        for host in current_app.config.get("REFERENCE_CATALOG_ALLOWED_HOSTS", ())
        if str(host).strip()
    }


def _resolve_public_addresses(hostname):
    try:
        records = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise RemoteCatalogError(
            "remote_unavailable", "API de origem indisponível.", 503
        ) from exc
    addresses = list(dict.fromkeys(record[4][0] for record in records))
    try:
        unsafe = any(not ipaddress.ip_address(address).is_global for address in addresses)
    except ValueError as exc:
        raise RemoteCatalogError(
            "remote_unavailable", "Destino da API de origem não permitido.", 503
        ) from exc
    if not addresses or unsafe:
        raise RemoteCatalogError(
            "remote_unavailable", "Destino da API de origem não permitido.", 503
        )
    return addresses


def validate_remote_url(value):
    """Valida a URL configurada antes de qualquer conexão de rede."""
    if not isinstance(value, str) or not value.strip():
        raise RemoteCatalogError(
            "remote_url_missing", "Configure a URL de origem do catálogo.", 400
        )
    url = value.strip()
    if len(url) > 500:
        raise RemoteCatalogError(
            "remote_invalid_url", "URL de origem muito longa.", 400
        )
    parsed = urlsplit(url)
    hostname = parsed.hostname
    if (
        parsed.scheme != "https"
        or not hostname
        or parsed.username
        or parsed.password
        or parsed.port not in (None, 443)
        or parsed.query
        or parsed.fragment
        or parsed.netloc.lower() != hostname.lower()
        or hostname.lower() not in _allowed_hosts()
    ):
        raise RemoteCatalogError(
            "remote_invalid_url", "URL HTTPS fora da lista de destinos permitidos.", 400
        )
    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        pass
    else:
        raise RemoteCatalogError(
            "remote_invalid_url", "Use um nome de host permitido, não um endereço IP.", 400
        )
    _resolve_public_addresses(hostname)
    return url


def _https_get(url, timeout, max_bytes):
    parsed = urlsplit(url)
    hostname = parsed.hostname
    addresses = _resolve_public_addresses(hostname)
    path = parsed.path or "/"
    context = ssl.create_default_context()
    headers = {"Accept": "application/json", "User-Agent": "TCQ-Clinic/1.0"}
    last_error = None
    deadline = time.monotonic() + timeout
    for address in addresses:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise RemoteCatalogError(
                "remote_timeout", "A API de origem excedeu o tempo limite.", 504
            )
        raw_socket = None
        connection = None
        try:
            raw_socket = socket.socket(
                socket.AF_INET6 if ":" in address else socket.AF_INET,
                socket.SOCK_STREAM,
            )
            raw_socket.settimeout(remaining)
            destination = (address, 443, 0, 0) if ":" in address else (address, 443)
            raw_socket.connect(destination)
            tls_socket = context.wrap_socket(raw_socket, server_hostname=hostname)
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise RemoteCatalogError(
                    "remote_timeout", "A API de origem excedeu o tempo limite.", 504
                )
            tls_socket.settimeout(remaining)
            connection = http.client.HTTPSConnection(
                hostname, 443, timeout=remaining, context=context
            )
            connection.sock = tls_socket
            connection.request("GET", path, headers=headers)
            response = connection.getresponse()
            body = response.read(max_bytes + 1)
            if len(body) > max_bytes:
                raise RemoteCatalogError(
                    "remote_invalid_response",
                    "Resposta da API excede o limite permitido.",
                    502,
                )
            if 300 <= response.status < 400:
                raise RemoteCatalogError(
                    "remote_http_error", "Redirecionamentos não são permitidos.", 502
                )
            if not 200 <= response.status < 300:
                raise RemoteCatalogError(
                    "remote_http_error", "A API de origem retornou uma falha HTTP.", 502
                )
            return body
        except RemoteCatalogError:
            raise
        except (TimeoutError, socket.timeout) as exc:
            raise RemoteCatalogError(
                "remote_timeout", "A API de origem excedeu o tempo limite.", 504
            ) from exc
        except (OSError, ssl.SSLError, http.client.HTTPException) as exc:
            last_error = exc
        finally:
            if connection is not None:
                connection.close()
            elif raw_socket is not None:
                raw_socket.close()
    raise RemoteCatalogError(
        "remote_unavailable", "API de origem indisponível.", 503
    ) from last_error


def fetch_remote_json(url):
    """Busca e decodifica o JSON da origem configurada."""
    validated = validate_remote_url(url)
    timeout = current_app.config.get("REFERENCE_CATALOG_TIMEOUT_SECONDS", 10)
    max_bytes = current_app.config.get(
        "REFERENCE_CATALOG_MAX_RESPONSE_BYTES", 5 * 1024 * 1024
    )
    body = _https_get(validated, timeout, max_bytes)
    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RemoteCatalogError(
            "remote_invalid_response", "A API de origem retornou JSON inválido.", 502
        ) from exc
    if not isinstance(payload, (dict, list)):
        raise RemoteCatalogError(
            "remote_invalid_response", "A API de origem retornou JSON inválido.", 502
        )
    return payload, validated
