"""Security and validation helpers for uploads, filenames, and paths."""

import re
import shutil
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov"}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str | None, fallback: str = "upload") -> str:
    """Strip directory parts and unsafe characters from an uploaded filename."""
    if not filename:
        return fallback
    name = Path(filename).name.strip()
    name = _SAFE_FILENAME_RE.sub("_", name).strip("._")
    return name[:120] if name else fallback


def make_unique_filename(original_name: str, suffix_override: str | None = None) -> str:
    """Create a collision-free filename preserving extension."""
    clean = sanitize_filename(original_name)
    stem = Path(clean).stem[:60] or "file"
    ext = (suffix_override or Path(clean).suffix).lower()
    token = uuid.uuid4().hex[:10]
    return f"{stem}_{token}{ext}"


def resolve_safe_path(base_dir: Path, target_path: str | Path) -> Path:
    """Ensure target_path stays strictly inside base_dir (prevents path traversal)."""
    base_resolved = base_dir.resolve()
    candidate = Path(target_path)
    if not candidate.is_absolute():
        candidate = (base_resolved / candidate).resolve()
    else:
        candidate = candidate.resolve()

    if base_resolved != candidate and base_resolved not in candidate.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid path: access outside allowed directory is prohibited.",
        )
    return candidate


def check_disk_space(target_dir: Path, min_free_mb: int = 100) -> None:
    """Verify sufficient free disk space before saving uploads or outputs."""
    target_dir.mkdir(parents=True, exist_ok=True)
    usage = shutil.disk_usage(target_dir)
    free_mb = usage.free / (1024 * 1024)
    if free_mb < min_free_mb:
        raise HTTPException(
            status_code=status.HTTP_507_INSUFFICIENT_STORAGE,
            detail=(
                f"Insufficient disk space ({free_mb:.1f} MB free, "
                f"need at least {min_free_mb} MB)."
            ),
        )


async def save_validated_upload(
    file: UploadFile,
    dest_dir: Path,
    allowed_extensions: set[str],
    max_size_mb: int,
) -> tuple[Path, int]:
    """Stream an upload to disk while enforcing extension, non-empty, and size limits."""
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed_extensions:
        allowed_str = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext or 'unknown'}'. Allowed: {allowed_str}.",
        )

    check_disk_space(dest_dir, min_free_mb=max(100, max_size_mb))
    unique_name = make_unique_filename(file.filename or f"media{ext}", ext)
    dest_path = resolve_safe_path(dest_dir, unique_name)

    max_bytes = max_size_mb * 1024 * 1024
    total_bytes = 0
    chunk_size = 1024 * 1024

    try:
        with dest_path.open("wb") as out_fp:
            while True:
                chunk = await file.read(chunk_size)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {max_size_mb} MB.",
                    )
                out_fp.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )
        return dest_path, total_bytes
    except Exception:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
