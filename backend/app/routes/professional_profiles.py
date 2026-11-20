"""Rotas de catálogos profissionais, qualificações, verificação e configurações."""

from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import asc
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import (
    Profession,
    ProfessionalQualification,
    ReferenceCatalog,
    ReferenceCatalogItem,
    RegistrationBody,
    Specialty,
    SystemSettings,
)
from app.permission_security import require_permission
from app.reference_catalog_service import (
    SnapshotError,
    apply_merge,
    load_snapshot,
    plan_merge,
    summarize_report,
)
from app.security import protect_csrf, resolve_active_user
from app.validators.professional_profile import validate_specialty


catalogs_bp = Blueprint("professional_catalogs", __name__)
catalogs_bp.before_request(protect_csrf)


@catalogs_bp.errorhandler(SQLAlchemyError)
def handle_database_error(exc):
    db.session.rollback()
    current_app.logger.exception("Falha de banco de dados em rotas de catálogo.")
    return jsonify({
        "error": "Não foi possível concluir a operação no momento.",
        "code": "database_error",
    }), 500


@catalogs_bp.before_request
def require_authentication():
    if resolve_active_user() is None:
        return jsonify({"error": "Não autenticado."}), 401
    return None


@catalogs_bp.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def _json_object():
    if not request.is_json:
        return None, (jsonify({"error": "Envie um objeto JSON válido."}), 400)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Envie um objeto JSON válido."}), 400)
    return data, None


def _apply_errors(normalized, errors):
    if errors:
        return jsonify({"error": "Dados inválidos.", "errors": errors}), 400
    return None


# --- Profissões e conselhos -------------------------------------------------

def _serialize_body(body):
    return {
        "id": body.id,
        "profession_id": body.profession_id,
        "code": body.code,
        "uf": body.uf,
        "name": body.name,
        "number_pattern": body.number_pattern,
        "mask": body.mask,
        "official_url": body.official_url,
        "active": body.active,
    }


def _serialize_profession(profession):
    return {
        "id": profession.id,
        "name": profession.name,
        "code": profession.code,
        "registration_required": profession.registration_required,
        "locked": profession.code == "MED",
        "active": profession.active,
        "registration_bodies": [
            _serialize_body(body) for body in profession.registration_bodies
        ],
    }


@catalogs_bp.get("/professions")
@require_permission("professions.view")
def list_professions():
    professions = Profession.query.order_by(Profession.name.asc(), Profession.id.asc()).all()
    return jsonify({"professions": [_serialize_profession(item) for item in professions]})


@catalogs_bp.patch("/professions/<int:profession_id>")
@require_permission("professions.update")
def update_profession(profession_id):
    profession = db.session.get(Profession, profession_id)
    if profession is None:
        return jsonify({"error": "Profissão não encontrada."}), 404

    data, error = _json_object()
    if error is not None:
        return error
    allowed = {"registration_required", "active"}
    unknown = sorted(set(data) - allowed)
    if unknown:
        return jsonify({"error": "Campos não permitidos.", "fields": unknown}), 400
    if not data:
        return jsonify({"error": "Informe ao menos um campo para atualizar."}), 400
    for field, value in data.items():
        if type(value) is not bool:
            return jsonify({
                "error": "Dados inválidos.",
                "errors": {field: f"{field} deve ser booleano."},
            }), 400

    if profession.code == "MED" and data.get("registration_required") is False:
        return jsonify({
            "error": "Medicina sempre exige registro profissional.",
            "code": "locked_profession",
        }), 400

    for field, value in data.items():
        setattr(profession, field, value)
    db.session.commit()
    return jsonify({"profession": _serialize_profession(profession)})


@catalogs_bp.get("/registration-bodies")
@require_permission("professions.view")
def list_registration_bodies():
    query = RegistrationBody.query
    raw_id = request.args.get("profession_id")
    if raw_id is not None:
        try:
            profession_id = int(raw_id)
        except ValueError:
            return jsonify({"error": "profession_id inválido."}), 400
        query = query.filter(RegistrationBody.profession_id == profession_id)
    bodies = query.order_by(RegistrationBody.code.asc(), RegistrationBody.uf.asc()).all()
    return jsonify({"registration_bodies": [_serialize_body(item) for item in bodies]})


# --- Especialidades --------------------------------------------------------

def _serialize_specialty(specialty):
    return {
        "id": specialty.id,
        "profession_id": specialty.profession_id,
        "profession": {"id": specialty.profession.id, "name": specialty.profession.name},
        "code": specialty.code,
        "name": specialty.name,
        "description": specialty.description,
        "active": specialty.active,
        "catalog_id": specialty.catalog_id,
        "source_code": specialty.source_code,
        "created_at": specialty.created_at.isoformat(),
        "updated_at": specialty.updated_at.isoformat(),
    }


@catalogs_bp.get("/specialties")
@require_permission("specialties.view")
def list_specialties():
    query = Specialty.query
    raw_id = request.args.get("profession_id")
    if raw_id is not None:
        try:
            profession_id = int(raw_id)
        except ValueError:
            return jsonify({"error": "profession_id inválido."}), 400
        query = query.filter(Specialty.profession_id == profession_id)
    raw_active = request.args.get("active")
    if raw_active in {"true", "false"}:
        query = query.filter(Specialty.active.is_(raw_active == "true"))
    specialties = query.order_by(Specialty.name.asc(), Specialty.id.asc()).all()
    return jsonify({"specialties": [_serialize_specialty(item) for item in specialties]})


@catalogs_bp.get("/specialties/assignable")
@require_permission("professionals.view")
def list_assignable_specialties():
    query = Specialty.query.filter(Specialty.active.is_(True))
    raw_id = request.args.get("profession_id")
    if raw_id is not None:
        try:
            profession_id = int(raw_id)
        except ValueError:
            return jsonify({"error": "profession_id inválido."}), 400
        query = query.filter(Specialty.profession_id == profession_id)
    specialties = query.order_by(Specialty.name.asc(), Specialty.id.asc()).all()
    return jsonify({"specialties": [_serialize_specialty(item) for item in specialties]})


def _duplicated_specialty(profession_id, code, exclude_id=None):
    query = Specialty.query.filter(
        Specialty.profession_id == profession_id,
        Specialty.code == code,
    )
    if exclude_id is not None:
        query = query.filter(Specialty.id != exclude_id)
    return query.first() is not None


@catalogs_bp.post("/specialties")
@require_permission("specialties.create")
def create_specialty():
    data, error = _json_object()
    if error is not None:
        return error
    normalized, errors = validate_specialty(data)
    error = _apply_errors(normalized, errors)
    if error is not None:
        return error
    profession = db.session.get(Profession, normalized["profession_id"])
    if profession is None:
        return jsonify({"error": "Profissão informada não encontrada."}), 400
    if _duplicated_specialty(normalized["profession_id"], normalized["code"]):
        return jsonify({"error": "Especialidade já cadastrada para esta profissão."}), 409
    specialty = Specialty(**normalized)
    db.session.add(specialty)
    db.session.commit()
    return jsonify({"specialty": _serialize_specialty(specialty)}), 201


@catalogs_bp.patch("/specialties/<int:specialty_id>")
@require_permission("specialties.update")
def update_specialty(specialty_id):
    specialty = db.session.get(Specialty, specialty_id)
    if specialty is None:
        return jsonify({"error": "Especialidade não encontrada."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    normalized, errors = validate_specialty(data, partial=True)
    error = _apply_errors(normalized, errors)
    if error is not None:
        return error
    if not normalized:
        return jsonify({"error": "Informe ao menos um campo para atualizar."}), 400
    profession_id = normalized.get("profession_id", specialty.profession_id)
    if db.session.get(Profession, profession_id) is None:
        return jsonify({"error": "Profissão informada não encontrada."}), 400
    code = normalized.get("code", specialty.code)
    if _duplicated_specialty(profession_id, code, exclude_id=specialty.id):
        return jsonify({"error": "Especialidade já cadastrada para esta profissão."}), 409
    for field, value in normalized.items():
        setattr(specialty, field, value)
    db.session.commit()
    return jsonify({"specialty": _serialize_specialty(specialty)})


@catalogs_bp.patch("/specialties/<int:specialty_id>/status")
@require_permission("specialties.change_status")
def update_specialty_status(specialty_id):
    specialty = db.session.get(Specialty, specialty_id)
    if specialty is None:
        return jsonify({"error": "Especialidade não encontrada."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    if set(data) != {"active"} or type(data.get("active")) is not bool:
        return jsonify({"error": "Envie somente o campo active, como booleano."}), 400
    specialty.active = data["active"]
    db.session.commit()
    return jsonify({"specialty": _serialize_specialty(specialty)})


# --- Verificação manual de registro ----------------------------------------

@catalogs_bp.post("/qualifications/<int:qualification_id>/verify")
@require_permission("registrations.verify")
def verify_qualification(qualification_id):
    qualification = db.session.get(ProfessionalQualification, qualification_id)
    if qualification is None:
        return jsonify({"error": "Qualificação não encontrada."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    status = data.get("verification_status")
    if status not in {"manually_verified", "divergent", "inactive", "pending"}:
        return jsonify({"error": "verification_status inválido."}), 400
    if status == "manually_verified" and not str(data.get("evidence_note") or "").strip():
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"evidence_note": "Informe a evidência da conferência manual."},
        }), 400

    qualification.verification_status = status
    qualification.evidence_note = (data.get("evidence_note") or "").strip() or None
    qualification.verified_by_user_id = resolve_active_user().id
    qualification.verified_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"verification_status": qualification.verification_status})


# --- Catálogos de referência ------------------------------------------------

def _serialize_catalog(catalog):
    return {
        "id": catalog.id,
        "type": catalog.type,
        "name": catalog.name,
        "source_url": catalog.source_url,
        "field_map": catalog.field_map,
        "merge_strategy": catalog.merge_strategy,
        "identity_key": catalog.identity_key,
        "last_refreshed_at": (
            catalog.last_refreshed_at.isoformat() if catalog.last_refreshed_at else None
        ),
        "active": catalog.active,
        "item_count": len(catalog.items),
    }


@catalogs_bp.get("/reference-catalogs")
@require_permission("reference_catalogs.view")
def list_reference_catalogs():
    catalogs = ReferenceCatalog.query.order_by(ReferenceCatalog.type.asc()).all()
    return jsonify({"reference_catalogs": [_serialize_catalog(item) for item in catalogs]})


@catalogs_bp.put("/reference-catalogs/<int:catalog_id>/configuration")
@require_permission("reference_catalogs.configure")
def configure_reference_catalog(catalog_id):
    catalog = db.session.get(ReferenceCatalog, catalog_id)
    if catalog is None:
        return jsonify({"error": "Catálogo não encontrado."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    allowed = {"source_url", "field_map", "identity_key", "merge_strategy", "active"}
    unknown = sorted(set(data) - allowed)
    if unknown:
        return jsonify({"error": "Campos não permitidos.", "fields": unknown}), 400
    if data.get("merge_strategy", catalog.merge_strategy) != "add_missing":
        return jsonify({"error": "Somente a estratégia add_missing é suportada."}), 400
    field_map = data.get("field_map", catalog.field_map)
    if field_map is not None and not isinstance(field_map, dict):
        return jsonify({"error": "field_map deve ser um objeto."}), 400
    for field in ("source_url", "identity_key"):
        if field in data and data[field] is not None and not isinstance(data[field], str):
            return jsonify({
                "error": "Dados inválidos.", "errors": {field: "deve ser texto."},
            }), 400
    if "active" in data and type(data["active"]) is not bool:
        return jsonify({"error": "active deve ser booleano."}), 400
    for field, value in data.items():
        setattr(catalog, field, value)
    db.session.commit()
    return jsonify({"reference_catalog": _serialize_catalog(catalog)})


@catalogs_bp.post("/reference-catalogs/<int:catalog_id>/refresh")
@require_permission("reference_catalogs.refresh")
def refresh_reference_catalog(catalog_id):
    catalog = db.session.get(ReferenceCatalog, catalog_id)
    if catalog is None:
        return jsonify({"error": "Catálogo não encontrado."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    dry_run = data.get("dry_run", True)
    if type(dry_run) is not bool:
        return jsonify({"error": "dry_run deve ser booleano."}), 400

    source = data.get("source", "local")
    filename = None
    if source == "local":
        try:
            payload, filename = load_snapshot(catalog)
        except SnapshotError as exc:
            return jsonify({"error": str(exc), "code": "snapshot_error"}), 400
        records = payload["records"]
        provenance = {"source": "local", "file": filename, "fetched_at": payload["fetched_at"]}
    elif source == "inline":
        records = data.get("records")
        if not isinstance(records, list):
            return jsonify({"error": "records deve ser uma lista."}), 400
        provenance = {"source": "inline"}
    else:
        return jsonify({"error": "source deve ser local ou inline."}), 400

    report = plan_merge(catalog, records)
    if dry_run:
        return jsonify({
            "dry_run": True,
            "report": summarize_report(report),
            "provenance": provenance,
        })

    result = apply_merge(catalog, report)
    db.session.commit()
    return jsonify({
        "dry_run": False,
        "result": result,
        "provenance": provenance,
    })


@catalogs_bp.get("/reference-catalogs/<int:catalog_id>/items")
@require_permission("reference_catalogs.view")
def list_reference_catalog_items(catalog_id):
    catalog = db.session.get(ReferenceCatalog, catalog_id)
    if catalog is None:
        return jsonify({"error": "Catálogo não encontrado."}), 404
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError:
        return jsonify({"error": "Paginação inválida."}), 400
    if page < 1 or per_page < 1 or per_page > 200:
        return jsonify({"error": "Paginação inválida."}), 400
    pagination = catalog.items.order_by(
        asc(ReferenceCatalogItem.source_key)
    ).paginate(page=page, per_page=per_page, error_out=False)
    return jsonify({
        "items": [
            {"source_key": item.source_key, "payload": item.payload,
             "imported_at": item.imported_at.isoformat()}
            for item in pagination.items
        ],
        "page": page, "per_page": per_page, "total": pagination.total,
    })


# --- Configurações globais --------------------------------------------------

def _serialize_settings(settings):
    return {
        "require_registration_master": settings.require_registration_master,
        "snapshot_max_age_days": settings.snapshot_max_age_days,
        "updated_at": settings.updated_at.isoformat(),
    }


def _current_settings():
    settings = SystemSettings.query.order_by(SystemSettings.id).first()
    if settings is None:
        settings = SystemSettings(id=1)
        db.session.add(settings)
        db.session.flush()
    return settings


@catalogs_bp.get("/system-settings")
@require_permission("system_settings.view")
def get_system_settings():
    return jsonify({"settings": _serialize_settings(_current_settings())})


@catalogs_bp.put("/system-settings")
@require_permission("system_settings.update")
def update_system_settings():
    data, error = _json_object()
    if error is not None:
        return error
    allowed = {"require_registration_master", "snapshot_max_age_days"}
    unknown = sorted(set(data) - allowed)
    if unknown:
        return jsonify({"error": "Campos não permitidos.", "fields": unknown}), 400
    if "require_registration_master" in data and type(data["require_registration_master"]) is not bool:
        return jsonify({"error": "require_registration_master deve ser booleano."}), 400
    if "snapshot_max_age_days" in data:
        value = data["snapshot_max_age_days"]
        if type(value) is not int or value < 1 or value > 3650:
            return jsonify({
                "error": "snapshot_max_age_days deve estar entre 1 e 3650.",
            }), 400
    settings = _current_settings()
    for field, value in data.items():
        setattr(settings, field, value)
    settings.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"settings": _serialize_settings(settings)})
