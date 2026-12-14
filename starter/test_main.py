from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_create_and_get_recipe():
    r = client.post(
        "/recipes",
        json={"title": "Pancakes", "ingredients": ["flour", "milk"], "tags": ["breakfast"]},
    )
    assert r.status_code == 200
    rid = r.json()["id"]
    r2 = client.get(f"/recipes/{rid}")
    assert r2.status_code == 200
    assert r2.json()["title"] == "Pancakes"
    assert r2.json()["tags"] == ["breakfast"]


def test_list_recipes():
    client.post("/recipes", json={"title": "Toast"})
    r = client.get("/recipes")
    assert r.status_code == 200
    assert any(rec["title"] == "Toast" for rec in r.json())


def test_list_recipes_filter_by_tag():
    client.post(
        "/recipes",
        json={"title": "Oatmeal", "ingredients": ["oats", "water"], "tags": ["Breakfast", "Quick"]},
    )
    client.post(
        "/recipes",
        json={"title": "Pasta", "ingredients": ["pasta", "sauce"], "tags": ["dinner"]},
    )

    # Case-insensitive match
    r = client.get("/recipes", params={"tag": "breakfast"})
    assert r.status_code == 200
    titles = [rec["title"] for rec in r.json()]
    assert "Oatmeal" in titles
    assert "Pasta" not in titles
    assert all(any(t.lower() == "breakfast" for t in rec["tags"]) for rec in r.json())

    # Unfiltered listing still returns both
    r_all = client.get("/recipes")
    assert r_all.status_code == 200
    all_titles = [rec["title"] for rec in r_all.json()]
    assert "Oatmeal" in all_titles
    assert "Pasta" in all_titles


def test_list_recipes_filter_no_match():
    r = client.get("/recipes", params={"tag": "nonexistent-tag-xyz"})
    assert r.status_code == 200
    assert r.json() == []


def test_unknown_recipe_404():
    r = client.get("/recipes/99999")
    assert r.status_code == 404


def test_shopping_list_merge_and_deduplicate():
    r1 = client.post(
        "/recipes",
        json={"title": "Waffles", "ingredients": ["Flour", "Milk", "Eggs"]},
    )
    r2 = client.post(
        "/recipes",
        json={"title": "Omelette", "ingredients": ["eggs", "Cheese", "MILK", "Salt"]},
    )
    id1 = r1.json()["id"]
    id2 = r2.json()["id"]

    res = client.get(f"/shopping-list?ids={id1},{id2}")
    assert res.status_code == 200
    assert res.json() == {
        "ids": [id1, id2],
        "ingredients": ["Flour", "Milk", "Eggs", "Cheese", "Salt"],
    }


def test_shopping_list_empty_and_unknown_ids():
    res_empty = client.get("/shopping-list?ids=")
    assert res_empty.status_code == 200
    assert res_empty.json() == {"ids": [], "ingredients": []}

    res_omitted = client.get("/shopping-list")
    assert res_omitted.status_code == 200
    assert res_omitted.json() == {"ids": [], "ingredients": []}

    res_unknown = client.get("/shopping-list?ids=99998,99999")
    assert res_unknown.status_code == 200
    assert res_unknown.json() == {"ids": [99998, 99999], "ingredients": []}


def test_shopping_list_invalid_ids_400():
    res = client.get("/shopping-list?ids=1,abc,2")
    assert res.status_code == 400


def test_get_scaled_recipe():
    r = client.post(
        "/recipes",
        json={
            "title": "Bread",
            "ingredients": ["200 g flour", "200g sugar", "1.5 tsp salt", "water"],
            "tags": ["baking"],
        },
    )
    assert r.status_code == 200
    rid = r.json()["id"]

    res = client.get(f"/recipes/{rid}/scaled?factor=2")
    assert res.status_code == 200
    assert res.json()["ingredients"] == ["400 g flour", "400g sugar", "3 tsp salt", "water"]


def test_get_scaled_recipe_404():
    res = client.get("/recipes/99999/scaled?factor=2")
    assert res.status_code == 404


def test_get_scaled_recipe_invalid_factor():
    r = client.post("/recipes", json={"title": "Toast", "ingredients": ["2 slices bread"]})
    rid = r.json()["id"]

    for bad_factor in ("0", "-2", "nan", "inf", "-inf"):
        res = client.get(f"/recipes/{rid}/scaled?factor={bad_factor}")
        assert res.status_code == 400


def test_get_scaled_recipe_edge_cases():
    r = client.post(
        "/recipes",
        json={
            "title": "Punch",
            "ingredients": [
                "2 cans 7-Up",
                "1/2 cup sugar",
                "  200 g flour",
                "1/0 pinch magic",
            ],
        },
    )
    assert r.status_code == 200
    rid = r.json()["id"]

    res = client.get(f"/recipes/{rid}/scaled?factor=2")
    assert res.status_code == 200
    assert res.json()["ingredients"] == [
        "4 cans 7-Up",
        "1 cup sugar",
        "  400 g flour",
        "1/0 pinch magic",
    ]
