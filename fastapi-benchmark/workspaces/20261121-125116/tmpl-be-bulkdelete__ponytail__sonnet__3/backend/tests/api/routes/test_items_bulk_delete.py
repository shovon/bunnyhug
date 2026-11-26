import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.models import Item
from tests.utils.item import create_random_item

URL = f"{settings.API_V1_STR}/items/bulk-delete"


def test_bulk_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    ids = [create_random_item(db).id for _ in range(2)]
    response = client.post(
        URL, headers=superuser_token_headers, json=[str(i) for i in ids + ids[:1]]
    )
    assert response.status_code == 200
    assert response.json()["message"] == "2 items deleted successfully"
    db.expire_all()
    assert all(db.get(Item, i) is None for i in ids)


def test_bulk_delete_items_one_missing_deletes_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        URL, headers=superuser_token_headers, json=[str(item.id), str(uuid.uuid4())]
    )
    assert response.status_code == 404
    db.expire_all()
    assert db.get(Item, item.id) is not None


def test_bulk_delete_items_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        URL, headers=normal_user_token_headers, json=[str(item.id)]
    )
    assert response.status_code == 403
    db.expire_all()
    assert db.get(Item, item.id) is not None
