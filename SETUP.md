# MediaCloud Setup Guide

## Prerequisites

### Windows Requirements
- Windows 10/11
- Python 3.11+
- Node.js 18+
- PostgreSQL 14+
- Memurai (Redis for Windows) or Redis
- FFmpeg
- ExifTool
- Caddy (optional, for reverse proxy)

### Install Prerequisites

1. **Python**: Download from python.org
2. **Node.js**: Download from nodejs.org
3. **PostgreSQL**: Download from postgresql.org
4. **Memurai**: Download from memurai.com (free version available)
5. **FFmpeg**: Download from ffmpeg.org, add to PATH
6. **ExifTool**: Download from exiftool.org, add to PATH
7. **Caddy**: Download from caddyserver.com (optional)

## Backend Setup

1. **Navigate to backend directory:**
```bash
cd backend
```

2. **Create virtual environment:**
```bash
python -m venv venv
venv\Scripts\activate
```

3. **Install dependencies:**
```bash
pip install -r requirements.txt
```

4. **Create .env file (optional):**
```powershell
# Copy example file (if it exists)
if (Test-Path env.example) { copy env.example .env }
# Or create .env manually with your settings
# The system works with defaults, .env is optional
```

5. **Set up PostgreSQL database:**
   
   **Option A: If PostgreSQL is already installed:**
   - Open `backend/.env` and update the database credentials:
     ```
     DB_NAME=mediacloud
     DB_USER=postgres
     DB_PASSWORD=your_actual_postgres_password
     DB_HOST=localhost
     DB_PORT=5432
     ```
   - Connect to PostgreSQL and create the database:
     ```sql
     -- Connect to PostgreSQL (use your actual password)
     psql -U postgres
     
     -- Create database
     CREATE DATABASE mediacloud;
     
     -- Exit
     \q
     ```
   
   **Option B: If PostgreSQL is not installed:**
   - Download and install PostgreSQL from https://www.postgresql.org/download/windows/
   - During installation, set a password for the `postgres` user
   - Update `backend/.env` with that password
   - Create the database using the command above

6. **Run migrations:**
```bash
python manage.py makemigrations
python manage.py migrate
```

7. **Create superuser:**
```bash
python manage.py createsuperuser
# Use phone number as username
```

8. **Storage directories:**
   - By default, media is stored in `F:\Scripting\MediaCloud` (project root directory)
   - **Directories are created automatically** when you run migrations or start the server
   - No manual directory creation needed!
   - To use a different location, set `MEDIA_ROOT` in `backend/.env`:
     ```
     MEDIA_ROOT=C:\MyMediaCloud
     ```

## Frontend Setup

1. **Navigate to frontend directory:**
```bash
cd frontend
```

2. **Install dependencies:**
```bash
npm install
```

3. **Build for production:**
```bash
npm run build
```

## Running the Application

### Development Mode

**Terminal 1 - Django:**
```bash
cd backend
venv\Scripts\activate
python manage.py runserver
```

**Terminal 2 - Celery Worker:**
```bash
cd backend
venv\Scripts\activate
celery -A mediacloud worker --pool=solo --loglevel=info
```

**Terminal 3 - Frontend:**
```bash
cd frontend
npm run dev
```

### Production Mode (with Caddy)

1. **Build frontend:**
```bash
cd frontend
npm run build
```

2. **Start Django with Uvicorn:**
```bash
cd backend
venv\Scripts\activate
uvicorn mediacloud.asgi:application --host 0.0.0.0 --port 8000
```

3. **Start Celery:**
```bash
cd backend
venv\Scripts\activate
celery -A mediacloud worker --pool=solo --loglevel=info
```

4. **Start Caddy:**
```bash
caddy run
```

## Accessing the Application

- **Local**: http://localhost:5173 (dev) or http://localhost:8080 (production with Caddy)
- **Network**: http://<your-ip>:8080 (production) or http://<your-ip>:5173 (dev)

**Note**: Ports are configurable! If you have conflicts, see `PORT_CONFIGURATION.md` for details.

## Initial Setup

1. **Login as admin** (use superuser credentials)
2. **Provision users** via Admin panel:
   - Go to Admin page
   - Enter phone numbers (one per line) or upload CSV
   - Click "Provision Users"
3. **Users can now login** with their phone number and set password

## Port Forwarding (Public Access)

1. **Find your public IP**: Visit whatismyip.com
2. **Configure router port forwarding**:
   - External Port: 8080 (or 8443 for HTTPS, or change in Caddyfile)
   - Internal IP: Your PC's local IP
   - Internal Port: 8080 (or 8443)
3. **Access via**: http://<public-ip>:8080

**Note**: Default ports are 8080/8443 to avoid conflicts. Change in Caddyfile if needed.

## Troubleshooting

### Celery not working on Windows
- Use `--pool=solo` flag (already configured)
- Ensure Redis/Memurai is running

### Face recognition not working
- **If insightface installation failed**: Install Microsoft C++ Build Tools (see `INSTALL_FACE_RECOGNITION.md`)
- Ensure InsightFace models are downloaded
- Check CPU/GPU availability
- Models will download automatically on first use
- **Note**: System works without face recognition - it's optional

### Upload fails
- Check file size limits in settings.py
- Ensure temp_uploads directory exists and is writable
- Check disk space

### Media not processing
- Check Celery worker is running
- Check logs in mediacloud.log
- Verify FFmpeg and ExifTool are in PATH

## Security Notes

- Change SECRET_KEY in production
- Use HTTPS in production (Caddy can generate self-signed cert)
- Configure firewall rules
- Limit ALLOWED_HOSTS to specific IPs
- Use strong passwords for database

