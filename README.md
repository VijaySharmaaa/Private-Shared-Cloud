# MediaCloud (Self‑Hosted Google Photos Alternative)

Production-grade, self-hosted media cloud system with zero compression, face recognition (optional), and invite-only authentication.

## Highlights

- **Original quality**: zero compression storage and downloads
- **Timeline + Collections + People**: Google Photos style browsing
- **Chunked uploads**: resumable uploads
- **Access control**:
  - Non-admin users only see media within projects they are added to
  - Projects administration is restricted to admins
  - Admin header includes a project dropdown to filter content per project
- **Downloads**: background ZIP creation with **multi-part downloads** (max ~1.2GB per ZIP part) and **resume** support

## Tech stack

- **Backend**: Django, Django REST Framework, PostgreSQL, Redis, Celery, Uvicorn (ASGI)
- **Frontend**: React (Vite), Tailwind CSS, React Query, Zustand
- **Media processing**: FFmpeg, ExifTool, OpenCV, InsightFace (optional)
- **Infrastructure**: Reverse proxy (optional)

## Repo layout

- `backend/`: Django API + Celery tasks
- `frontend/`: React UI
- `MediaCloud/`: default local storage folder (ignored by git)

## Installation (Windows, local dev)

### Prerequisites

- Windows 10/11 (primary dev target in this repo)
- Python 3.11+
- Node.js 18+
- PostgreSQL 14+
- Redis (Memurai on Windows is fine)
- FFmpeg in `PATH`
- ExifTool in `PATH`

### Install prerequisites (Windows)

- **Python**: install from `python.org` (ensure “Add python.exe to PATH” is enabled)
- **Node.js**: install from `nodejs.org`
- **PostgreSQL**: install from `postgresql.org` (remember the `postgres` user password you set)
- **Redis**: install Redis or Memurai (Windows-friendly)
- **FFmpeg**: install from `ffmpeg.org` and add to `PATH`
- **ExifTool**: install from `exiftool.org` and add to `PATH`

### Configure environment variables

- Copy `backend/.env.example` → `backend/.env`
- Copy `frontend/.env.example` → `frontend/.env`

**Backend defaults (recommended starting point)** are already in `backend/.env.example`:

- Django port: `8888`
- Frontend port: `6969`
- Database: `mediacloud` on `localhost:5432`
- Redis: `localhost:6399`

### Create the PostgreSQL database

Create a database named `mediacloud` (or set `DB_NAME` in `backend/.env` to match your choice).

Example using `psql`:

```sql
CREATE DATABASE mediacloud;
```

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:8888
```

Create an admin user (recommended):

```bash
cd backend
venv\Scripts\activate
python manage.py createsuperuser
```

### Celery worker (required for downloads/thumbnails/processing)

```bash
cd backend
venv\Scripts\activate
celery -A mediacloud worker --pool=solo --loglevel=info
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Access the app

- Frontend (dev): `http://localhost:6969`
- Backend API: `http://localhost:8888/api`

## Initial setup (first login)

- Create an admin user with `python manage.py createsuperuser`
  - **Use phone number as username** (this repo’s UI flows assume phone-based login)
- Login as admin in the UI
- Provision users from the Admin page (phone numbers)
- Add users to projects so they can see project media

## Storage layout (default)

The default media storage folder is `MediaCloud/` at the repo root (configurable via `MEDIA_ROOT` in `backend/.env`):

```text
MediaCloud/
  originals/
  thumbnails/
  temp_uploads/
  downloads/
```

Directories are created automatically when running migrations and/or starting the backend.

## Key behaviors

- **Project filtering**: Selecting a project in the header filters Timeline/People/Collections to that project. Selecting “All Projects” shows all accessible media.
- **Downloads**:
  - “Download All” downloads only the currently selected project (or all accessible projects if “All Projects” is selected)
  - If the ZIP would exceed ~1.2GB, multiple parts are produced (e.g. `Project Name_Part 1.zip`, `Project Name_Part 2.zip`)
  - Download status is visible in the UI and parts can be retried/resumed

## Optional: face recognition

Face recognition uses `insightface` and is optional. On Windows it may require Microsoft C++ Build Tools (“Desktop development with C++”).

Quick start (optional):

```powershell
cd backend
venv\Scripts\activate
pip install insightface==0.7.3
```

## Common issues

- **Celery on Windows**: run with `--pool=solo` and ensure Redis/Memurai is running.
- **Media not processing**: Celery worker must be running; verify `FFMPEG_PATH` and `EXIFTOOL_PATH`.

## Public access via Cloudflare Tunnel (optional)

Expose your local instance without port forwarding.

### No domain (recommended): Quick Tunnel

You can share a temporary HTTPS URL without owning a domain:

```powershell
# Point to whichever service you’re exposing:
# Frontend dev server
cloudflared tunnel --url http://localhost:6969

# Or a reverse proxy (if running)
# cloudflared tunnel --url http://localhost:8080
```

cloudflared will print a URL like `https://random-subdomain.trycloudflare.com`.

CORS note (backend):
- Add the printed URL to `CORS_ALLOWED_ORIGINS` in `backend/.env`, or temporarily set:
  - `CORS_ALLOW_ALL_ORIGINS=True` (development only)

### With a domain: Named Tunnel

1) Install `cloudflared` (Cloudflare Tunnel client)

2) If you have a domain: authenticate and create a named tunnel

```powershell
cloudflared tunnel login
```

3) Create a tunnel

```powershell
cloudflared tunnel create mediacloud
```

4) Route a hostname (example)

```powershell
cloudflared tunnel route dns mediacloud photos.example.com
```

5) Configure ingress (create/edit `%USERPROFILE%\.cloudflared\config.yml`)

```yaml
tunnel: mediacloud
credentials-file: C:\Users\YOU\.cloudflared\mediacloud.json
ingress:
  - hostname: photos.example.com
    service: http://localhost:6969
  - service: http_status:404
```

Notes:
- For production, point `service` to your reverse proxy (e.g. Caddy) instead of the dev server.
- Add your public origin to backend CORS in `backend/.env` (example): `CORS_ALLOWED_ORIGINS=https://photos.example.com`

## Security notes

- **Do not commit** `backend/.env` or `frontend/.env` (they are gitignored). Only commit the `*.env.example` files.
- If you already created `node_modules/` locally, do not commit it (also gitignored).
- For production: set `DEBUG=False`, generate a new `SECRET_KEY`, restrict `ALLOWED_HOSTS`, and use HTTPS.

## License

MIT (see `LICENSE`)

