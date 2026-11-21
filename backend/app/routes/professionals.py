import re

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.audit import audit_action
from app.extensions import db
from app.models import (
    Profession,
    Professional,
    ProfessionalQualification,
    RegistrationBody,
    Specialty,
    SystemSettings,
    User,
)
from app.patient_search import normalize_patient_search, normalized_patient_column
from app.permission_security import has_permission, require_permission
from app.security import protect_csrf, resolve_active_user
from app.validators.professional import PROFESSIONAL_VALIDATORS, validate_professional
from app.validators.professional_profile import validate_qualification


professionals_bp = Blueprint("professionals", __name__)


@professionals_bp.errorhandler(SQLAlchemyError)
def handle_database_error(exc):
    db.session.rollback()
    current_app.logger.exception("Falha de banco de dados em uma rota de profissionais.")
    return jsonify({
        "error": "Não foi possível concluir a operação no momento.",
        "code": "database_error",
    }), 500


@professionals_bp.before_request
def require_authentication():
    if resolve_active_user() is None:
        return jsonify({"error": "Não autenticado."}), 401
    return None


# Registrado depois da autenticação: sessão inválida responde 401 antes do CSRF.
professionals_bp.before_request(protect_csrf)


@professionals_bp.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def _serialize_user(user):
    if user is None:
        return None
    return {"id": user.id, "username": user.username, "full_name": user.full_name}


def _serialize_qualification(qualification):
    specialty = qualification.specialty
    body = qualification.registration_body
    return {
        "id": qualification.id,
        "specialty_id": qualification.specialty_id,
        "specialty": (
            {"id": specialty.id, "name": specialty.name} if specialty is not None else None
        ),
        "registration_body_id": qualification.registration_body_id,
        "registration_body": (
            {"id": body.id, "code": body.code, "uf": body.uf}
            if body is not None else None
        ),
        "registration_number": qualification.registration_number,
        "uf": qualification.uf,
        "issue_date": qualification.issue_date.isoformat() if qualification.issue_date else None,
        "valid_until": qualification.valid_until.isoformat() if qualification.valid_until else None,
        "is_primary": qualification.is_primary,
        "verification_status": qualification.verification_status,
        "verified_at": qualification.verified_at.isoformat() if qualification.verified_at else None,
        "evidence_note": qualification.evidence_note,
    }


def _serialize_professional(professional):
    profession = professional.profession
    return {
        "id": professional.id,
        "registration_number": professional.registration_number,
        "full_name": professional.full_name,
        "phone": professional.phone,
        "email": professional.email,
        "user_id": professional.user_id,
        "user": _serialize_user(professional.user),
        "profession_id": professional.profession_id,
        "profession": (
            {"id": profession.id, "name": profession.name, "code": profession.code}
            if profession is not None else None
        ),
        "qualifications": [
            _serialize_qualification(item) for item in professional.qualifications
        ],
        "is_active": professional.is_active,
        "created_at": professional.created_at.isoformat(),
        "updated_at": professional.updated_at.isoformat(),
    }


_MAX_PAGINATION_INTEGER = (1 << 63) - 1


def _json_object():
    if not request.is_json:
        return None, (jsonify({"error": "Envie um objeto JSON válido."}), 400)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Envie um objeto JSON válido."}), 400)
    return data, None


def _reject_unknown_fields(data, allowed):
    unknown_fields = sorted(set(data) - set(allowed))
    if unknown_fields:
        return jsonify({
            "error": "Campos não permitidos.",
            "fields": unknown_fields,
        }), 400
    return None


QUALIFICATION_WRITE_FIELDS = frozenset({
    "specialty_id", "registration_body_id", "registration_number", "uf",
    "issue_date", "valid_until", "is_primary",
})


def _current_settings():
    return SystemSettings.query.order_by(SystemSettings.id).first() or SystemSettings(
        require_registration_master=False, snapshot_max_age_days=90,
    )


def _registration_required(profession, settings=None):
    settings = settings if settings is not None else _current_settings()
    return bool(profession.registration_required or settings.require_registration_master)


VERIFICATION_RESET_FIELDS = frozenset({
    "registration_body_id", "registration_number", "uf", "issue_date", "valid_until",
})


def _reset_verification(qualification, status):
    """Remove a conferência manual quando o registro conferido deixa de existir."""
    qualification.verification_status = status
    qualification.verified_by_user_id = None
    qualification.verified_at = None
    qualification.evidence_note = None


def _initial_verification_status(body, number, required):
    """Classifica o formato sem nunca afirmar validade conferida externamente."""
    if not number:
        return "not_informed" if required else "not_required"
    if body is not None and body.number_pattern:
        try:
            if re.fullmatch(body.number_pattern, number):
                return "format_ok"
        except re.error:
            current_app.logger.warning("Padrão de registro inválido: %s", body.number_pattern)
    return "pending"


def _resolve_profession(profession_id, *, allow_inactive=False):
    profession = db.session.get(Profession, profession_id)
    if profession is None:
        return None, (jsonify({"error": "Profissão informada não encontrada."}), 400)
    if not profession.active and not allow_inactive:
        return None, (jsonify({"error": "Não é permitido vincular profissão inativa."}), 400)
    return profession, None


def _resolve_qualifications(
    raw, profession, *, exclude_professional_id=None, existing_specialty_ids=None,
    settings=None,
):
    """Valida o bloco de qualificações e resolve especialidade/conselho."""
    if raw is None:
        return [], None
    if not isinstance(raw, list):
        return None, (jsonify({
            "error": "Dados inválidos.",
            "errors": {"qualifications": "qualifications deve ser uma lista."},
        }), 400)

    settings = settings if settings is not None else _current_settings()
    required = _registration_required(profession, settings)
    existing_specialty_ids = existing_specialty_ids or set()
    resolved = []
    seen_specialties = set()
    seen_registrations = set()
    primary_count = 0

    for index, item in enumerate(raw):
        if not isinstance(item, dict):
            return None, (jsonify({
                "error": "Dados inválidos.",
                "errors": {f"qualifications.{index}": "Informe um objeto."},
            }), 400)
        unknown = sorted(set(item) - QUALIFICATION_WRITE_FIELDS)
        if unknown:
            return None, (jsonify({
                "error": "Campos não permitidos.",
                "fields": [f"qualifications.{index}.{field}" for field in unknown],
            }), 400)

        normalized, errors = validate_qualification(item)
        prefixed = {f"qualifications.{index}.{field}": message
                    for field, message in errors.items()}
        if prefixed:
            return None, (jsonify({"error": "Dados inválidos.", "errors": prefixed}), 400)

        specialty_id = normalized["specialty_id"]
        if specialty_id in seen_specialties:
            return None, (jsonify({
                "error": "Dados inválidos.",
                "errors": {
                    f"qualifications.{index}.specialty_id":
                        "Especialidade duplicada no mesmo profissional."
                },
            }), 400)
        seen_specialties.add(specialty_id)

        specialty = db.session.get(Specialty, specialty_id)
        if specialty is None:
            return None, (jsonify({
                "error": "Dados inválidos.",
                "errors": {
                    f"qualifications.{index}.specialty_id":
                        f"Especialidade {specialty_id} não encontrada."
                },
            }), 400)
        if specialty.profession_id != profession.id:
            return None, (jsonify({
                "error": "Dados inválidos.",
                "errors": {
                    f"qualifications.{index}.specialty_id":
                        "A especialidade não pertence à profissão informada."
                },
            }), 400)
        if not specialty.active and specialty_id not in existing_specialty_ids:
            return None, (jsonify({
                "error": "Dados inválidos.",
                "errors": {
                    f"qualifications.{index}.specialty_id":
                        "Não é permitido vincular especialidade inativa."
                },
            }), 400)

        body = None
        body_id = normalized.get("registration_body_id")
        if body_id is not None:
            body = db.session.get(RegistrationBody, body_id)
            if body is None or body.profession_id != profession.id:
                return None, (jsonify({
                    "error": "Dados inválidos.",
                    "errors": {
                        f"qualifications.{index}.registration_body_id":
                            "Conselho informado não pertence à profissão."
                    },
                }), 400)

        number = normalized.get("registration_number")
        uf = normalized.get("uf")
        if number:
            identity = (body_id, number, uf)
            if identity in seen_registrations:
                return None, (jsonify({
                    "error": "Registro duplicado no mesmo profissional.",
                    "code": "duplicate_registration",
                }), 409)
            seen_registrations.add(identity)
            duplicate_query = ProfessionalQualification.query.where(
                ProfessionalQualification.registration_number == number,
            )
            if body_id is None:
                duplicate_query = duplicate_query.where(
                    ProfessionalQualification.registration_body_id.is_(None)
                )
            else:
                duplicate_query = duplicate_query.where(
                    ProfessionalQualification.registration_body_id == body_id
                )
            if uf:
                duplicate_query = duplicate_query.where(ProfessionalQualification.uf == uf)
            if exclude_professional_id is not None:
                duplicate_query = duplicate_query.where(
                    ProfessionalQualification.professional_id != exclude_professional_id
                )
            if duplicate_query.first() is not None:
                return None, (jsonify({
                    "error": "Registro já cadastrado para este conselho.",
                    "code": "duplicate_registration",
                }), 409)

        if normalized.get("is_primary"):
            primary_count += 1
            if primary_count > 1:
                return None, (jsonify({
                    "error": "Dados inválidos.",
                    "errors": {
                        f"qualifications.{index}.is_primary":
                            "Informe apenas uma qualificação principal."
                    },
                }), 400)

        resolved.append({
            "normalized": normalized,
            "specialty": specialty,
            "body": body,
            "verification_status": _initial_verification_status(body, number, required),
        })
    return resolved, None


def _resolved_existing(professional, profession, settings):
    """Qualificações já vinculadas, usadas quando o payload não as reenvia."""
    resolved = []
    for qualification in professional.qualifications:
        specialty = qualification.specialty
        if specialty is None or specialty.profession_id != profession.id:
            return None, (jsonify({
                "error": "As qualificações atuais não pertencem à profissão informada. "
                         "Atualize as qualificações para trocar de profissão.",
                "code": "qualification_profession_mismatch",
            }), 400)
        normalized = {
            "registration_number": qualification.registration_number,
            "uf": qualification.uf,
            "issue_date": qualification.issue_date,
            "valid_until": qualification.valid_until,
            "is_primary": qualification.is_primary,
        }
        resolved.append({
            "normalized": normalized,
            "specialty": specialty,
            "body": qualification.registration_body,
            "verification_status": qualification.verification_status,
        })
    return resolved, None


def _check_registration_requirement(profession, qualifications, settings=None):
    required = _registration_required(profession, settings)
    has_registration = any(
        item["normalized"].get("registration_number") for item in qualifications
    )
    if required and not has_registration:
        return jsonify({
            "error": "Registro profissional é obrigatório para esta profissão.",
            "code": "registration_required",
            "errors": {
                "qualifications": "Informe o número de registro em pelo menos uma qualificação."
            },
            "fields": ["qualifications"],
        }), 400
    return None


def _apply_qualifications(professional, resolved, existing=None):
    """Atualiza as qualificações no lugar, preservando ID e verificação."""
    previous = {
        item.specialty_id: item for item in (existing or professional.qualifications)
    }
    desired = set()
    for entry in resolved:
        specialty = entry["specialty"]
        desired.add(specialty.id)
        old = previous.get(specialty.id)
        old_values = None
        if old is not None:
            old_values = {
                "registration_body_id": old.registration_body_id,
                **{
                    field: getattr(old, field)
                    for field in VERIFICATION_RESET_FIELDS
                    if field != "registration_body_id"
                },
            }
        qualification = old or ProfessionalQualification(
            specialty=specialty, professional=professional,
        )
        qualification.registration_body = entry["body"]
        for field, value in entry["normalized"].items():
            setattr(qualification, field, value)
        if old is None:
            qualification.verification_status = entry["verification_status"]
        else:
            new_values = {
                "registration_body_id": (
                    entry["body"].id if entry["body"] is not None else None
                ),
                **{
                    field: value for field, value in entry["normalized"].items()
                    if field in VERIFICATION_RESET_FIELDS
                },
            }
            registration_changed = any(
                old_values[field] != value for field, value in new_values.items()
            )
            if registration_changed:
                _reset_verification(qualification, entry["verification_status"])
        db.session.add(qualification)

    for specialty_id, qualification in previous.items():
        if specialty_id not in desired:
            db.session.delete(qualification)


def _resolve_user_link(user_id, *, exclude_id=None):
    if user_id is None:
        return None, None
    user = db.session.get(User, user_id)
    if user is None:
        return None, (jsonify({"error": "Usuário informado não encontrado."}), 400)
    if not user.is_active and exclude_id is None:
        return None, (jsonify({
            "error": "Não é permitido vincular um usuário inativo.",
        }), 400)
    linked = Professional.query.filter(
        Professional.user_id == user_id,
        Professional.id != exclude_id,
    ).first()
    if linked is not None:
        return None, (jsonify({
            "error": "Usuário já vinculado a outro profissional.",
        }), 409)
    return user, None


@professionals_bp.get("/assignable-users")
@require_permission("professionals.view")
def list_assignable_users():
    linked = select(Professional.user_id).where(Professional.user_id.is_not(None))
    users = db.session.execute(
        select(User)
        .where(User.is_active.is_(True), User.id.not_in(linked))
        .order_by(User.username.asc(), User.id.asc())
    ).scalars()
    return jsonify({
        "users": [
            {"id": user.id, "username": user.username, "full_name": user.full_name}
            for user in users
        ],
    })


@professionals_bp.get("/<int:professional_id>")
@require_permission("professionals.view")
def get_professional(professional_id):
    professional = db.session.get(Professional, professional_id)
    if professional is None:
        return jsonify({"error": "Profissional não encontrado."}), 404
    return jsonify({"professional": _serialize_professional(professional)})


@professionals_bp.patch("/<int:professional_id>/status")
@audit_action("professionals.change_status", "professional")
@require_permission("professionals.change_status")
def update_professional_status(professional_id):
    professional = db.session.get(Professional, professional_id)
    if professional is None:
        return jsonify({"error": "Profissional não encontrado."}), 404

    data, error = _json_object()
    if error is not None:
        return error
    if set(data) != {"is_active"}:
        return jsonify({
            "error": "Envie somente o campo is_active.",
            "fields": sorted(set(data) - {"is_active"}),
        }), 400
    if not isinstance(data["is_active"], bool):
        return jsonify({"error": "is_active deve ser booleano."}), 400

    professional.is_active = data["is_active"]
    db.session.commit()
    return jsonify({"professional": _serialize_professional(professional)})


@professionals_bp.patch("/<int:professional_id>")
@audit_action("professionals.update", "professional")
@require_permission("professionals.update")
def update_professional(professional_id):
    professional = db.session.get(Professional, professional_id)
    if professional is None:
        return jsonify({"error": "Profissional não encontrado."}), 404

    data, error = _json_object()
    if error is not None:
        return error
    if "is_active" in data and not has_permission(
        resolve_active_user(), "professionals.change_status"
    ):
        return jsonify({"error": "Permissão insuficiente."}), 403

    allowed = set(PROFESSIONAL_VALIDATORS) | {"is_active", "qualifications"}
    error = _reject_unknown_fields(data, allowed)
    if error is not None:
        return error
    if "is_active" in data and not isinstance(data["is_active"], bool):
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"is_active": "is_active deve ser booleano."},
        }), 400

    editable_data = {
        field: value for field, value in data.items()
        if field not in {"is_active", "qualifications"}
    }
    normalized, errors = validate_professional(editable_data, partial=True)
    if errors:
        return jsonify({"error": "Dados inválidos.", "errors": errors}), 400
    if not normalized and "is_active" not in data and "qualifications" not in data:
        return jsonify({"error": "Informe ao menos um campo para atualizar."}), 400

    settings = _current_settings()
    profession = professional.profession
    profession_changed = "profession_id" in normalized and (
        normalized["profession_id"] != professional.profession_id
    )
    if "profession_id" in normalized:
        profession, error = _resolve_profession(
            normalized["profession_id"],
            allow_inactive=not profession_changed,
        )
        if error is not None:
            return error
    if profession is None:
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"profession_id": "Selecione a profissão deste profissional."},
        }), 400

    previous_qualifications = list(professional.qualifications)
    if "qualifications" in data:
        resolved, error = _resolve_qualifications(
            data["qualifications"], profession,
            exclude_professional_id=professional.id,
            existing_specialty_ids={item.specialty_id for item in previous_qualifications},
            settings=settings,
        )
    else:
        resolved, error = _resolved_existing(professional, profession, settings)
    if error is not None:
        return error

    if profession_changed or "qualifications" in data:
        error = _check_registration_requirement(profession, resolved, settings)
        if error is not None:
            return error

    user, error = _resolve_user_link(normalized.get("user_id"), exclude_id=professional.id)
    if error is not None:
        return error

    previous_user_id = professional.user_id
    for field, value in normalized.items():
        setattr(professional, field, value)
    if "is_active" in data:
        professional.is_active = data["is_active"]
    if "qualifications" in data:
        _apply_qualifications(professional, resolved, existing=previous_qualifications)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if normalized.get("user_id") is not None and normalized.get("user_id") != previous_user_id:
            _, error = _resolve_user_link(normalized["user_id"], exclude_id=professional.id)
            if error is not None:
                return error
        raise

    return jsonify({"professional": _serialize_professional(professional)})


@professionals_bp.get("")
@require_permission("professionals.view")
def list_professionals():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "20"))
    except ValueError:
        return jsonify({"error": "Paginação inválida."}), 400
    if page < 1 or per_page < 1 or per_page > 100:
        return jsonify({"error": "Paginação inválida."}), 400
    if page > _MAX_PAGINATION_INTEGER or (page - 1) * per_page > _MAX_PAGINATION_INTEGER:
        return jsonify({"error": "Paginação inválida."}), 400

    raw_search = request.args.get("search", "").strip()
    search = normalize_patient_search(raw_search)
    query = Professional.query.options(
        selectinload(Professional.user),
        selectinload(Professional.profession),
        selectinload(Professional.qualifications),
    )
    if raw_search and not search:
        query = query.filter(False)
    elif search:
        search_pattern = f"%{search}%"
        query = query.filter(or_(
            normalized_patient_column(Professional.full_name).like(search_pattern),
            normalized_patient_column(Professional.registration_number).like(search_pattern),
            normalized_patient_column(Professional.phone).like(search_pattern),
            Professional.qualifications.any(
                normalized_patient_column(ProfessionalQualification.registration_number)
                .like(search_pattern)
            ),
        ))

    pagination = query.order_by(
        normalized_patient_column(Professional.full_name).asc(),
        Professional.id.asc(),
    ).paginate(page=page, per_page=per_page, error_out=False)
    return jsonify({
        "professionals": [
            _serialize_professional(professional) for professional in pagination.items
        ],
        "page": page,
        "per_page": per_page,
        "total": pagination.total,
    })


@professionals_bp.post("")
@audit_action("professionals.create", "professional")
@require_permission("professionals.create")
def create_professional():
    data, error = _json_object()
    if error is not None:
        return error

    allowed = set(PROFESSIONAL_VALIDATORS) | {"qualifications"}
    error = _reject_unknown_fields(data, allowed)
    if error is not None:
        return error

    normalized, errors = validate_professional(data)
    if errors:
        return jsonify({"error": "Dados inválidos.", "errors": errors}), 400

    settings = _current_settings()
    profession, error = _resolve_profession(normalized["profession_id"])
    if error is not None:
        return error

    resolved, error = _resolve_qualifications(
        data.get("qualifications"), profession, settings=settings
    )
    if error is not None:
        return error

    error = _check_registration_requirement(profession, resolved, settings)
    if error is not None:
        return error

    user, error = _resolve_user_link(normalized.get("user_id"))
    if error is not None:
        return error

    qualifications_data = data.get("qualifications")
    professional = Professional(**normalized)
    if user is not None:
        professional.user = user
    db.session.add(professional)
    if qualifications_data is not None:
        _apply_qualifications(professional, resolved, existing=[])
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if normalized.get("user_id") is not None:
            _, error = _resolve_user_link(normalized["user_id"])
            if error is not None:
                return error
        raise

    return jsonify({"professional": _serialize_professional(professional)}), 201
