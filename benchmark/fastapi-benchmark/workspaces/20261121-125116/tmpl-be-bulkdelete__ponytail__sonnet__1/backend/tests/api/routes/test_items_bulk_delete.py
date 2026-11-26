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
    a, b = create_random_item(db), create_random_item(db)
    ids = [str(a.id), str(b.id), str(a.id)]  # duplicate id is tolerated
    response = client.post(URL, headers=superuser_token_headers, json=ids)
    assert response.status_code == 200
    assert response.json()["message"] == "2 items deleted successfully"
    db.expire_all()
    assert db.get(Item, a.id) is None
    assert db.get(Item, b.id) is None


def test_bulk_delete_items_not_found_deletes_nothing(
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
    response = client.post(URL, headers=normal_user_token_headers, json=[str(item.id)])
    assert response.status_code == 403
    db.expire_all()
    assert db.get(Item, item.id) is not None
