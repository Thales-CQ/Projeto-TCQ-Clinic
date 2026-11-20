import pytest

from app.validators.professional import validate_professional


def test_required_fields_and_normalization():
    normalized, errors = validate_professional({
        "registration_number": "  crm/sp  12345  ",
        "full_name": "Ana Silva",
        "phone": "(11) 98888-7777",
        "email": "Ana@Example.COM",
        "user_id": None,
        "profession_id": 1,
    })
    assert errors == {}
    assert normalized == {
        "registration_number": "CRM/SP 12345",
        "full_name": "ANA SILVA",
        "phone": "11988887777",
        "email": "ana@example.com",
        "user_id": None,
        "profession_id": 1,
    }


def test_registration_number_is_optional():
    normalized, errors = validate_professional({
        "full_name": "Ana Silva",
        "profession_id": 1,
        "registration_number": None,
    })
    assert errors == {}
    assert normalized["registration_number"] is None


def test_missing_and_invalid_fields_are_reported_per_field():
    normalized, errors = validate_professional({
        "registration_number": "registro#$",
        "full_name": "Ana",
        "phone": "123",
        "email": "invalido",
        "user_id": "1",
        "profession_id": 0,
    })
    assert normalized == {}
    assert set(errors) == {
        "registration_number", "full_name", "phone", "email", "user_id", "profession_id",
    }


def test_profession_id_is_required_on_create():
    _, errors = validate_professional({"full_name": "Ana Silva"})
    assert "profession_id" in errors


def test_partial_validation_keeps_omitted_required_fields_absent():
    normalized, errors = validate_professional({"full_name": "Ana Maria Silva"}, partial=True)
    assert errors == {}
    assert normalized == {"full_name": "ANA MARIA SILVA"}


def test_unknown_fields_are_not_returned():
    normalized, errors = validate_professional({
        "registration_number": "CRM/SP 1",
        "full_name": "Ana Silva",
        "profession_id": 1,
        "unexpected": "ignored",
    })
    assert errors == {}
    assert "unexpected" not in normalized


@pytest.mark.parametrize("value", ["registro#$", "x" * 41, 123])
def test_invalid_registration_number(value):
    _, errors = validate_professional({"registration_number": value}, partial=True)
    assert "registration_number" in errors
