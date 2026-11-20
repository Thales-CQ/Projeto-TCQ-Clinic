from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models import Professional, User
from app.patient_search import normalize_patient_search, normalized_patient_column
from app.permission_security import has_permission, require_permission
from app.security import protect_csrf, resolve_active_user
from app.validators.professional import PROFESSIONAL_VALIDATORS, validate_professional


professionals_bp = Blueprint("professionals", __name__)
professionals_bp.before_request(protect_csrf)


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


@professionals_bp.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def _serialize_user(user):
    if user is None:
        return None
    return {"id": user.id, "username": user.username, "full_name": user.full_name}


def _serialize_professional(professional):
    return {
        "id": professional.id,
        "registration_number": professional.registration_number,
        "full_name": professional.full_name,
        "phone": professional.phone,
        "email": professional.email,
        "user_id": professional.user_id,
        "user": _serialize_user(professional.user),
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


def _duplicate_registration(registration_number, exclude_id=None):
    if registration_number is None:
        return False
    query = Professional.query.filter(
        Professional.registration_number == registration_number
    )
    if exclude_id is not None:
        query = query.filter(Professional.id != exclude_id)
    return query.first() is not None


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

    error = _reject_unknown_fields(data, set(PROFESSIONAL_VALIDATORS) | {"is_active"})
    if error is not None:
        return error
    if "is_active" in data and not isinstance(data["is_active"], bool):
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"is_active": "is_active deve ser booleano."},
        }), 400

    editable_data = {field: value for field, value in data.items() if field != "is_active"}
    normalized, errors = validate_professional(editable_data, partial=True)
    if errors:
        return jsonify({"error": "Dados inválidos.", "errors": errors}), 400
    if not normalized and "is_active" not in data:
        return jsonify({"error": "Informe ao menos um campo para atualizar."}), 400

    registration = normalized.get("registration_number")
    if _duplicate_registration(registration, exclude_id=professional.id):
        return jsonify({"error": "Registro profissional já cadastrado."}), 409

    _, error = _resolve_user_link(normalized.get("user_id"), exclude_id=professional.id)
    if error is not None:
        return error

    previous_user_id = professional.user_id
    for field, value in normalized.items():
        setattr(professional, field, value)
    if "is_active" in data:
        professional.is_active = data["is_active"]

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if _duplicate_registration(registration, exclude_id=professional.id):
            return jsonify({"error": "Registro profissional já cadastrado."}), 409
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
    query = Professional.query.options(selectinload(Professional.user))
    if raw_search and not search:
        query = query.filter(False)
    elif search:
        search_pattern = f"%{search}%"
        query = query.filter(or_(
            normalized_patient_column(Professional.full_name).like(search_pattern),
            normalized_patient_column(Professional.registration_number).like(search_pattern),
            normalized_patient_column(Professional.phone).like(search_pattern),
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
@require_permission("professionals.create")
def create_professional():
    data, error = _json_object()
    if error is not None:
        return error

    error = _reject_unknown_fields(data, PROFESSIONAL_VALIDATORS)
    if error is not None:
        return error

    normalized, errors = validate_professional(data)
    if errors:
        return jsonify({"error": "Dados inválidos.", "errors": errors}), 400

    registration = normalized["registration_number"]
    if _duplicate_registration(registration):
        return jsonify({"error": "Registro profissional já cadastrado."}), 409
    user, error = _resolve_user_link(normalized.get("user_id"))
    if error is not None:
        return error

    professional = Professional(**normalized)
    if user is not None:
        professional.user = user
    db.session.add(professional)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if _duplicate_registration(registration):
            return jsonify({"error": "Registro profissional já cadastrado."}), 409
        if normalized.get("user_id") is not None:
            _, error = _resolve_user_link(normalized["user_id"])
            if error is not None:
                return error
        raise

    return jsonify({"professional": _serialize_professional(professional)}), 201
