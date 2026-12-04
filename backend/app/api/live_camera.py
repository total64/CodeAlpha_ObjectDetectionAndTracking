"""WebSocket and REST endpoints for real-time webcam object detection and tracking."""

import json
import uuid

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from starlette.concurrency import run_in_threadpool

from backend.app.core.logging_config import get_logger
from backend.app.services.tracking.live_camera_service import live_registry

router = APIRouter(prefix="/live", tags=["live-camera"])
logger = get_logger("live_camera_api")


@router.get("/status")
def get_live_status() -> dict:
    """Return active live webcam session count."""
    return {"active_sessions": live_registry.active_count()}


@router.post("/sessions/{session_id}/finalize")
def finalize_live_session(session_id: str, save: bool = True) -> dict:
    """Persist a live session summary and recorded videos into history & outputs."""
    session = live_registry.remove(session_id)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Live session not found or already closed.",
        )
    saved = session.finalize_and_save(save_to_history=save)
    return {"finalized": True, "saved": saved is not None, "summary": saved}


@router.websocket("/ws/{session_id}")
async def live_camera_websocket(websocket: WebSocket, session_id: str):
    """Stream webcam JPEG frames for CPU YOLO26n detection and persistent ByteTrack."""
    await websocket.accept()
    safe_id = session_id[:36] if session_id else uuid.uuid4().hex
    session = live_registry.get_or_create(safe_id)
    logger.info("WEBCAM SESSION CONNECTED: %s", safe_id[:8])

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break

            if "text" in message and message["text"] is not None:
                try:
                    data = json.loads(message["text"])
                except json.JSONDecodeError:
                    await websocket.send_json(
                        {"type": "error", "message": "Invalid JSON control payload."}
                    )
                    continue

                msg_type = data.get("type")
                if msg_type == "config":
                    session.update_config(data)
                    await websocket.send_json({"type": "config_ack", "mode": session.mode})
                elif msg_type == "reset_tracks":
                    session.reset_tracks()
                    await websocket.send_json({"type": "tracks_reset"})
                elif msg_type == "recording":
                    session.set_recording(
                        bool(data.get("enabled", False)),
                        str(data.get("output_format", "mp4")),
                    )
                    await websocket.send_json(
                        {
                            "type": "recording_ack",
                            "active": session.recording_enabled,
                            "recorded_frames": session.recorded_frames,
                        }
                    )
                elif msg_type == "finalize":
                    save_flag = bool(data.get("save", True))
                    saved = await run_in_threadpool(session.finalize_and_save, save_flag)
                    live_registry.remove(safe_id)
                    await websocket.send_json(
                        {"type": "session_finalized", "saved": saved is not None, "summary": saved}
                    )
                    break
                elif msg_type == "ping":
                    await websocket.send_json({"type": "pong"})

            elif "bytes" in message and message["bytes"] is not None:
                frame_bytes = message["bytes"]
                if len(frame_bytes) > 8 * 1024 * 1024:
                    await websocket.send_json(
                        {"type": "error", "message": "Frame exceeds 8 MB payload limit."}
                    )
                    continue
                try:
                    result = await run_in_threadpool(session.process_frame_bytes, frame_bytes)
                    await websocket.send_json(result)
                except Exception as exc:
                    await websocket.send_json(
                        {"type": "error", "message": f"Frame processing error: {exc}"}
                    )
    except WebSocketDisconnect:
        logger.info("WEBCAM SESSION DISCONNECTED: %s", safe_id[:8])
    finally:
        existing = live_registry.remove(safe_id)
        if existing is not None:
            # Save detection/tracking analytics whenever objects were detected or video recorded
            should_save = existing.total_detections > 0 or existing.recorded_frames > 0
            await run_in_threadpool(existing.finalize_and_save, should_save)
        logger.info("WEBCAM SESSION CLEANED UP: %s", safe_id[:8])
