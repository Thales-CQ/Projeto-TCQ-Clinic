"""Professional input validation independent of HTTP and database access."""

import re

from app.validators.patient import validate_email, validate_phone
from app.validators.user import validate_full_name


REGISTRATION_MAX_LENGTH = 40
_REGISTRATION_PATTERN = re.compile(r"[A-Z0-9./()\-\s]+")


def validate_registration_number(value):
    """Registro é opcional: a exigência depende da profissão/qualificação."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("registration_number deve ser texto.")
    normalized = " ".join(value.split()).upper()
    if not normalized:
        return None
    if len(normalized) > REGISTRATION_MAX_LENGTH:
        raise ValueError(
            f"registration_number deve ter no máximo {REGISTRATION_MAX_LENGTH} caracteres."
        )
    if not _REGISTRATION_PATTERN.fullmatch(normalized):
        raise ValueError("registration_number contém caracteres inválidos.")
    return normalized


def validate_profession_id(value):
    if type(value) is not int or value < 1:
        raise ValueError("profession_id deve ser um inteiro positivo.")
    return value


def validate_user_id(value):
    if value is None:
        return None
    if type(value) is not int or value < 1:
        raise ValueError("user_id deve ser um inteiro positivo ou nulo.")
    return value


PROFESSIONAL_VALIDATORS = {
    "registration_number": validate_registration_number,
    "full_name": validate_full_name,
    "phone": validate_phone,
    "email": validate_email,
    "user_id": validate_user_id,
    "profession_id": validate_profession_id,
}


def validate_professional(data, *, partial=False):
    """Return (normalized fields, field errors) without modifying input.

    full_name and profession_id are required unless partial=True.
    registration_number is optional (the requirement is per profession/qualification).
    Unknown fields are omitted so callers can reject them explicitly.
    Non-dictionary input raises ValueError.
    """
    if not isinstance(data, dict):
        raise ValueError("Os dados do profissional devem ser um dicionário.")

    normalized = {}
    errors = {}
    if not partial and "full_name" not in data:
        errors["full_name"] = "full_name é obrigatório."
    if not partial and "profession_id" not in data:
        errors["profession_id"] = "profession_id é obrigatório."

    for field, validator in PROFESSIONAL_VALIDATORS.items():
        if field not in data:
            continue
        try:
            normalized[field] = validator(data[field])
        except ValueError as exc:
            errors[field] = str(exc)
    return normalized, errors
