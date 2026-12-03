"""Singleton YOLO26n model loader, validation, and CPU inference manager."""

from pathlib import Path
from threading import RLock
from typing import Any

from ultralytics import YOLO

from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_logger
from backend.app.core.security import resolve_safe_path

logger = get_logger("model_service")


class ModelLoadError(RuntimeError):
    """Raised when a model file is missing, invalid, or incompatible."""


class ModelService:
    """Manages a single loaded YOLO detection model in memory for CPU inference."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._model: YOLO | None = None
        self._model_name: str = ""
        self._model_path: Path | None = None
        self._device: str = get_settings().inference_device
        self._classes: dict[int, str] = {}
        self._architecture: str = "YOLO"
        self._load_error: str | None = None

    def load_default_model(self) -> None:
        """Load the configured default model if not already loaded."""
        settings = get_settings()
        with self._lock:
            if self._model is not None and self._model_name == settings.default_model_name:
                return
            self.load_model(settings.default_model_name)

    def load_model(self, model_filename: str) -> dict[str, Any]:
        """Validate and load a compatible .pt model from the models directory."""
        settings = get_settings()
        if not model_filename.lower().endswith(".pt"):
            raise ModelLoadError("Only PyTorch (.pt) YOLO weights are supported.")

        try:
            candidate = resolve_safe_path(settings.models_path, model_filename)
        except Exception as exc:
            raise ModelLoadError(f"Invalid model path '{model_filename}'.") from exc

        if not candidate.exists() or not candidate.is_file():
            msg = f"Model weights not found at {candidate.name} inside models directory."
            self._load_error = msg
            raise ModelLoadError(msg)

        with self._lock:
            if self._model is not None and self._model_path == candidate:
                return self.get_status()

            try:
                loaded = YOLO(str(candidate))
                task = getattr(loaded, "task", "detect")
                if task != "detect":
                    raise ModelLoadError(
                        f"Incompatible model task '{task}'. Expected 'detect'."
                    )
                raw_names = getattr(loaded, "names", None) or {}
                if not isinstance(raw_names, dict) or not raw_names:
                    raise ModelLoadError("Model does not expose class names.")

                self._model = loaded
                self._model_name = candidate.name
                self._model_path = candidate
                self._device = settings.inference_device
                self._classes = {int(k): str(v) for k, v in raw_names.items()}
                arch = type(loaded.model).__name__ if hasattr(loaded, "model") else "YOLO"
                self._architecture = arch
                self._load_error = None
                logger.info(
                    "MODEL LOADED: %s (%s, %d CLASSES, DEVICE=%s)",
                    self._model_name,
                    self._architecture,
                    len(self._classes),
                    self._device.upper(),
                )
                return self.get_status()
            except ModelLoadError:
                raise
            except Exception as exc:
                self._load_error = f"Failed to load model '{candidate.name}': {exc}"
                logger.error(self._load_error)
                raise ModelLoadError(self._load_error) from exc

    def ensure_loaded(self) -> YOLO:
        """Return loaded YOLO model instance, loading default if needed."""
        with self._lock:
            if self._model is None:
                self.load_default_model()
            assert self._model is not None
            return self._model

    def get_classes(self) -> list[dict[str, Any]]:
        """Return supported classes sorted by class ID."""
        with self._lock:
            if self._model is None:
                try:
                    self.load_default_model()
                except ModelLoadError:
                    return []
            return [{"id": cid, "name": name} for cid, name in sorted(self._classes.items())]

    def list_available_models(self) -> list[dict[str, Any]]:
        """List .pt model files available in the local models directory."""
        settings = get_settings()
        models_dir = settings.models_path
        if not models_dir.exists():
            return []
        items = []
        for path in sorted(models_dir.glob("*.pt")):
            stat = path.stat()
            items.append(
                {
                    "name": path.name,
                    "size_mb": round(stat.st_size / (1024 * 1024), 2),
                    "active": self._model_path == path.resolve(),
                }
            )
        return items

    def get_status(self) -> dict[str, Any]:
        """Return current model metadata, file size, classes count, and load status."""
        settings = get_settings()
        active_path = self._model_path or (settings.models_path / settings.default_model_name)
        size_mb = (
            round(active_path.stat().st_size / (1024 * 1024), 2)
            if active_path.exists()
            else 0.0
        )
        return {
            "name": self._model_name or settings.default_model_name,
            "architecture": self._architecture,
            "file_location": f"{settings.models_dir}/{active_path.name}",
            "size_mb": size_mb,
            "loaded": self._model is not None,
            "load_error": self._load_error,
            "device": self._device,
            "class_count": len(self._classes),
            "classes": [
                {"id": cid, "name": name} for cid, name in sorted(self._classes.items())
            ],
            "available_models": self.list_available_models(),
        }

    def predict_image(
        self,
        image,
        conf: float = 0.25,
        imgsz: int = 640,
        classes: list[int] | None = None,
    ):
        """Run CPU object detection on a single image ndarray."""
        model = self.ensure_loaded()
        with self._lock:
            kwargs: dict[str, Any] = {
                "source": image,
                "conf": conf,
                "imgsz": imgsz,
                "device": self._device,
                "verbose": False,
            }
            if classes:
                kwargs["classes"] = classes
            return model.predict(**kwargs)

    def reset_tracker(self) -> None:
        """Reset Ultralytics predictor tracker state before starting a new tracking video."""
        with self._lock:
            if self._model is not None and getattr(self._model, "predictor", None) is not None:
                trackers = getattr(self._model.predictor, "trackers", None)
                if trackers:
                    for tracker in trackers:
                        if hasattr(tracker, "reset"):
                            tracker.reset()

    def track_frame(
        self,
        frame,
        conf: float = 0.25,
        imgsz: int = 640,
        classes: list[int] | None = None,
        tracker_cfg: str = "bytetrack.yaml",
    ):
        """Run sequential multi-object tracking on one video frame with persistent state."""
        model = self.ensure_loaded()
        with self._lock:
            kwargs: dict[str, Any] = {
                "source": frame,
                "conf": conf,
                "imgsz": imgsz,
                "device": self._device,
                "tracker": tracker_cfg,
                "persist": True,
                "verbose": False,
            }
            if classes:
                kwargs["classes"] = classes
            return model.track(**kwargs)


model_service = ModelService()
