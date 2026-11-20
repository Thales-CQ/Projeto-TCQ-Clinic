"""Entry point para servidores WSGI de produção (gunicorn, waitress, uWSGI).

    gunicorn --bind 0.0.0.0:5000 'wsgi:application'
"""

from app import create_app

application = create_app()
app = application
