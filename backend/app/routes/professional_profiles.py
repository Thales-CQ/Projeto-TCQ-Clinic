"""Rotas de catálogos profissionais, qualificações, verificação e configurações."""

from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import asc
from sqlalchemy.exc import SQLAlchemyError

from app.audit import audit_action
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
from app.reference_catalog_remote import RemoteCatalogError, fetch_remote_json
from app.reference_catalog_service import (
    SnapshotError,
    apply_for_catalog,
    build_snapshot,
    commit_snapshot,
    discard_snapshot,
    extract_records,
    load_snapshot,
    plan_for_catalog,
    prepare_records,
    stage_snapshot,
    summarize_report,
)
from app.security import protect_csrf, resolve_active_user
from app.validators.professional_profile import (
    validate_catalog,
    validate_specialty,
    validate_verification,
)


catalogs_bp = Blueprint("professional_catalogs", __name__)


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


# Registrado depois da autenticação: sessão inválida responde 401 antes do CSRF.
catalogs_bp.before_request(protect_csrf)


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
@audit_action("professions.update", "profession")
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
@audit_action("specialties.create", "specialty")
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
@audit_action("specialties.update", "specialty")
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
    linked = ProfessionalQualification.query.filter_by(specialty_id=specialty.id).first()
    if profession_id != specialty.profession_id and linked is not None:
        return jsonify({
            "error": "Não é possível trocar a profissão de uma especialidade já vinculada "
                     "a profissionais. Cadastre uma especialidade na nova profissão.",
            "code": "specialty_in_use",
        }), 409
    code = normalized.get("code", specialty.code)
    if _duplicated_specialty(profession_id, code, exclude_id=specialty.id):
        return jsonify({"error": "Especialidade já cadastrada para esta profissão."}), 409
    for field, value in normalized.items():
        setattr(specialty, field, value)
    db.session.commit()
    return jsonify({"specialty": _serialize_specialty(specialty)})


@catalogs_bp.patch("/specialties/<int:specialty_id>/status")
@audit_action("specialties.change_status", "specialty")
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
@audit_action("registrations.verify", "qualification")
@require_permission("registrations.verify")
def verify_qualification(qualification_id):
    qualification = db.session.get(ProfessionalQualification, qualification_id)
    if qualification is None:
        return jsonify({"error": "Qualificação não encontrada."}), 404
    data, error = _json_object()
    if error is not None:
        return error
    normalized, errors = validate_verification(data)
    error = _apply_errors(normalized, errors)
    if error is not None:
        return error
    status = normalized["verification_status"]
    evidence = normalized.get("evidence_note")
    if status == "manually_verified" and not evidence:
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"evidence_note": "Informe a evidência da conferência manual."},
        }), 400
    if status == "manually_verified" and not qualification.registration_number:
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"registration_number": "Informe o número do registro antes de conferir."},
        }), 400

    qualification.verification_status = status
    # Evidência não informada preserva o histórico da conferência anterior.
    if evidence is not None or status in {"manually_verified", "divergent"}:
        qualification.evidence_note = evidence
    qualification.verified_by_user_id = resolve_active_user().id
    qualification.verified_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({
        "verification_status": qualification.verification_status,
        "verified_at": qualification.verified_at.isoformat(),
        "evidence_note": qualification.evidence_note,
    })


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
@audit_action("reference_catalogs.configure", "reference_catalog")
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
    if "active" in data and type(data["active"]) is not bool:
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"active": "active deve ser verdadeiro ou falso."},
        }), 400

    candidate = {
        "identity_key": data.get("identity_key", catalog.identity_key),
        "source_url": data.get("source_url", catalog.source_url),
        "active": data.get("active", catalog.active),
    }
    normalized, errors = validate_catalog(candidate, partial=True)
    error = _apply_errors(normalized, errors)
    if error is not None:
        return error
    if not normalized.get("identity_key", "").strip():
        return jsonify({
            "error": "Dados inválidos.",
            "errors": {"identity_key": "Informe a chave de identificação."},
        }), 400

    field_map = data.get("field_map", catalog.field_map)
    if field_map is not None:
        if not isinstance(field_map, dict) or any(
            not isinstance(key, str) or not isinstance(value, str)
            for key, value in field_map.items()
        ):
            return jsonify({
                "error": "Dados inválidos.",
                "errors": {"field_map": "Use um objeto com chaves e valores em texto."},
            }), 400
    if "field_map" in data:
        normalized["field_map"] = field_map

    for field, value in normalized.items():
        setattr(catalog, field, value)
    db.session.commit()
    return jsonify({"reference_catalog": _serialize_catalog(catalog)})


@catalogs_bp.post("/reference-catalogs/<int:catalog_id>/refresh")
@audit_action("reference_catalogs.refresh", "reference_catalog")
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
    staged = None
    if source == "local":
        try:
            payload, filename = load_snapshot(
                catalog, max_age_days=_current_settings().snapshot_max_age_days
            )
        except SnapshotError as exc:
            return jsonify({"error": str(exc), "code": "snapshot_error"}), 400
        records = payload["records"]
        provenance = {"source": "local", "file": filename, "fetched_at": payload["fetched_at"]}
    elif source == "inline":
        records = data.get("records")
        if not isinstance(records, list):
            return jsonify({"error": "records deve ser uma lista."}), 400
        provenance = {"source": "inline"}
    elif source == "remote":
        try:
            raw_payload, url = fetch_remote_json(catalog.source_url)
            records = extract_records(catalog, raw_payload)
        except RemoteCatalogError as exc:
            return jsonify({"error": exc.message, "code": exc.code}), exc.status
        except SnapshotError as exc:
            return jsonify({
                "error": str(exc), "code": "remote_invalid_response"
            }), 502
        provenance = {"source": "remote", "url": url}
    else:
        return jsonify({"error": "source deve ser local, inline ou remote."}), 400

    try:
        records, normalization_invalid = prepare_records(catalog, records)
    except SnapshotError as exc:
        return jsonify({"error": str(exc), "code": "invalid_records"}), 400
    report = plan_for_catalog(catalog, records, invalid=normalization_invalid)
    if dry_run:
        return jsonify({
            "dry_run": True,
            "report": summarize_report(report),
            "provenance": provenance,
        })

    if source == "remote":
        source_label = provenance["url"]
        try:
            staged = stage_snapshot(catalog, build_snapshot(records, source_label))
        except (OSError, ValueError):
            current_app.logger.exception(
                "Falha ao preparar snapshot do catálogo %s", catalog.id
            )
            return jsonify({
                "error": "Não foi possível preparar o snapshot local.",
                "code": "snapshot_write_error",
            }), 500

    try:
        result = apply_for_catalog(catalog, report)
        db.session.commit()
    except Exception:
        discard_snapshot(staged)
        raise

    if staged is not None:
        try:
            filename = commit_snapshot(staged, catalog)
        except OSError:
            current_app.logger.critical(
                "Falha ao gravar snapshot do catálogo %s após importação", catalog.id
            )
            return jsonify({
                "error": "Dados importados, mas o snapshot local não pôde ser gravado.",
                "code": "snapshot_write_error",
            }), 500
        provenance["file"] = filename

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
        "updated_at": settings.updated_at.isoformat() if settings.updated_at else None,
    }


def _current_settings(*, create=False):
    settings = SystemSettings.query.order_by(SystemSettings.id).first()
    if settings is None and create:
        settings = SystemSettings(id=1)
        db.session.add(settings)
        db.session.flush()
    return settings or SystemSettings(
        require_registration_master=False, snapshot_max_age_days=90,
    )


@catalogs_bp.get("/system-settings")
@require_permission("system_settings.view")
def get_system_settings():
    return jsonify({"settings": _serialize_settings(_current_settings())})


@catalogs_bp.put("/system-settings")
@audit_action("system_settings.update", "system_settings", entity_id="global")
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
    settings = _current_settings(create=True)
    for field, value in data.items():
        setattr(settings, field, value)
    settings.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"settings": _serialize_settings(settings)})
