"""Catálogos de referência importados de fontes abertas ou arquivos locais."""

from datetime import datetime, timezone

from app.extensions import db


def _now():
    return datetime.now(timezone.utc)


class ReferenceCatalog(db.Model):
    __tablename__ = "reference_catalogs"

    id = db.Column(db.Integer, primary_key=True)
    type = db.Column(db.String(40), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False, unique=True, index=True)
    source_url = db.Column(db.String(500), nullable=True)
    field_map = db.Column(db.JSON, nullable=True)
    merge_strategy = db.Column(
        db.String(30), nullable=False, default="add_missing",
        server_default="add_missing",
    )
    identity_key = db.Column(db.String(120), nullable=False)
    last_refreshed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    active = db.Column(
        db.Boolean, nullable=False, default=True, server_default=db.true()
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=_now, onupdate=_now
    )

    items = db.relationship(
        "ReferenceCatalogItem", back_populates="catalog", lazy="selectin",
        cascade="all, delete-orphan",
    )
    specialties = db.relationship("Specialty", back_populates="catalog")


class ReferenceCatalogItem(db.Model):
    __tablename__ = "reference_catalog_items"
    __table_args__ = (
        db.UniqueConstraint("catalog_id", "source_key", name="uq_reference_catalog_items_key"),
    )

    id = db.Column(db.Integer, primary_key=True)
    catalog_id = db.Column(
        db.Integer, db.ForeignKey("reference_catalogs.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    source_key = db.Column(db.String(200), nullable=False)
    payload = db.Column(db.JSON, nullable=False)
    imported_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)

    catalog = db.relationship("ReferenceCatalog", back_populates="items")
