"""Pydantic v2 schemas for API requests and responses."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ModelLoadRequest(BaseModel):
    model_name: str = Field(min_length=3, max_length=128)


class SettingsUpdateRequest(BaseModel):
    default_confidence: float = Field(ge=0.05, le=0.95)
    default_image_size: Literal[320, 480, 640, 800, 960]
    output_directory: str = Field(min_length=1, max_length=256)
    output_video_format: Literal["mp4", "avi"]
    auto_save: bool
    show_boxes: bool
    show_labels: bool
    show_trails: bool
    allow_overwrite: bool
    default_tracker: Literal["bytetrack"] = "bytetrack"
    default_track_buffer: int = Field(ge=1, le=120)
    default_match_thresh: float = Field(ge=0.1, le=0.99)


class SettingsResponse(BaseModel):
    default_confidence: float
    default_image_size: int
    output_directory: str
    output_video_format: str
    auto_save: bool
    show_boxes: bool
    show_labels: bool
    show_trails: bool
    allow_overwrite: bool
    default_tracker: str
    default_track_buffer: int
    default_match_thresh: float
    updated_at: datetime


class DetectionItemResponse(BaseModel):
    class_id: int
    class_name: str
    confidence: float
    bbox: list[float]
    track_id: int | None = None
    frame_index: int = 0


class TrackSummaryResponse(BaseModel):
    track_id: int
    class_id: int
    class_name: str
    first_frame: int
    last_frame: int
    first_time_sec: float
    last_time_sec: float
    duration_sec: float
    observation_count: int
    avg_confidence: float
    status: str
    trail_length_px: float


class JobSummaryResponse(BaseModel):
    id: str
    input_filename: str
    media_type: str
    processing_type: str
    status: str
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None
    duration_seconds: float | None = None
    total_frames: int
    processed_frames: int
    progress_percent: float
    processing_fps: float | None = None
    source_width: int | None = None
    source_height: int | None = None
    source_fps: float | None = None
    source_duration_sec: float | None = None
    file_size_bytes: int | None = None
    detection_count: int
    unique_tracked_count: int
    avg_confidence: float | None = None
    has_output_media: bool
    has_output_json: bool
    has_output_csv: bool
    error_message: str | None = None


class JobDetailResponse(JobSummaryResponse):
    config: dict[str, Any] = Field(default_factory=dict)
    summary: dict[str, Any] = Field(default_factory=dict)
    detections: list[DetectionItemResponse] = Field(default_factory=list)
    tracks: list[TrackSummaryResponse] = Field(default_factory=list)
    input_url: str | None = None
    output_media_url: str | None = None
    output_stream_url: str | None = None
