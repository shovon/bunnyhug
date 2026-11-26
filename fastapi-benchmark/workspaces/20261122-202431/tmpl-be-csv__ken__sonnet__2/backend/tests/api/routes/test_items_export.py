import csv
import io

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item

URL = f"{settings.API_V1_STR}/items/export.csv"


def test_export_items_csv(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    other = create_random_item(db)  # owned by someone else
    for title in ("plain", '=HYPERLINK("x")'):
        r = client.post(
            f"{settings.API_V1_STR}/items/",
            headers=normal_user_token_headers,
            json={"title": title, "description": "a,b\nc"},
        )
        assert r.status_code == 200

    r = client.get(URL, headers=normal_user_token_headers)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    rows = list(csv.reader(io.StringIO(r.text)))
    assert rows[0] == ["id", "title", "description", "created_at"]
    titles = {row[1] for row in rows[1:]}
    assert titles == {"plain", "'=HYPERLINK(\"x\")"}
    assert str(other.id) not in r.text
    assert all(row[2] == "a,b\nc" for row in rows[1:])  # quoting round-trips


def test_export_items_csv_requires_auth(client: TestClient) -> None:
    assert client.get(URL).status_code in (401, 403)
