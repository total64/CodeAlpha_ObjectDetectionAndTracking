"""Structured application logging with in-memory ring buffer for RT-LOG telemetry."""

import logging
from collections import deque
from datetime import UTC, datetime
from threading import Lock
from typing import TypedDict


class LogEntry(TypedDict):
    timestamp: str
    level: str
    logger: str
    message: str


class RingBufferHandler(logging.Handler):
    """Thread-safe ring buffer capturing recent backend logs for real-time telemetry."""

    def __init__(self, maxlen: int = 100) -> None:
        super().__init__()
        self._buffer: deque[LogEntry] = deque(maxlen=maxlen)
        self._lock = Lock()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            entry: LogEntry = {
                "timestamp": datetime.now(UTC).strftime("%H:%M:%S"),
                "level": record.levelname,
                "logger": record.name.split(".")[-1],
                "message": self.format(record),
            }
            with self._lock:
                self._buffer.append(entry)
        except Exception:
            self.handleError(record)

    def recent(self, limit: int = 30) -> list[LogEntry]:
        with self._lock:
            items = list(self._buffer)
        return items[-limit:]


_ring_handler = RingBufferHandler(maxlen=150)


def setup_logging(level: int = logging.INFO) -> None:
    """Configure root and application loggers once."""
    root = logging.getLogger("vision_app")
    if root.handlers:
        return

    root.setLevel(level)
    formatter = logging.Formatter("%(message)s")
    _ring_handler.setFormatter(formatter)

    console = logging.StreamHandler()
    console.setFormatter(
        logging.Formatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
    )

    root.addHandler(console)
    root.addHandler(_ring_handler)


def get_logger(name: str) -> logging.Logger:
    setup_logging()
    return logging.getLogger(f"vision_app.{name}")


def get_recent_logs(limit: int = 30) -> list[LogEntry]:
    return _ring_handler.recent(limit=limit)
