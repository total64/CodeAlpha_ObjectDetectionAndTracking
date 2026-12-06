"""Analytics endpoints backed by real SQLite processing records."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.database.session import get_db
from backend.app.services.analytics.analytics_service import build_analytics

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("")
def get_analytics(
    days: int | None = Query(None, ge=1, le=3650),
    job_id: str | None = Query(None),
    db: Session = Depends(get_db),
) -> dict:
    """Return real aggregated detection, tracking, and performance analytics."""
    return build_analytics(db, days=days, job_id=job_id)
