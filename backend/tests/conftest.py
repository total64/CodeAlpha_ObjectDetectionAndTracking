"""Shared pytest fixtures for backend unit and API tests."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.database.session import reset_engine_for_tests
from backend.app.main import create_app


@pytest.fixture()
def client(tmp_path: Path):
    """Provide a FastAPI TestClient backed by an isolated temporary SQLite DB."""
    db_file = tmp_path / "test_app.db"
    reset_engine_for_tests(f"sqlite:///{db_file.as_posix()}")
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
