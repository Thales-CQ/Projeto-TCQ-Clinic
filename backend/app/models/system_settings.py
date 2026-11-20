"""Configurações globais do sistema (linha única, sem tenant)."""

from datetime import datetime, timezone

from app.extensions import db


def _now():
    return datetime.now(timezone.utc)


class SystemSettings(db.Model):
    __tablename__ = "system_settings"

    id = db.Column(db.Integer, primary_key=True)
    require_registration_master = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.false()
    )
    snapshot_max_age_days = db.Column(
        db.Integer, nullable=False, default=90, server_default="90"
    )
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, onupdate=_now
    )
