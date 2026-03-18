# MediaCloud Architecture

## System Overview

MediaCloud is a production-grade, self-hosted media management system designed to run on Windows with zero compression and full quality preservation.

## Architecture Components

### Backend (Django)

#### Core App (`core/`)
- **User Model**: Phone-based authentication, invite-only system
- **Authentication**: JWT tokens with refresh mechanism
- **Password Management**: Argon2 hashing, first-time password setup

#### Media App (`media/`)
- **MediaFile Model**: Stores file metadata, SHA-256 hash, perceptual hash
- **UploadSession Model**: Manages chunked uploads with resume support
- **Storage**: Files stored by SHA-256 hash in date-organized directories
- **Metadata Extraction**: ExifTool (images), FFmpeg (videos)
- **Deduplication**: SHA-256 (exact) + pHash (similar)

#### Collections App (`collections/`)
- **MediaCollection Model**: User-created folders
- **Permissions**: Creator can manage, everyone can view

#### People App (`people/`)
- **Person Model**: Clustered face entities
- **FaceDetection Model**: Face locations and embeddings
- **Face Recognition**: InsightFace for detection and clustering

### Frontend (React + Vite)

#### Pages
- **Login**: Phone + password authentication
- **SetPassword**: First-time password creation
- **Timeline**: Google Photos-style infinite scroll feed
- **Collections**: Folder management
- **People**: Face recognition gallery
- **Admin**: User provisioning interface

#### Components
- **Layout**: Navigation and routing
- **UploadButton**: Chunked upload with progress

#### State Management
- **Zustand**: Auth store with persistence
- **React Query**: Server state management

### Background Processing (Celery)

#### Tasks
- `process_media_file`: Extract metadata, generate thumbnails, compute pHash
- `check_duplicates`: Find exact and similar duplicates
- `process_face_recognition`: Detect faces and generate embeddings
- `cluster_faces`: Group faces into people using DBSCAN

## Data Flow

### Upload Flow
1. Client creates upload session
2. File split into chunks (10MB default)
3. Chunks uploaded sequentially
4. Server validates and assembles file
5. SHA-256 computed
6. Deduplication check
7. File moved to permanent storage
8. Background processing triggered

### Processing Flow
1. Metadata extraction (ExifTool/FFmpeg)
2. Thumbnail generation
3. Perceptual hash computation
4. Duplicate detection
5. Face recognition (images only)
6. Face clustering

## Storage Architecture

```
F:\Scripting\MediaCloud\  (project root/MediaCloud)
 ├── originals\
 │   ├── 2026\
 │   │   └── 01\
 │   │       └── {sha256}.{ext}
 ├── thumbnails\
 │   ├── images\
 │   │   └── {sha256}.jpg
 │   └── videos\
 │       └── {sha256}.jpg
 └── temp_uploads\
     └── {session_id}.tmp
```

## Security

- **Authentication**: JWT with refresh tokens
- **Authorization**: Role-based (admin/user)
- **File Validation**: MIME type checking, size limits
- **Password Security**: Argon2 hashing, 8+ character minimum
- **CORS**: Configurable allowed origins

## Performance Optimizations

- **Database Indexes**: SHA-256, capture_date, phash, uploaded_at
- **Redis Caching**: Timeline feed, user sessions
- **Virtualized Lists**: react-window for large media grids
- **Lazy Loading**: Thumbnails loaded on demand
- **Background Processing**: All heavy operations async
- **Cursor Pagination**: Efficient timeline loading

## Network Configuration

- **Development**: Localhost only
- **Production**: IP-based access (no domain required)
- **Reverse Proxy**: Caddy for routing and optional HTTPS
- **Port Forwarding**: Router configuration for public access

## Scalability Considerations

- **Horizontal Scaling**: Stateless Django app, can run multiple instances
- **Storage**: Can use network drives or distributed storage
- **Processing**: Celery workers can scale independently
- **Database**: PostgreSQL can be on separate server
- **Cache**: Redis can be clustered

## Monitoring & Logging

- **Django Logging**: File and console output
- **Celery Logging**: Task execution logs
- **Error Tracking**: Processing errors stored in database

## Future Enhancements

- Video transcoding (optional)
- Advanced search
- Sharing links
- Mobile app
- WebSocket for real-time updates
- CDN integration for thumbnails

