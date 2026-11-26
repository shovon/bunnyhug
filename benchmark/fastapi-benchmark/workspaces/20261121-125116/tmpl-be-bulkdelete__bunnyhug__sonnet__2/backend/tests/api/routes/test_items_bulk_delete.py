import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.models import Item
from tests.utils.item import create_random_item

URL = f"{settings.API_V1_STR}/items/"


def _delete(client: TestClient, headers: dict[str, str], ids: list[uuid.UUID]):
    return client.request(
        "DELETE", URL, headers=headers, json={"ids": [str(i) for i in ids]}
    )


def test_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    a, b = create_random_item(db), create_random_item(db)
    ids = [a.id, b.id]
    response = _delete(client, superuser_token_headers, ids)
    assert response.status_code == 200
    assert response.json()["message"] == "2 items deleted successfully"
    db.expire_all()
    assert db.get(Item, ids[0]) is None
    assert db.get(Item, ids[1]) is None


def test_delete_items_duplicate_ids(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    a = create_random_item(db)
    response = _delete(client, superuser_token_headers, [a.id, a.id])
    assert response.status_code == 200
    assert response.json()["message"] == "1 items deleted successfully"


def test_delete_items_not_found_deletes_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    a = create_random_item(db)
    a_id = a.id
    response = _delete(client, superuser_token_headers, [a_id, uuid.uuid4()])
    assert response.status_code == 404
    assert response.json()["detail"] == "Item not found"
    db.expire_all()
    assert db.get(Item, a_id) is not None


def test_delete_items_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    a = create_random_item(db)
    a_id = a.id
    response = _delete(client, normal_user_token_headers, [a_id])
    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"
    db.expire_all()
    assert db.get(Item, a_id) is not None
