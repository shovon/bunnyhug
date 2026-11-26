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
    items = [create_random_item(db) for _ in range(3)]
    ids = [item.id for item in items]
    response = client.post(
        URL, headers=superuser_token_headers, json={"ids": [str(i) for i in ids]}
    )
    assert response.status_code == 200
    assert response.json()["message"] == "3 items deleted successfully"
    db.expire_all()
    assert all(db.get(Item, i) is None for i in ids)


def test_bulk_delete_items_duplicate_ids(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        URL,
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(item.id)]},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "1 items deleted successfully"


def test_bulk_delete_items_not_found_deletes_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    item_id = item.id
    response = client.post(
        URL,
        headers=superuser_token_headers,
        json={"ids": [str(item_id), str(uuid.uuid4())]},
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Item not found"
    db.expire_all()
    assert db.get(Item, item_id) is not None


def test_bulk_delete_items_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    item_id = item.id
    response = client.post(
        URL, headers=normal_user_token_headers, json={"ids": [str(item_id)]}
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"
    db.expire_all()
    assert db.get(Item, item_id) is not None


def test_bulk_delete_items_empty_list(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.post(URL, headers=superuser_token_headers, json={"ids": []})
    assert response.status_code == 422
