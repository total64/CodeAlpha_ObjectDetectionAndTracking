"""Processing history, job status, cancellation, and safe deletion endpoints."""

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.api.common import serialize_job_detail, serialize_job_summary
from backend.app.core.config import get_settings
from backend.app.database.session import get_db
from backend.app.models.db_models import ProcessingJob
from backend.app.schemas.api_schemas import JobDetailResponse, JobSummaryResponse
from backend.app.services.processing.job_manager import job_manager

router = APIRouter(prefix="/jobs", tags=["jobs"])


def _safe_unlink(file_path_str: str | None, db: Session) -> None:
    if not file_path_str:
        return
    cfg = get_settings()
    try:
        candidate = Path(file_path_str).resolve()
        allowed_roots = [cfg.data_path.resolve(), (cfg.root_path / "outputs").resolve()]
        from backend.app.services.storage.settings_service import (
            get_or_create_settings,
            resolve_output_dir,
        )

        app_settings = get_or_create_settings(db)
        allowed_roots.append(resolve_output_dir(app_settings.output_directory).resolve())
        if (
            any(root in candidate.parents for root in allowed_roots)
            and candidate.exists()
            and candidate.is_file()
        ):
            candidate.unlink(missing_ok=True)
    except OSError:
        pass


@router.get("", response_model=list[JobSummaryResponse])
def list_jobs(
    media_type: str | None = Query(None),
    processing_type: str | None = Query(None),
    job_status: str | None = Query(None, alias="status"),
    search: str | None = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """List processing jobs ordered newest-first with optional filters."""
    stmt = select(ProcessingJob).order_by(ProcessingJob.created_at.desc())
    if media_type:
        stmt = stmt.where(ProcessingJob.media_type == media_type)
    if processing_type:
        stmt = stmt.where(ProcessingJob.processing_type == processing_type)
    if job_status:
        stmt = stmt.where(ProcessingJob.status == job_status)
    if search:
        stmt = stmt.where(ProcessingJob.input_filename.ilike(f"%{search.strip()}%"))

    rows = db.scalars(stmt.offset(offset).limit(limit)).all()
    return [serialize_job_summary(row) for row in rows]


@router.get("/{job_id}", response_model=JobDetailResponse)
def get_job_detail(job_id: str, db: Session = Depends(get_db)):
    """Return full details, detections, and track summaries for a job."""
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    return serialize_job_detail(job)


@router.post("/{job_id}/cancel", response_model=JobSummaryResponse)
def cancel_job(job_id: str, db: Session = Depends(get_db)):
    """Request cancellation for a queued or active job."""
    ok = job_manager.cancel_job(job_id, db)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    job = db.get(ProcessingJob, job_id)
    assert job is not None
    return serialize_job_summary(job)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: str, db: Session = Depends(get_db)):
    """Delete a job record and safely remove its associated disk files inside data/."""
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    if job.status in {"queued", "processing"}:
        job_manager.cancel_job(job_id, db)

    _safe_unlink(job.input_path, db)
    _safe_unlink(job.output_media_path, db)
    _safe_unlink(job.output_json_path, db)
    _safe_unlink(job.output_csv_path, db)

    db.delete(job)
    db.commit()
