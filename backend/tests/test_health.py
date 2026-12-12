"""Tests for Phase 2 project foundation and health endpoint."""


def test_root_endpoint(client):
    res = client.get("/")
    assert res.status_code == 200
    data = res.json()
    assert data["health"] == "/api/v1/health"


def test_health_endpoint(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database_connected"] is True
    assert data["inference_device"] == "cpu"
    assert data["model"]["name"] == "yolo26n.pt"
    assert data["model"]["exists"] is True
    assert "resources" in data
    assert "logs" in data
