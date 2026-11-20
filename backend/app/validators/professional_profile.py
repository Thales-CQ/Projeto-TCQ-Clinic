"""Validação pura (sem HTTP/banco) de profissões, conselhos, especialidades,
qualificações e catálogos de referência."""

import re
from datetime import date, datetime

from .professional import REGISTRATION_MAX_LENGTH, _REGISTRATION_PATTERN


VERIFICATION_STATUSES = frozenset({
    "not_required", "not_informed", "pending", "format_ok",
    "manually_verified", "divergent", "inactive",
})
UF_PATTERN = re.compile(r"[A-Z]{2}")
CODE_PATTERN = re.compile(r"[A-Z0-9_.\-]+")


def _text(value, field, max_length, *, required=False, upper=False):
    if value is None:
        if required:
            raise ValueError(f"{field} é obrigatório.")
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} deve ser texto.")
    value = " ".join(value.split())
    if not value:
        if required:
            raise ValueError(f"{field} é obrigatório.")
        return None
    if len(value) > max_length:
        raise ValueError(f"{field} deve ter no máximo {max_length} caracteres.")
    return value.upper() if upper else value


def _positive_int(value, field, *, required=False):
    if value is None:
        if required:
            raise ValueError(f"{field} é obrigatório.")
        return None
    if type(value) is not int or value < 1:
        raise ValueError(f"{field} deve ser um inteiro positivo.")
    return value


def _bool(value, field, *, default=False):
    if value is None:
        return default
    if type(value) is not bool:
        raise ValueError(f"{field} deve ser verdadeiro ou falso.")
    return value


def _date(value, field):
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise ValueError(f"{field} deve estar no formato YYYY-MM-DD.")
        try:
            value = date.fromisoformat(value)
        except ValueError:
            raise ValueError(f"{field} deve ser uma data válida.") from None
    if not isinstance(value, date) or isinstance(value, datetime):
        raise ValueError(f"{field} deve ser uma data válida.")
    return value


def _code(value, field, max_length, *, required=True):
    value = _text(value, field, max_length, required=required, upper=True)
    if value is not None and not CODE_PATTERN.fullmatch(value):
        raise ValueError(f"{field} contém caracteres inválidos.")
    return value


def _uf(value, field="uf"):
    value = _text(value, field, 2, upper=True)
    if value is not None and not UF_PATTERN.fullmatch(value):
        raise ValueError(f"{field} deve ter 2 letras.")
    return value


def _registration(value, field="registration_number", *, required=False):
    value = _text(value, field, REGISTRATION_MAX_LENGTH, required=required, upper=True)
    if value is not None and not _REGISTRATION_PATTERN.fullmatch(value):
        raise ValueError(f"{field} contém caracteres inválidos.")
    return value


def _validate(data, partial, field_map):
    if not isinstance(data, dict):
        raise ValueError("Payload deve ser um objeto.")
    normalized = {}
    errors = {}
    for field, (validator, required) in field_map.items():
        if field not in data:
            if required and not partial:
                errors[field] = f"{field} é obrigatório."
            continue
        try:
            normalized[field] = validator(data[field])
        except ValueError as exc:
            errors[field] = str(exc)
    return normalized, errors


def validate_profession(data, partial=False):
    return _validate(data, partial, {
        "name": (lambda v: _text(v, "name", 120, required=True), True),
        "code": (lambda v: _code(v, "code", 20), True),
        "registration_required": (lambda v: _bool(v, "registration_required"), False),
        "active": (lambda v: _bool(v, "active", default=True), False),
    })


def validate_registration_body(data, partial=False):
    return _validate(data, partial, {
        "profession_id": (lambda v: _positive_int(v, "profession_id", required=True), True),
        "code": (lambda v: _code(v, "code", 20), True),
        "uf": (_uf, False),
        "name": (lambda v: _text(v, "name", 120, required=True), True),
        "number_pattern": (lambda v: _text(v, "number_pattern", 255), False),
        "mask": (lambda v: _text(v, "mask", 40), False),
        "official_url": (lambda v: _text(v, "official_url", 500), False),
        "active": (lambda v: _bool(v, "active", default=True), False),
    })


def validate_specialty(data, partial=False):
    return _validate(data, partial, {
        "profession_id": (lambda v: _positive_int(v, "profession_id", required=True), True),
        "code": (lambda v: _code(v, "code", 40), True),
        "name": (lambda v: _text(v, "name", 120, required=True), True),
        "description": (lambda v: _text(v, "description", 255), False),
        "catalog_id": (lambda v: _positive_int(v, "catalog_id"), False),
        "source_code": (lambda v: _text(v, "source_code", 80), False),
        "active": (lambda v: _bool(v, "active", default=True), False),
    })


def validate_qualification(data, partial=False):
    def verification(value):
        if value not in VERIFICATION_STATUSES:
            raise ValueError("verification_status inválido.")
        return value

    return _validate(data, partial, {
        "professional_id": (lambda v: _positive_int(v, "professional_id", required=True), True),
        "specialty_id": (lambda v: _positive_int(v, "specialty_id", required=True), True),
        "registration_body_id": (lambda v: _positive_int(v, "registration_body_id"), False),
        "registration_number": (_registration, False),
        "uf": (_uf, False),
        "issue_date": (lambda v: _date(v, "issue_date"), False),
        "valid_until": (lambda v: _date(v, "valid_until"), False),
        "is_primary": (lambda v: _bool(v, "is_primary"), False),
        "verification_status": (verification, False),
        "evidence_note": (lambda v: _text(v, "evidence_note", 500), False),
        "catalog_key": (lambda v: _text(v, "catalog_key", 120), False),
    })


def validate_catalog(data, partial=False):
    return _validate(data, partial, {
        "type": (lambda v: _code(v, "type", 40), True),
        "name": (lambda v: _text(v, "name", 120, required=True), True),
        "source_url": (lambda v: _text(v, "source_url", 500), False),
        "identity_key": (lambda v: _text(v, "identity_key", 120, required=True), True),
        "merge_strategy": (lambda v: _text(v, "merge_strategy", 30) or "add_missing", False),
        "active": (lambda v: _bool(v, "active", default=True), False),
    })
