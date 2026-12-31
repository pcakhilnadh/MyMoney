"""Logging meals to My Food.

Unlike money, a meal goes straight into the diary: it is tagged with the assistant's name, and the
app tells the user about it. The assistant reads any photo itself; only text and numbers come here.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.assistant.tools import caller
from app.entitlements import entitlements_for
from app.models import UserMealLog

# These foods are not from the catalogue.
FOOD_ID = "assistant"
# An assistant that got no answer tries again; the same meal is then not logged twice.
RETRY_WINDOW = timedelta(minutes=10)

Grams = Annotated[float | None, Field(ge=0, le=100_000, allow_inf_nan=False)]


class FoodItem(BaseModel):
    name: str = Field(description="Such as 'Chapati'", min_length=1, max_length=200)
    calories: float = Field(
        description="Required. Work out the kcal in the whole amount eaten, not per 100 g",
        ge=0,
        le=100_000,
        allow_inf_nan=False,
    )
    weight_g: float | None = Field(
        default=None,
        description="Grams eaten, if known or can be estimated",
        ge=0.001,
        le=100_000,
        allow_inf_nan=False,
    )
    protein_g: Grams = Field(default=None, description="In the whole amount eaten")
    carbs_g: Grams = Field(default=None, description="In the whole amount eaten")
    fat_g: Grams = Field(default=None, description="In the whole amount eaten")


def _rounded(value: float | None) -> float | None:
    return None if value is None else round(value, 3)


def _per_100g(value: float | None, weight: float | None) -> float | None:
    return None if value is None or not weight else round(value * 100 / weight, 3)


def _same(rows: list[UserMealLog], items: list[FoodItem]) -> bool:
    return sorted((row.food_name, float(row.calories)) for row in rows) == sorted(
        (item.name, round(item.calories, 3)) for item in items
    )


def log_meal(
    entry_date: Annotated[date, Field(description="The day it was eaten, where the user is")],
    meal: Literal["breakfast", "lunch", "snacks", "dinner"],
    items: Annotated[
        list[FoodItem], Field(description="Every food in the meal", min_length=1, max_length=50)
    ],
) -> dict:
    """Log what the user ate to their food diary, from their words or a photo you looked at.

    Counts at once, without a review. Send one item per food, all in one call. Never send the photo.
    """
    for item in items:
        item.name = " ".join(item.name.split())
        if not item.name:
            raise ToolError("Every food needs a name")
    now = datetime.now(timezone.utc)
    # The day starts first at UTC+14.
    if entry_date > (now + timedelta(hours=14)).date():
        raise ToolError("That day is still to come: log only what was eaten")
    answer = {
        "date": entry_date.isoformat(),
        "meal": meal,
        "foods": len(items),
        "calories": round(sum(item.calories for item in items)),
    }
    with caller() as (db, user, assistant):
        if "food" not in entitlements_for(db, user.role):
            raise ToolError("This account does not include My Food")
        recent = db.scalars(
            select(UserMealLog).where(
                UserMealLog.user_id == user.id,
                UserMealLog.added_by == assistant,
                UserMealLog.entry_date == entry_date,
                UserMealLog.meal == meal,
                UserMealLog.status == "active",
                UserMealLog.created_at > now - RETRY_WINDOW,
            )
        ).all()
        # One call gives all its foods the same time.
        calls: dict[datetime, list[UserMealLog]] = {}
        for row in recent:
            calls.setdefault(row.created_at, []).append(row)
        if any(_same(rows, items) for rows in calls.values()):
            return {"status": "already_logged", **answer}
        db.add_all(
            UserMealLog(
                user_id=user.id,
                entry_date=entry_date,
                meal=meal,
                food_id=FOOD_ID,
                food_name=item.name,
                weight_g=_rounded(item.weight_g),
                calories=_rounded(item.calories),
                protein=_rounded(item.protein_g),
                carbs=_rounded(item.carbs_g),
                fat=_rounded(item.fat_g),
                calories_100g=_per_100g(item.calories, item.weight_g),
                protein_100g=_per_100g(item.protein_g, item.weight_g),
                carbs_100g=_per_100g(item.carbs_g, item.weight_g),
                fat_100g=_per_100g(item.fat_g, item.weight_g),
                added_by=assistant,
                created_at=now,
                updated_at=now,
            )
            for item in items
        )
        db.commit()
    return {"status": "logged", **answer}


def register(server: FastMCP) -> None:
    title = "Log a meal"
    server.tool(
        log_meal,
        title=title,
        annotations={
            "title": title,
            "readOnlyHint": False,
            "destructiveHint": False,
            "openWorldHint": False,
        },
    )
