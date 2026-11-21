import pytest
import sqlalchemy as sa
from flask_migrate import downgrade, upgrade

from app import create_app
from app.config import Config
from app.extensions import db


@pytest.fixture
def app(monkeypatch, tmp_path):
    monkeypatch.setattr(
        Config, "SQLALCHEMY_DATABASE_URI",
        f"sqlite:///{tmp_path / 'professional-migration.db'}",
    )
    monkeypatch.setattr(Config, "SECRET_KEY", "migration-secret")
    monkeypatch.setattr(Config, "SESSION_COOKIE_SECURE", False)
    app = create_app()
    app.config["TESTING"] = True
    with app.app_context():
        upgrade()
    yield app
    with app.app_context():
        db.session.remove()
        db.engine.dispose()


def test_professional_profiles_downgrade_normalizes_legacy_registration(app):
    with app.app_context():
        connection = db.engine.connect()
        specialty_catalog = connection.execute(sa.text(
            "SELECT name, source_url FROM reference_catalogs WHERE type = 'specialties'"
        )).one()
        assert specialty_catalog[0] == "Especialidades (CBO/RNDS)"
        assert specialty_catalog[1] == "https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json"
        assert connection.execute(sa.text(
            "SELECT COUNT(*) FROM specialties WHERE catalog_id IS NOT NULL"
        )).scalar_one() == 138
        connection.close()

        connection = db.engine.connect()
        connection.execute(sa.text("""
            INSERT INTO professionals
                (id, registration_number, full_name, is_active, created_at, updated_at)
            VALUES
                (9001, 'DUPLICADO', 'PRIMEIRO', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
                (9002, 'DUPLICADO', 'SEGUNDO', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
                (9003, NULL, 'TERCEIRO', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        """))
        connection.commit()
        connection.close()

        downgrade(revision="a7b8c9d0e1f2")

        connection = db.engine.connect()
        rows = dict(connection.execute(sa.text(
            "SELECT id, registration_number FROM professionals WHERE id >= 9001"
        )).all())
        assert rows == {
            9001: "DUPLICADO",
            9002: "DUPLICADO-1",
            9003: "SEM REGISTRO 9003",
        }
        columns = {
            column["name"]: column
            for column in sa.inspect(connection).get_columns("professionals")
        }
        assert "profession_id" not in columns
        assert columns["registration_number"]["nullable"] is False
        indexes = {
            index["name"]: index
            for index in sa.inspect(connection).get_indexes("professionals")
        }
        assert bool(indexes["ix_professionals_registration_number"]["unique"]) is True
        with pytest.raises(sa.exc.IntegrityError):
            connection.execute(sa.text("""
                INSERT INTO professionals
                    (registration_number, full_name, is_active, created_at, updated_at)
                VALUES ('DUPLICADO', 'CONFLITO', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """))
            connection.commit()
        connection.rollback()

        upgrade()

        connection = db.engine.connect()
        rows = dict(connection.execute(sa.text(
            "SELECT id, registration_number FROM professionals WHERE id >= 9001"
        )).all())
        assert rows[9003] == "SEM REGISTRO 9003"
        assert "profession_id" in {
            column["name"] for column in sa.inspect(connection).get_columns("professionals")
        }
        assert connection.execute(sa.text(
            "SELECT COUNT(*) FROM reference_catalogs WHERE type = 'specialties'"
        )).scalar_one() == 1
        assert connection.execute(sa.text(
            "SELECT COUNT(*) FROM specialties WHERE catalog_id IS NOT NULL"
        )).scalar_one() == 138
        connection.close()
