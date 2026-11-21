"""Registro de eventos básicos de auditoria das operações de escrita.

O evento é gravado em transação própria, depois que a view terminou: diversas
roteiras confirmam a operação antes de devolver a resposta, e a auditoria não
pode alterar o resultado da requisição original. Uma falha ao gravar o evento
é registrada em log, mas nunca muda a resposta da operação de negócio.
"""

import re
import unicodedata
from datetime import datetime, timezone
from functools import wraps

from flask import current_app, request
from sqlalchemy import JSON, DateTime, bindparam, text
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.exceptions import HTTPException

from app.database_safety import DatabaseTargetMismatch
from app.extensions import db
from app.security import resolve_active_user


# Nomes normalizados (sem acento, caixa ou pontuação) que nunca devem aparecer
# nem mesmo como metadados do evento.
SENSITIVE_FIELDS = frozenset({
    "password", "newpassword", "currentpassword", "oldpassword", "senha",
    "novasenha", "senhaatual", "credential", "credentials", "credencial",
    "secret", "passphrase", "privatekey", "apikey", "authorization", "auth",
    "token", "accesstoken", "refreshtoken", "refresh", "csrftoken", "session",
    "cookie", "pin", "otp", "captcha", "cpf", "cnpj", "rg", "evidence",
    "evidencenote", "signature", "assinatura",
})

ID_ARGUMENTS = (
    "user_id", "profile_id", "patient_id", "professional_id", "profession_id",
    "specialty_id", "qualification_id", "catalog_id",
)

RESPONSE_WRAPPERS = (
    "user", "profile", "patient", "professional", "specialty", "profession",
    "reference_catalog", "qualification",
)

# Identificadores simples e previsíveis, para que chaves arbitrárias enviadas
# pelo cliente não poluam os detalhes do evento.
_FIELD_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,49}$")
_MAX_FIELDS = 30
_MAX_ENTITY_ID_LENGTH = 60

AUDIT_INSERT = text("""
    INSERT INTO audit_events
        (actor_user_id, action, entity_type, entity_id, result, details, occurred_at)
    VALUES
        (:actor_user_id, :action, :entity_type, :entity_id, :result, :details, :occurred_at)
""").bindparams(
    bindparam("details", type_=JSON()),
    bindparam("occurred_at", type_=DateTime(timezone=True)),
)

# Distingue "detectar automaticamente" de "sem identificador". Sem isso, uma
# criação que falha herda o id do autor como se fosse a entidade afetada.
_AUTO = object()


def _normalize_field(name):
    ascii_name = unicodedata.normalize("NFKD", str(name)).encode(
        "ascii", "ignore"
    ).decode("ascii")
    return re.sub(r"[^a-z0-9]", "", ascii_name.lower())


def _status_code(response):
    if isinstance(response, tuple):
        for item in reversed(response):
            if isinstance(item, int):
                return item
        return 200
    return getattr(response, "status_code", 200) or 200


def _result(status):
    return "success" if 200 <= status < 300 else "failure"


def _response_payload(response):
    body = response[0] if isinstance(response, tuple) else response
    return body.get_json(silent=True) if hasattr(body, "get_json") else None


def _auto_entity_id(kwargs, response):
    for key in ID_ARGUMENTS:
        if kwargs.get(key) is not None:
            return str(kwargs[key])
    payload = _response_payload(response)
    if isinstance(payload, dict):
        for wrapper in RESPONSE_WRAPPERS:
            value = payload.get(wrapper)
            if isinstance(value, dict) and value.get("id") is not None:
                return str(value["id"])
    return None


def _resolve_entity_id(spec, kwargs, response, actor_id):
    if spec is _AUTO:
        value = _auto_entity_id(kwargs, response)
    elif callable(spec):
        value = spec(kwargs, response, actor_id)
    elif spec == "actor":
        value = actor_id
    else:
        value = spec
    return str(value)[:_MAX_ENTITY_ID_LENGTH] if value is not None else None


def _details(status):
    payload = request.get_json(silent=True)
    fields = set()
    if isinstance(payload, dict):
        for key in payload:
            name = str(key)
            if not _FIELD_PATTERN.fullmatch(name):
                continue
            if _normalize_field(name) in SENSITIVE_FIELDS:
                continue
            fields.add(name)
    return {
        "method": request.method,
        "path": request.path,
        "status": status,
        "fields": sorted(fields)[:_MAX_FIELDS],
    }


def _event_entity(spec, kwargs, response, actor_id):
    """Resolve a entidade sem deixar um erro de auditoria mudar a resposta."""
    try:
        return _resolve_entity_id(spec, kwargs, response, actor_id)
    except Exception:
        current_app.logger.warning(
            "Não foi possível resolver a entidade do evento de auditoria."
        )
        return None


def _record(actor_id, action, entity_type, entity_id, status):
    # Conexão própria: a sessão da requisição já foi confirmada (ou revertida)
    # pela view, e seu commit/rollback pertence à operação de negócio.
    try:
        params = {
            "actor_user_id": actor_id,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "result": _result(status),
            "details": _details(status),
            "occurred_at": datetime.now(timezone.utc),
        }
        with db.engine.begin() as connection:
            connection.execute(AUDIT_INSERT, params)
    except DatabaseTargetMismatch:
        # O guard de validação barrou o destino; a escrita de negócio já
        # terminou e relançar aqui transformaria um resultado válido em 500.
        current_app.logger.critical(
            "Auditoria bloqueada: destino de banco inválido para %s/%s.",
            action, entity_type,
        )
    except SQLAlchemyError:
        current_app.logger.warning(
            "Não foi possível registrar o evento de auditoria %s/%s.",
            action, entity_type,
        )
    except Exception:
        current_app.logger.warning(
            "Falha inesperada ao registrar o evento de auditoria %s/%s.",
            action, entity_type,
        )


def audit_action(action, entity_type, entity_id=_AUTO):
    """Registra autor, ação, entidade, data/hora e resultado de uma escrita.

    Falhas retornadas pela view e exceções tratadas como 4xx/5xx pelo Flask
    também geram evento, com o identificador conhecido no momento da falha.
    """

    def decorate(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            actor = resolve_active_user()
            actor_id = actor.id if actor is not None else None

            try:
                response = view(*args, **kwargs)
            except HTTPException as exc:
                status = exc.code or 500
                _record(
                    actor_id, action, entity_type,
                    _event_entity(entity_id, kwargs, None, actor_id), status,
                )
                raise
            except Exception:
                _record(
                    actor_id, action, entity_type,
                    _event_entity(entity_id, kwargs, None, actor_id), 500,
                )
                raise

            status = _status_code(response)
            target = _event_entity(entity_id, kwargs, response, actor_id)
            _record(actor_id, action, entity_type, target, status)
            return response

        return wrapped

    return decorate
