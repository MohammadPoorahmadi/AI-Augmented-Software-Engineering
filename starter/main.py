"""Recipe Box — starter app for Week 7.

A tiny FastAPI service for recipes and tags, with a static frontend. Use it as the
playground for concurrent multi-agent work and a generator-critic loop.

Run:
    pip install -r requirements.txt
    uvicorn main:app --reload
    # open http://localhost:8000/
Test:
    pytest
"""
import json
import math
import re
import sqlite3
from contextlib import closing
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

BASE = Path(__file__).parent
DB_PATH = BASE / "recipes.db"

app = FastAPI(title="Recipe Box")


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with closing(get_db()) as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS recipes (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                title       TEXT NOT NULL,
                ingredients TEXT NOT NULL,  -- JSON list of strings
                tags        TEXT NOT NULL   -- JSON list of strings
            )"""
        )
        conn.commit()


init_db()


class RecipeIn(BaseModel):
    title: str
    ingredients: list[str] = []
    tags: list[str] = []


def _row_to_recipe(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "title": row["title"],
        "ingredients": json.loads(row["ingredients"]),
        "tags": json.loads(row["tags"]),
    }


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html")


@app.post("/recipes")
def create_recipe(recipe: RecipeIn):
    with closing(get_db()) as conn:
        cur = conn.execute(
            "INSERT INTO recipes (title, ingredients, tags) VALUES (?, ?, ?)",
            (recipe.title, json.dumps(recipe.ingredients), json.dumps(recipe.tags)),
        )
        conn.commit()
        rid = cur.lastrowid
    return {"id": rid, **recipe.model_dump()}


@app.get("/recipes")
def list_recipes(tag: str | None = None):
    with closing(get_db()) as conn:
        rows = conn.execute("SELECT * FROM recipes ORDER BY id").fetchall()
    recipes = [_row_to_recipe(r) for r in rows]
    if tag is not None:
        needle = tag.lower()
        recipes = [r for r in recipes if any(t.lower() == needle for t in r["tags"])]
    return recipes


@app.get("/recipes/{recipe_id}")
def get_recipe(recipe_id: int):
    with closing(get_db()) as conn:
        row = conn.execute("SELECT * FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="unknown recipe")
    return _row_to_recipe(row)


_LEADING_QTY_RE = re.compile(r"^(?P<ws>\s*)(?P<num>\d+/\d+|\d+(?:\.\d+)?)(?P<rest>.*)$")


def _parse_quantity(raw: str) -> float | None:
    if "/" in raw:
        num_str, den_str = raw.split("/", 1)
        den = int(den_str)
        if den == 0:
            return None
        return int(num_str) / den
    return float(raw)


def _scale_ingredient(ingredient: str, factor: float) -> str:
    match = _LEADING_QTY_RE.match(ingredient)
    if match is None:
        return ingredient

    qty = _parse_quantity(match.group("num"))
    if qty is None:
        return ingredient

    scaled = round(qty * factor, 6)
    if scaled.is_integer():
        formatted = str(int(scaled))
    else:
        formatted = f"{scaled:.6f}".rstrip("0").rstrip(".")

    return f"{match.group('ws')}{formatted}{match.group('rest')}"


@app.get("/recipes/{recipe_id}/scaled")
def get_scaled_recipe(recipe_id: int, factor: float = 1.0):
    if not math.isfinite(factor) or factor <= 0:
        raise HTTPException(status_code=400, detail="factor must be a positive finite number")
    recipe = get_recipe(recipe_id)
    recipe["ingredients"] = [_scale_ingredient(item, factor) for item in recipe["ingredients"]]
    return recipe


@app.get("/shopping-list")
def get_shopping_list(ids: str = ""):
    raw_parts = [part.strip() for part in ids.split(",") if part.strip()]
    if not raw_parts:
        return {"ids": [], "ingredients": []}

    parsed_ids: list[int] = []
    for part in raw_parts:
        try:
            parsed_ids.append(int(part))
        except ValueError:
            raise HTTPException(status_code=400, detail=f"invalid recipe id: {part}")

    placeholders = ",".join("?" for _ in parsed_ids)
    with closing(get_db()) as conn:
        rows = conn.execute(
            f"SELECT id, ingredients FROM recipes WHERE id IN ({placeholders})",
            parsed_ids,
        ).fetchall()

    ingredients_by_id = {row["id"]: json.loads(row["ingredients"]) for row in rows}
    seen: set[str] = set()
    merged: list[str] = []
    for rid in parsed_ids:
        for item in ingredients_by_id.get(rid, []):
            key = item.lower()
            if key not in seen:
                seen.add(key)
                merged.append(item)

    return {"ids": parsed_ids, "ingredients": merged}
