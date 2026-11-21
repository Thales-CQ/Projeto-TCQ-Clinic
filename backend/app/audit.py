"""Registro de eventos básicos de auditoria das operações de escrita.

O evento é gravado em transação própria, depois que a view terminou: diversas
roteiras confirmam a operação antes de devolver a resposta, e a auditoria não
pode alterar o resultado da requisição original.
"""

from datetime import datetime, timezone
from functools import wraps

from flask import current_app, request
from sqlalchemy import JSON, DateTime, bindparam, text
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.security import resolve_active_user


SENSITIVE_FIELDS = frozenset({
    "password", "new_password", "current_password", "credential", "secret",
    "token", "cpf", "evidence_note",
})

ID_ARGUMENTS = (
    "user_id", "profile_id", "patient_id", "professional_id", "profession_id",
    "specialty_id", "qualification_id", "catalog_id",
)

RESPONSE_WRAPPERS = (
    "user", "profile", "patient", "professional", "specialty", "profession",
    "reference_catalog", "qualification",
)


def _status_code(response):
    if isinstance(response, tuple) and len(response) > 1:
        return response[1] if isinstance(response[1], int) else 200
    return getattr(response, "status_code", 200)


def _response_payload(response):
    body = response[0] if isinstance(response, tuple) else response
    return body.get_json(silent=True) if hasattr(body, "get_json") else None


def _auto_entity_id(kwargs, response, actor_id):
    for key in ID_ARGUMENTS:
        if kwargs.get(key) is not None:
            return str(kwargs[key])
    payload = _response_payload(response)
    if isinstance(payload, dict):
        for wrapper in RESPONSE_WRAPPERS:
            value = payload.get(wrapper)
            if isinstance(value, dict) and value.get("id") is not None:
                return str(value["id"])
    return str(actor_id) if actor_id is not None else None


def _resolve_entity_id(spec, kwargs, response, actor_id):
    if callable(spec):
        value = spec(kwargs, response, actor_id)
    elif spec == "actor":
        value = actor_id
    elif spec is not None:
        value = spec
    else:
        value = _auto_entity_id(kwargs, response, actor_id)
    return str(value) if value is not None else None


def _details(status):
    payload = request.get_json(silent=True)
    fields = []
    if isinstance(payload, dict):
        fields = sorted(key for key in payload if key not in SENSITIVE_FIELDS)
    return {
        "method": request.method,
        "path": request.path,
        "status": status,
        "fields": fields,
    }


def _record(actor_id, action, entity_type, entity_id, status):
    # Conexão própria: a sessão da requisição já foi confirmada (ou revertida)
    # pela view, e seu commit/rollback pertence à operação de negócio.
    statement = text("""
        INSERT INTO audit_events
            (actor_user_id, action, entity_type, entity_id, result, details, occurred_at)
        VALUES
            (:actor_user_id, :action, :entity_type, :entity_id, :result, :details, :occurred_at)
    """).bindparams(
        bindparam("details", type_=JSON()),
        bindparam("occurred_at", type_=DateTime(timezone=True)),
    )
    params = {
        "actor_user_id": actor_id,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "result": "success" if status < 400 else "failure",
        "details": _details(status),
        "occurred_at": datetime.now(timezone.utc),
    }
    try:
        with db.engine.begin() as connection:
            connection.execute(statement, params)
    except SQLAlchemyError:
        current_app.logger.warning(
            "Não foi possível registrar o evento de auditoria %s/%s.",
            action, entity_type,
        )


def audit_action(action, entity_type, entity_id=None):
    """Registra autor, ação, entidade, data/hora e resultado de uma escrita."""

    def decorate(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            actor = resolve_active_user()
            actor_id = actor.id if actor is not None else None
            response = view(*args, **kwargs)
            status = _status_code(response)
            target = _resolve_entity_id(entity_id, kwargs, response, actor_id)
            _record(actor_id, action, entity_type, target, status)
            return response

        return wrapped

    return decorate
