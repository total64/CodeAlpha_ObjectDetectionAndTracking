"""Application configuration and directory management."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or defaults."""

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Object Detection and Tracking System"
    app_version: str = "1.0.0"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    models_dir: str = "models"
    default_model_name: str = "yolo26n.pt"
    data_dir: str = "data"
    database_url: str = ""

    inference_device: str = "cpu"
    default_confidence: float = 0.25
    default_image_size: int = 640
    default_output_video_format: str = "mp4"
    max_upload_image_mb: int = 25
    max_upload_video_mb: int = 300
    max_video_resolution_width: int = 1280

    @property
    def root_path(self) -> Path:
        return PROJECT_ROOT

    @property
    def models_path(self) -> Path:
        p = Path(self.models_dir)
        return p if p.is_absolute() else PROJECT_ROOT / p

    @property
    def data_path(self) -> Path:
        p = Path(self.data_dir)
        return p if p.is_absolute() else PROJECT_ROOT / p

    @property
    def uploads_path(self) -> Path:
        return self.data_path / "uploads"

    @property
    def outputs_path(self) -> Path:
        return self.data_path / "outputs"

    @property
    def temp_path(self) -> Path:
        return self.data_path / "temp"

    @property
    def database_dir(self) -> Path:
        return self.data_path / "database"

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            if self.database_url.startswith("sqlite:///") and not Path(
                self.database_url.replace("sqlite:///", "", 1)
            ).is_absolute():
                rel = self.database_url.replace("sqlite:///", "", 1)
                return f"sqlite:///{(PROJECT_ROOT / rel).as_posix()}"
            return self.database_url
        return f"sqlite:///{(self.database_dir / 'app.db').as_posix()}"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def ensure_directories(self) -> None:
        """Create required runtime directories if missing."""
        for directory in (
            self.models_path,
            self.uploads_path,
            self.outputs_path,
            self.outputs_path / "images",
            self.outputs_path / "videos",
            self.outputs_path / "reports",
            self.temp_path,
            self.database_dir,
        ):
            directory.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_directories()
    return settings
