"""Reports people can download."""

from datetime import date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Profile
from app.reports.budget import Period, build_budget_report
from app.reports.pdf import render_budget_report

router = APIRouter(
    prefix="/money/reports", tags=["reports"], dependencies=[Depends(get_current_user)]
)

MAX_DAYS = 366


class BudgetReportIn(BaseModel):
    period: Period
    start: date
    end: date
    # Which local day a transaction falls on depends on where the user is.
    timezone: str = Field(max_length=64)
    # Names are never stored on the profile, so the app sends the one it shows.
    name: str | None = Field(default=None, max_length=120)


def _check_dates(body: BudgetReportIn) -> None:
    start, end = body.start, body.end
    if start > end:
        raise HTTPException(422, "The From date must be before the To date")
    if (end - start).days >= MAX_DAYS:
        raise HTTPException(422, "Choose a period of up to one year")
    months = (end.year - start.year) * 12 + end.month - start.month + 1
    valid = {
        "year": (start.month, start.day) == (1, 1) and start.year == end.year,
        "month": start.day == 1 and months == 1,
        "quarter": start.day == 1 and months == 3,
        "custom": True,
    }[body.period]
    if not valid:
        raise HTTPException(422, "The dates do not match the chosen period")


# POST, so the name and dates stay out of URLs and logs.
@router.post("/budget", response_class=Response)
def budget_report(
    body: BudgetReportIn,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    _check_dates(body)
    try:
        tz = ZoneInfo(body.timezone)
    except (ZoneInfoNotFoundError, ValueError, OSError) as exc:
        raise HTTPException(422, "Unknown time zone") from exc
    report = build_budget_report(db, user, body.period, body.start, body.end, tz)
    pdf = render_budget_report(
        report, user.preferred_currency, body.name, datetime.now(tz).date()
    )
    return Response(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="budget-report.pdf"',
            "Cache-Control": "no-store",
        },
    )
