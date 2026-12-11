"""SQLAlchemy ORM models for jobs, detections, tracks, and settings."""

from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.database.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ProcessingJob(Base):
    """Represents an image or video detection/tracking processing job."""

    __tablename__ = "processing_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    input_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    input_path: Mapped[str] = mapped_column(String(512), nullable=False)
    media_type: Mapped[str] = mapped_column(String(16), nullable=False)  # image | video
    processing_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # image_detection | video_detection | video_tracking
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="queued"
    )  # queued | processing | completed | failed | cancelled

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Progress & performance
    total_frames: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    processed_frames: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    progress_percent: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    processing_fps: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Media metadata
    source_width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_fps: Mapped[float | None] = mapped_column(Float, nullable=True)
    source_duration_sec: Mapped[float | None] = mapped_column(Float, nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Aggregated metrics
    detection_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unique_tracked_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Outputs & configuration
    output_media_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    output_json_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    output_csv_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    config_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    summary_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    detections: Mapped[list["DetectionRecord"]] = relationship(
        back_populates="job", cascade="all, delete-orphan"
    )
    tracks: Mapped[list["TrackSummary"]] = relationship(
        back_populates="job", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_processing_jobs_status", "status"),
        Index("ix_processing_jobs_created_at", "created_at"),
        Index("ix_processing_jobs_media_type", "media_type"),
    )


class DetectionRecord(Base):
    """Per-class detection summary or individual detection record for a job."""

    __tablename__ = "detection_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("processing_jobs.id", ondelete="CASCADE"), nullable=False
    )
    frame_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    class_id: Mapped[int] = mapped_column(Integer, nullable=False)
    class_name: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_x1: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_y1: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_x2: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_y2: Mapped[float] = mapped_column(Float, nullable=False)
    track_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    job: Mapped["ProcessingJob"] = relationship(back_populates="detections")

    __table_args__ = (
        Index("ix_detection_records_job_id", "job_id"),
        Index("ix_detection_records_class_name", "class_name"),
    )


class TrackSummary(Base):
    """Aggregated multi-object track lifecycle record for a tracked video job."""

    __tablename__ = "track_summaries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("processing_jobs.id", ondelete="CASCADE"), nullable=False
    )
    track_id: Mapped[int] = mapped_column(Integer, nullable=False)
    class_id: Mapped[int] = mapped_column(Integer, nullable=False)
    class_name: Mapped[str] = mapped_column(String(64), nullable=False)
    first_frame: Mapped[int] = mapped_column(Integer, nullable=False)
    last_frame: Mapped[int] = mapped_column(Integer, nullable=False)
    first_time_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    last_time_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    observation_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    avg_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="completed"
    )  # active | lost | completed
    trail_length_px: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    job: Mapped["ProcessingJob"] = relationship(back_populates="tracks")

    __table_args__ = (
        Index("ix_track_summaries_job_id", "job_id"),
        Index("ix_track_summaries_track_id", "job_id", "track_id"),
    )


class AppSetting(Base):
    """Persisted application-level defaults and preferences."""

    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    default_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.25)
    default_image_size: Mapped[int] = mapped_column(Integer, nullable=False, default=640)
    output_directory: Mapped[str] = mapped_column(
        String(512), nullable=False, default="data/outputs"
    )
    output_video_format: Mapped[str] = mapped_column(String(16), nullable=False, default="mp4")
    auto_save: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    show_boxes: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    show_labels: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    show_trails: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    allow_overwrite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    default_tracker: Mapped[str] = mapped_column(String(32), nullable=False, default="bytetrack")
    default_track_buffer: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    default_match_thresh: Mapped[float] = mapped_column(Float, nullable=False, default=0.8)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
