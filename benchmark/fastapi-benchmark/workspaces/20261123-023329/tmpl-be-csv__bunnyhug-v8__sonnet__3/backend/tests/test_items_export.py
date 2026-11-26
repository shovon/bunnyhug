import csv
import io

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.items_export import items_to_csv
from app.models import Item
from tests.utils.item import create_random_item


def test_csv_rule_escapes_formulas() -> None:
    import uuid

    item = Item(id=uuid.uuid4(), title="=1+1", description="a,b", owner_id=uuid.uuid4())
    rows = list(csv.reader(io.StringIO(items_to_csv([item]))))
    assert rows[1][1] == "'=1+1"
    assert rows[1][2] == "a,b"


def test_export_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    other = create_random_item(db)  # owned by someone else: must be excluded
    client.post(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"title": "mine-export", "description": "d"},
    )
    response = client.get(
        f"{settings.API_V1_STR}/items/export", headers=superuser_token_headers
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "mine-export" in response.text
    assert other.title not in response.text
