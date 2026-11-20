from datetime import datetime, timezone

from app.extensions import db


class Professional(db.Model):
    __tablename__ = "professionals"

    id = db.Column(db.Integer, primary_key=True)
    # Campo legado: a fonte de verdade do registro é professional_qualifications.
    # Permanecia nulo quando a profissão não exige registro.
    registration_number = db.Column(db.String(40), nullable=True, index=True)
    profession_id = db.Column(
        db.Integer, db.ForeignKey("professions.id"), nullable=True, index=True
    )
    full_name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(20), nullable=True)
    email = db.Column(db.String(254), nullable=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True, unique=True, index=True
    )
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user = db.relationship("User", backref=db.backref("professional", uselist=False))
    profession = db.relationship("Profession", lazy="selectin")
    qualifications = db.relationship(
        "ProfessionalQualification", back_populates="professional",
        lazy="selectin", cascade="all, delete-orphan",
    )
