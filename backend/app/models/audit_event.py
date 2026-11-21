"""Eventos básicos de auditoria das ações sensíveis do sistema."""

from datetime import datetime, timezone

import sqlalchemy as sa

from app.extensions import db


def _now():
    return datetime.now(timezone.utc)


class AuditEvent(db.Model):
    __tablename__ = "audit_events"
    __table_args__ = (
        db.Index("ix_audit_events_actor_user_id", "actor_user_id"),
        db.Index("ix_audit_events_action", "action"),
        db.Index("ix_audit_events_entity", "entity_type", "entity_id"),
    )

    id = db.Column(db.Integer, primary_key=True)
    actor_user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
    )
    action = db.Column(db.String(80), nullable=False)
    entity_type = db.Column(db.String(60), nullable=False)
    entity_id = db.Column(db.String(60), nullable=True)
    result = db.Column(db.String(20), nullable=False)
    details = db.Column(db.JSON, nullable=True)
    occurred_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now,
        server_default=sa.func.current_timestamp(), index=True,
    )

    # O evento sobrevive à remoção do usuário; sem chave estrangeira válida,
    # a autoria passa a ser nula em vez de deixar uma referência órfã.
    actor = db.relationship("User")
