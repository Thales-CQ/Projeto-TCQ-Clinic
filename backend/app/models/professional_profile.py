"""Catálogos de profissões, conselhos, especialidades e qualificações."""

from datetime import datetime, timezone

from app.extensions import db


def _now():
    return datetime.now(timezone.utc)


class Profession(db.Model):
    __tablename__ = "professions"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False, unique=True, index=True)
    code = db.Column(db.String(20), nullable=False, unique=True, index=True)
    # Medicina é travada como obrigatório; as demais são configuráveis.
    registration_required = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.false()
    )
    active = db.Column(
        db.Boolean, nullable=False, default=True, server_default=db.true()
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, onupdate=_now
    )

    registration_bodies = db.relationship(
        "RegistrationBody", back_populates="profession", lazy="selectin"
    )
    specialties = db.relationship(
        "Specialty", back_populates="profession", lazy="selectin"
    )


class RegistrationBody(db.Model):
    __tablename__ = "registration_bodies"

    id = db.Column(db.Integer, primary_key=True)
    profession_id = db.Column(
        db.Integer, db.ForeignKey("professions.id"), nullable=False, index=True
    )
    code = db.Column(db.String(20), nullable=False, index=True)
    uf = db.Column(db.String(2), nullable=True, index=True)
    name = db.Column(db.String(120), nullable=False)
    number_pattern = db.Column(db.String(255), nullable=True)
    mask = db.Column(db.String(40), nullable=True)
    official_url = db.Column(db.String(500), nullable=True)
    active = db.Column(
        db.Boolean, nullable=False, default=True, server_default=db.true()
    )

    profession = db.relationship("Profession", back_populates="registration_bodies")
    qualifications = db.relationship(
        "ProfessionalQualification", back_populates="registration_body"
    )


class Specialty(db.Model):
    __tablename__ = "specialties"
    __table_args__ = (
        db.UniqueConstraint("profession_id", "code", name="uq_specialties_profession_code"),
    )

    id = db.Column(db.Integer, primary_key=True)
    # Especialidade pertence à profissão: Cardiologia (CRM) != Psicologia Clínica (CRP).
    profession_id = db.Column(
        db.Integer, db.ForeignKey("professions.id"), nullable=False, index=True
    )
    code = db.Column(db.String(40), nullable=False)
    name = db.Column(db.String(120), nullable=False, index=True)
    description = db.Column(db.String(255), nullable=True)
    active = db.Column(
        db.Boolean, nullable=False, default=True, server_default=db.true()
    )
    catalog_id = db.Column(
        db.Integer, db.ForeignKey("reference_catalogs.id"), nullable=True
    )
    source_code = db.Column(db.String(80), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, onupdate=_now
    )

    profession = db.relationship("Profession", back_populates="specialties")
    catalog = db.relationship("ReferenceCatalog", back_populates="specialties")


class ProfessionalQualification(db.Model):
    """Vínculo profissional↔especialidade com o registro daquela especialidade."""

    __tablename__ = "professional_qualifications"
    __table_args__ = (
        db.UniqueConstraint("professional_id", "specialty_id",
                            name="uq_qualification_professional_specialty"),
    )

    id = db.Column(db.Integer, primary_key=True)
    professional_id = db.Column(
        db.Integer, db.ForeignKey("professionals.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    specialty_id = db.Column(
        db.Integer, db.ForeignKey("specialties.id"), nullable=False, index=True
    )
    registration_body_id = db.Column(
        db.Integer, db.ForeignKey("registration_bodies.id"), nullable=True, index=True
    )
    registration_number = db.Column(db.String(40), nullable=True)
    uf = db.Column(db.String(2), nullable=True)
    issue_date = db.Column(db.Date, nullable=True)
    valid_until = db.Column(db.Date, nullable=True)
    is_primary = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.false()
    )
    verification_status = db.Column(
        db.String(30), nullable=False, default="not_informed",
        server_default="not_informed", index=True,
    )
    verified_by_user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True
    )
    verified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    evidence_note = db.Column(db.String(500), nullable=True)
    catalog_key = db.Column(db.String(120), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, onupdate=_now
    )

    professional = db.relationship("Professional", back_populates="qualifications")
    specialty = db.relationship("Specialty", lazy="selectin")
    registration_body = db.relationship(
        "RegistrationBody", back_populates="qualifications", lazy="selectin"
    )
    verified_by = db.relationship("User")


VERIFICATION_STATUSES = (
    "not_required",
    "not_informed",
    "pending",
    "format_ok",
    "manually_verified",
    "divergent",
    "inactive",
)
