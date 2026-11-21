"""Eventos básicos de auditoria das ações sensíveis do sistema."""

from datetime import datetime, timezone

from app.extensions import db


def _now():
    return datetime.now(timezone.utc)


class AuditEvent(db.Model):
    __tablename__ = "audit_events"

    id = db.Column(db.Integer, primary_key=True)
    actor_user_id = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True,
    )
    action = db.Column(db.String(80), nullable=False)
    entity_type = db.Column(db.String(60), nullable=False)
    entity_id = db.Column(db.String(60), nullable=True)
    result = db.Column(db.String(20), nullable=False)
    details = db.Column(db.JSON, nullable=True)
    occurred_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, index=True,
    )

    actor = db.relationship("User")
