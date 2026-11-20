import pytest

from app.validators.professional import validate_professional


def test_required_fields_and_normalization():
    normalized, errors = validate_professional({
        "registration_number": "  crm/sp  12345  ",
        "full_name": "Ana Silva",
        "phone": "(11) 98888-7777",
        "email": "Ana@Example.COM",
        "user_id": None,
    })
    assert errors == {}
    assert normalized == {
        "registration_number": "CRM/SP 12345",
        "full_name": "ANA SILVA",
        "phone": "11988887777",
        "email": "ana@example.com",
        "user_id": None,
    }


def test_missing_and_invalid_fields_are_reported_per_field():
    normalized, errors = validate_professional({
        "registration_number": None,
        "full_name": "Ana",
        "phone": "123",
        "email": "invalido",
        "user_id": "1",
    })
    assert normalized == {}
    assert set(errors) == {
        "registration_number", "full_name", "phone", "email", "user_id",
    }


def test_partial_validation_keeps_omitted_required_fields_absent():
    normalized, errors = validate_professional({"full_name": "Ana Maria Silva"}, partial=True)
    assert errors == {}
    assert normalized == {"full_name": "ANA MARIA SILVA"}


def test_unknown_fields_are_not_returned():
    normalized, errors = validate_professional({
        "registration_number": "CRM/SP 1",
        "full_name": "Ana Silva",
        "unexpected": "ignored",
    })
    assert errors == {}
    assert "unexpected" not in normalized


@pytest.mark.parametrize("value", ["registro#$", "x" * 41, 123])
def test_invalid_registration_number(value):
    _, errors = validate_professional({"registration_number": value}, partial=True)
    assert "registration_number" in errors
