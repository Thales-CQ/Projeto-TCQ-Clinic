import os

from app import create_app


app = create_app()


if __name__ == "__main__":
    # Werkzeug é apenas para desenvolvimento local. Em produção, sirva via WSGI
    # (backend/wsgi.py) com debug desligado e SESSION_COOKIE_SECURE=true.
    debug = os.getenv("FLASK_DEBUG") == "1"
    app.run(host="127.0.0.1", port=5000, debug=debug)
