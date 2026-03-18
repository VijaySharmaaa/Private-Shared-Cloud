@echo off
echo Starting Celery Worker...
call .venv\Scripts\activate
celery -A mediacloud worker --pool=solo --loglevel=info

