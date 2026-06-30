"""
Celery tasks for face recognition (Google Photos-like)
- Detect faces + embeddings
- Deduplicate per photo
- Incrementally assign to existing people using prototype embeddings
- Occasionally run background refine: DBSCAN + prototype merges
"""
from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.db.models import Count
import os
import numpy as np
import cv2
import math

from sklearn.cluster import DBSCAN
from sklearn.metrics.pairwise import cosine_similarity

from .models import Person, FaceDetection
from media.models import MediaFile, MediaCollection

try:
    import insightface
    INSIGHTFACE_AVAILABLE = True
except Exception as e:
    INSIGHTFACE_AVAILABLE = False
    print("Warning: insightface import failed. Face recognition disabled.", repr(e))


# -----------------------------
# InsightFace model lazy init
# -----------------------------
_face_model = None

def get_face_model():
    if not INSIGHTFACE_AVAILABLE:
        raise ImportError("insightface is not installed or failed to import")

    global _face_model
    if _face_model is None:
        _face_model = insightface.app.FaceAnalysis(
            name=getattr(settings, "FACE_RECOGNITION_MODEL", "buffalo_l"),
            providers=["CUDAExecutionProvider", "CPUExecutionProvider"],
            allowed_modules=["detection", "recognition"],
        )
        _face_model.prepare(ctx_id=0, det_size=getattr(settings, "FACE_DET_SIZE", (640, 640)))
        print("InsightFace loaded:", _face_model.models)
    return _face_model


# -----------------------------
# Helpers
# -----------------------------
def _bbox_iou(a, b) -> float:
    # a,b are (x1,y1,x2,y2)
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b

    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)

    iw = max(0, inter_x2 - inter_x1)
    ih = max(0, inter_y2 - inter_y1)
    inter = iw * ih

    area_a = max(0, ax2 - ax1) * max(0, ay2 - ay1)
    area_b = max(0, bx2 - bx1) * max(0, by2 - by1)
    denom = area_a + area_b - inter
    return float(inter / denom) if denom > 0 else 0.0


def _is_full_face(bbox, img_w, img_h) -> bool:
    """
    Consider a face "full" if its bbox is fully inside the image
    with a small margin on all sides (to avoid partial faces at edges).
    """
    if bbox is None or img_w <= 0 or img_h <= 0:
        return False

    # Convert bbox to list/tuple if it's a NumPy array
    if hasattr(bbox, 'tolist'):
        bbox = bbox.tolist()
    if isinstance(bbox, (list, tuple)) and len(bbox) >= 4:
        x1, y1, x2, y2 = int(bbox[0]), int(bbox[1]), int(bbox[2]), int(bbox[3])
    else:
        return False

    width = max(0, x2 - x1)
    height = max(0, y2 - y1)
    if width == 0 or height == 0:
        return False

    margin_ratio = getattr(settings, "FACE_FULL_MARGIN_RATIO", 0.08)
    min_margin_px = getattr(settings, "FACE_FULL_MIN_MARGIN_PX", 4)
    pad = max(min_margin_px, int(min(width, height) * margin_ratio))

    return (
        x1 >= pad and y1 >= pad and
        x2 <= (img_w - pad) and y2 <= (img_h - pad)
    )


def _pose_degrees(pose):
    if pose is None:
        return None
    try:
        yaw, pitch, roll = [float(v) for v in pose[:3]]
    except Exception:
        return None
    # Heuristic: if values look like radians, convert to degrees
    if max(abs(yaw), abs(pitch), abs(roll)) < 3.5:
        yaw = math.degrees(yaw)
        pitch = math.degrees(pitch)
        roll = math.degrees(roll)
    return yaw, pitch, roll


def _is_frontal_face(face) -> bool:
    """
    Determine if a face is front-facing (frontal).
    Uses InsightFace pose when available, otherwise falls back to landmark symmetry.
    """
    max_yaw = getattr(settings, "FACE_FRONT_MAX_YAW_DEG", 15)
    max_pitch = getattr(settings, "FACE_FRONT_MAX_PITCH_DEG", 15)
    max_roll = getattr(settings, "FACE_FRONT_MAX_ROLL_DEG", 12)
    yaw_ratio_max = getattr(settings, "FACE_FRONT_YAW_RATIO_MAX", 1.35)

    pose = _pose_degrees(getattr(face, "pose", None))
    if pose:
        yaw, pitch, roll = pose
        return (
            abs(yaw) <= max_yaw and
            abs(pitch) <= max_pitch and
            abs(roll) <= max_roll
        )

    kps = getattr(face, "kps", None)
    if kps is None:
        return False

    try:
        kps = np.asarray(kps, dtype=float)
        if kps.shape[0] < 5:
            return False
        (lx, ly), (rx, ry), (nx, ny), (lmx, lmy), (rmx, rmy) = kps[:5]

        # Eyes should be roughly horizontal (low roll)
        roll = math.degrees(math.atan2(ry - ly, rx - lx))
        if abs(roll) > max_roll:
            return False

        # Nose should be roughly centered between eyes and mouth corners
        left_eye_dist = abs(nx - lx)
        right_eye_dist = abs(rx - nx)
        left_mouth_dist = abs(nx - lmx)
        right_mouth_dist = abs(rmx - nx)

        if left_eye_dist == 0 or right_eye_dist == 0:
            return False

        eye_ratio = max(left_eye_dist, right_eye_dist) / min(left_eye_dist, right_eye_dist)
        mouth_ratio = max(left_mouth_dist, right_mouth_dist) / max(1e-6, min(left_mouth_dist, right_mouth_dist))

        return eye_ratio <= yaw_ratio_max and mouth_ratio <= yaw_ratio_max
    except Exception:
        return False


def _is_full_front_face(face, img_w, img_h) -> bool:
    bbox = face.bbox.astype(int)
    return _is_full_face(bbox, img_w, img_h) and _is_frontal_face(face)


def assign_face_to_person(face_embedding: np.ndarray):
    """
    Incremental assignment:
    Compare new face to existing Person prototype embeddings (centroids).
    Return (person, created_new_bool).
    """
    threshold = getattr(settings, "FACE_SIMILARITY_THRESHOLD", 0.70)

    persons = list(
        Person.objects.exclude(embedding__isnull=True)
        .exclude(embedding=[])
        .only("id", "embedding", "name")
    )

    if not persons:
        p = Person.objects.create(name="", embedding=face_embedding.astype(float).tolist())
        return p, True

    person_list = []
    person_embs = []
    for p in persons:
        if p.embedding:
            person_list.append(p)
            person_embs.append(np.asarray(p.embedding, dtype=np.float32))

    if not person_embs:
        p = Person.objects.create(name="", embedding=face_embedding.astype(float).tolist())
        return p, True

    sims = cosine_similarity([face_embedding], person_embs)[0]
    best_idx = int(np.argmax(sims))
    best_sim = float(sims[best_idx])

    if best_sim >= threshold:
        return person_list[best_idx], False

    p = Person.objects.create(name="", embedding=face_embedding.astype(float).tolist())
    return p, True


def sync_person_album(person):
    """
    Create or update a MediaCollection (album) for a Person.
    Keeps the album in sync with all media files that contain this person's face.
    Album is named after the person (or "Person {id}" if unnamed).
    """
    if not person:
        return None

    token = f"person_album:{person.id}"
    display_name = person.name or f"Person {person.id}"

    # Find existing album by token in description
    album = MediaCollection.objects.filter(description__icontains=token).first()

    if not album:
        # Find admin user to own the album
        from django.contrib.auth import get_user_model
        User = get_user_model()
        admin_user = User.objects.filter(is_admin=True).first() or User.objects.first()

        album = MediaCollection.objects.create(
            name=display_name,
            description=f"Auto-generated album for {display_name} [{token}]",
            created_by=admin_user,
        )
    else:
        # Update name if person was renamed
        if album.name != display_name:
            album.name = display_name
            album.save(update_fields=['name'])

    # Sync media files: only IMAGES where this person has a face (skip video-only)
    media_ids = set(
        FaceDetection.objects.filter(person=person, media_file__media_type='image')
        .values_list('media_file_id', flat=True)
        .distinct()
    )

    # If person has no image faces, delete album if it exists and skip
    if not media_ids:
        if album and album.pk:
            album.delete()
        return None

    current_ids = set(album.media_files.values_list('id', flat=True))

    to_add = media_ids - current_ids
    if to_add:
        album.media_files.add(*MediaFile.objects.filter(id__in=to_add))

    to_remove = current_ids - media_ids
    if to_remove:
        album.media_files.remove(*MediaFile.objects.filter(id__in=to_remove))

    return album


def reset_face_assignments(delete_people=True):
    """
    Reset all face->person assignments.
    Optionally delete Person rows (recommended for a true clean slate).
    """
    FaceDetection.objects.update(person=None)
    if delete_people:
        Person.objects.all().delete()

    # Normalize any NULL embeddings (just in case)
    Person.objects.filter(embedding__isnull=True).update(embedding=[])

    return "Reset complete"


# -----------------------------
# Main task: process an image or video
# -----------------------------
@shared_task(bind=True, max_retries=3)
def process_face_recognition(self, media_file_id: int):
    if not INSIGHTFACE_AVAILABLE:
        return f"Face recognition disabled: insightface not available. Media file {media_file_id} skipped."

    try:
        media_file = MediaFile.objects.get(id=media_file_id)

        if media_file.media_type not in [MediaFile.MEDIA_TYPE_IMAGE, MediaFile.MEDIA_TYPE_VIDEO]:
            return f"Skipping face recognition for unsupported media type: {media_file_id}"

        if not os.path.exists(media_file.file_path):
            raise FileNotFoundError(f"File not found: {media_file.file_path}")

        face_model = get_face_model()
        all_faces = []
        min_face_px = getattr(settings, "FACE_MIN_SIZE_PX", 40)

        # Process images
        if media_file.media_type == MediaFile.MEDIA_TYPE_IMAGE:
            img = cv2.imread(media_file.file_path)
            if img is None:
                raise ValueError(f"Could not load image: {media_file.file_path}")

            faces = face_model.get(img)

            if not faces:
                return f"No faces detected in {media_file_id}"

            # Filter only by minimum size (skip tiny faces with bad embeddings)
            for f in faces:
                bbox = f.bbox.astype(int)
                w = max(0, int(bbox[2]) - int(bbox[0]))
                h = max(0, int(bbox[3]) - int(bbox[1]))
                if w >= min_face_px and h >= min_face_px:
                    all_faces.append(f)

            if not all_faces:
                return f"No valid faces detected in {media_file_id} (all below {min_face_px}px)"

        # Process videos
        else:  # MEDIA_TYPE_VIDEO
            frame_interval_seconds = getattr(settings, "VIDEO_FACE_FRAME_INTERVAL", 3.0)
            max_frames = getattr(settings, "VIDEO_FACE_MAX_FRAMES", 30)

            cap = cv2.VideoCapture(media_file.file_path)
            if not cap.isOpened():
                raise ValueError(f"Could not open video: {media_file.file_path}")

            fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
            frame_interval = int(fps * frame_interval_seconds)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

            frames_collected = 0
            frame_number = 0

            while frames_collected < max_frames and frame_number < total_frames:
                cap.set(cv2.CAP_PROP_POS_FRAMES, frame_number)
                ret, frame = cap.read()

                if not ret:
                    break

                faces = face_model.get(frame)
                if faces:
                    for f in faces:
                        bbox = f.bbox.astype(int)
                        w = max(0, int(bbox[2]) - int(bbox[0]))
                        h = max(0, int(bbox[3]) - int(bbox[1]))
                        if w >= min_face_px and h >= min_face_px:
                            all_faces.append(f)

                frames_collected += 1
                frame_number += frame_interval

            cap.release()

            if not all_faces:
                return f"No valid faces detected in video {media_file_id} ({frames_collected} frames sampled)"

        faces_to_process = all_faces

        existing_faces = FaceDetection.objects.filter(media_file=media_file).only(
            "embedding", "x", "y", "width", "height"
        )
        existing_embeddings = [np.asarray(f.embedding, dtype=np.float32) for f in existing_faces if f.embedding]

        duplicate_threshold = getattr(settings, "DUPLICATE_FACE_THRESHOLD", 0.95)
        iou_threshold = getattr(settings, "DUPLICATE_IOU_THRESHOLD", 0.70)

        new_face_count = 0
        duplicate_count = 0
        assigned_count = 0
        new_person_count = 0

        existing_bboxes = []
        for f in existing_faces:
            existing_bboxes.append((f.x, f.y, f.x + f.width, f.y + f.height))

        for face in faces_to_process:
            bbox = face.bbox.astype(int)
            x1, y1, x2, y2 = map(int, bbox)
            width = max(0, x2 - x1)
            height = max(0, y2 - y1)
            if width == 0 or height == 0:
                continue

            emb = np.asarray(face.embedding, dtype=np.float32)

            # Dedupe
            is_duplicate = False

            # IoU dedupe
            for eb in existing_bboxes:
                if _bbox_iou((x1, y1, x2, y2), eb) >= iou_threshold:
                    is_duplicate = True
                    break

            # Embedding dedupe
            if not is_duplicate and existing_embeddings:
                sims = cosine_similarity([emb], existing_embeddings)[0]
                if float(np.max(sims)) >= duplicate_threshold:
                    is_duplicate = True

            if is_duplicate:
                duplicate_count += 1
                continue

            with transaction.atomic():
                person, created_new = assign_face_to_person(emb)

                FaceDetection.objects.create(
                    media_file=media_file,
                    x=x1,
                    y=y1,
                    width=width,
                    height=height,
                    embedding=emb.astype(float).tolist(),
                    confidence=float(getattr(face, "det_score", 0.0)),
                    is_frontal=bool(_is_frontal_face(face)),
                    person=person,
                )

                person.update_embedding()

                # Sync person's album with their media
                sync_person_album(person)

            new_face_count += 1
            if created_new:
                new_person_count += 1
            else:
                assigned_count += 1

            existing_embeddings.append(emb)
            existing_bboxes.append((x1, y1, x2, y2))

        return (
            f"Processed {new_face_count} new faces in {media_file_id} "
            f"({assigned_count} assigned, {new_person_count} new persons, "
            f"{duplicate_count} duplicates filtered)"
        )

    except MediaFile.DoesNotExist:
        return f"Media file {media_file_id} not found"
    except Exception as e:
        print("Error in face recognition:", repr(e))
        raise self.retry(exc=e, countdown=60)


# -----------------------------
# Background refine (optional)
# -----------------------------
@shared_task
def refine_people_clusters():
    """
    Optional background job:
    - DBSCAN over all face embeddings
    - Assign each cluster to a Person
    - Merge similar Persons using prototype embeddings (centroid)
    """
    try:
        faces_qs = FaceDetection.objects.exclude(embedding__isnull=True).only("id", "embedding", "person_id")
        if not faces_qs.exists():
            return "No faces to refine"

        face_ids = []
        embs = []

        for f in faces_qs:
            if not f.embedding:
                continue
            face_ids.append(f.id)
            embs.append(np.asarray(f.embedding, dtype=np.float32))

        if len(embs) < 2:
            return "Not enough embeddings to refine"

        X = np.stack(embs, axis=0)

        sim_thr = getattr(settings, "FACE_SIMILARITY_THRESHOLD", 0.70)
        eps = 1.0 - sim_thr

        clustering = DBSCAN(metric="cosine", eps=eps, min_samples=1)
        labels = clustering.fit_predict(X)

        clusters = {}
        for idx, label in enumerate(labels):
            clusters.setdefault(int(label), []).append(face_ids[idx])

        created = 0
        reused = 0

        for _, fids in clusters.items():
            existing_person_ids = list(
                FaceDetection.objects.filter(id__in=fids, person__isnull=False)
                .values_list("person_id", flat=True)
                .distinct()
            )

            if existing_person_ids:
                from collections import Counter
                counts = Counter(
                    FaceDetection.objects.filter(id__in=fids, person__isnull=False)
                    .values_list("person_id", flat=True)
                )
                keep_person_id = counts.most_common(1)[0][0]
                person = Person.objects.get(id=keep_person_id)
                reused += 1
            else:
                person = Person.objects.create(name="", embedding=[])
                created += 1

            FaceDetection.objects.filter(id__in=fids).update(person=person)
            person.update_embedding()
            sync_person_album(person)

        merge_msg = merge_duplicate_people()
        return f"Refined {len(clusters)} clusters ({created} new, {reused} reused). {merge_msg}"

    except Exception as e:
        import traceback
        traceback.print_exc()
        return f"Error refining clusters: {repr(e)}"


def merge_duplicate_people():
    """
    Merge Persons whose prototype embeddings are extremely similar.
    Uses strict threshold (FACE_MERGE_THRESHOLD).
    """
    try:
        merge_thr = getattr(settings, "FACE_MERGE_THRESHOLD", 0.82)

        persons = list(
            Person.objects.exclude(embedding__isnull=True)
            .exclude(embedding=[])
            .annotate(face_count=Count("faces"))
            .filter(face_count__gt=0)
            .only("id", "embedding", "name")
        )

        if len(persons) < 2:
            return f"No merging needed: {len(persons)} person(s)"

        P = np.stack([np.asarray(p.embedding, dtype=np.float32) for p in persons], axis=0)
        sim = cosine_similarity(P)

        merged = set()
        candidates = []

        for i in range(len(persons)):
            if persons[i].id in merged:
                continue
            for j in range(i + 1, len(persons)):
                if persons[j].id in merged:
                    continue
                s = float(sim[i][j])
                if s >= merge_thr:
                    candidates.append((s, persons[i].id, persons[j].id))

        candidates.sort(reverse=True, key=lambda x: x[0])

        merged_count = 0
        for s, a_id, b_id in candidates:
            if a_id in merged or b_id in merged:
                continue

            try:
                a = Person.objects.get(id=a_id)
                b = Person.objects.get(id=b_id)
            except Person.DoesNotExist:
                continue

            a_faces = a.faces.count()
            b_faces = b.faces.count()

            if b_faces > a_faces:
                target, source = b, a
            else:
                target, source = a, b

            FaceDetection.objects.filter(person=source).update(person=target)

            if (not target.name) and source.name:
                target.name = source.name
                target.save(update_fields=["name", "updated_at"])

            target.update_embedding()

            # Delete source person's album, sync target's album
            source_token = f"person_album:{source.id}"
            MediaCollection.objects.filter(description__icontains=source_token).delete()
            source.delete()
            sync_person_album(target)

            merged.add(source.id)
            merged_count += 1
            print(f"Merged Person {source.id} into Person {target.id} (similarity: {s:.4f})")

        if merged_count:
            return f"Merged {merged_count} duplicate person entities (threshold={merge_thr})"
        return f"No duplicates found to merge (threshold={merge_thr})"

    except Exception as e:
        import traceback
        traceback.print_exc()
        return f"Error merging duplicate people: {repr(e)}"


# -----------------------------
# Backward compatibility
# Some older code/commands may import cluster_faces
# -----------------------------
@shared_task
def cluster_faces():
    return refine_people_clusters()
