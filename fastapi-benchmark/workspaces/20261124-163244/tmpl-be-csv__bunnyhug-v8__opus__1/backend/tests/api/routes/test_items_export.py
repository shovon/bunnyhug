import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.api.routes.items_csv import CSV_HEADER, items_to_csv
from app.core.config import settings
from app.models import ItemPublic
from tests.utils.item import create_random_item


def test_items_to_csv_round_trips_and_neutralizes_formulas() -> None:
    item = ItemPublic(
        id=uuid.uuid4(),
        owner_id=uuid.uuid4(),
        title='=HYPERLINK("x"), "quoted"\nnewline',
        description=None,
        created_at=datetime(2026, 1, 2, tzinfo=timezone.utc),
    )
    rows = list(csv.reader(io.StringIO(items_to_csv([item]))))
    assert rows == [
        list(CSV_HEADER),
        [
            str(item.id),
            "'" + item.title,
            "",
            "2026-01-02T00:00:00+00:00",
        ],
    ]


def test_export_items_csv_only_includes_current_users_items(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    other_item = create_random_item(db)
    created = client.post(
        f"{settings.API_V1_STR}/items/",
        headers=normal_user_token_headers,
        json={"title": "Mine", "description": "export me"},
    ).json()

    response = client.get(
        f"{settings.API_V1_STR}/items/export", headers=normal_user_token_headers
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    ids = {row["id"] for row in csv.DictReader(io.StringIO(response.text))}
    assert created["id"] in ids
    assert str(other_item.id) not in ids
