import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.models import Item
from tests.utils.item import create_random_item


def test_create_item(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    data = {"title": "Foo", "description": "Fighters"}
    response = client.post(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json=data,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["title"] == data["title"]
    assert content["description"] == data["description"]
    assert "id" in content
    assert "owner_id" in content


def test_read_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.get(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["title"] == item.title
    assert content["description"] == item.description
    assert content["id"] == str(item.id)
    assert content["owner_id"] == str(item.owner_id)


def test_read_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/items/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 404
    content = response.json()
    assert content["detail"] == "Item not found"


def test_read_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.get(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=normal_user_token_headers,
    )
    assert response.status_code == 403
    content = response.json()
    assert content["detail"] == "Not enough permissions"


def test_read_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    create_random_item(db)
    create_random_item(db)
    response = client.get(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert len(content["data"]) >= 2


def test_update_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    data = {"title": "Updated title", "description": "Updated description"}
    response = client.put(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=superuser_token_headers,
        json=data,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["title"] == data["title"]
    assert content["description"] == data["description"]
    assert content["id"] == str(item.id)
    assert content["owner_id"] == str(item.owner_id)


def test_update_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    data = {"title": "Updated title", "description": "Updated description"}
    response = client.put(
        f"{settings.API_V1_STR}/items/{uuid.uuid4()}",
        headers=superuser_token_headers,
        json=data,
    )
    assert response.status_code == 404
    content = response.json()
    assert content["detail"] == "Item not found"


def test_update_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    data = {"title": "Updated title", "description": "Updated description"}
    response = client.put(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=normal_user_token_headers,
        json=data,
    )
    assert response.status_code == 403
    content = response.json()
    assert content["detail"] == "Not enough permissions"


def test_delete_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.delete(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["message"] == "Item deleted successfully"


def test_delete_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.delete(
        f"{settings.API_V1_STR}/items/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 404
    content = response.json()
    assert content["detail"] == "Item not found"


def test_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    items = [create_random_item(db) for _ in range(3)]
    ids = [str(item.id) for item in items]
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": ids},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "3 items deleted successfully"
    db.expire_all()
    for item in items:
        assert db.get(Item, item.id) is None


def test_delete_items_duplicate_ids(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(item.id)]},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "1 item deleted successfully"
    db.expire_all()
    assert db.get(Item, item.id) is None


def test_delete_items_own_items_normal_user(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    ids = []
    for _ in range(2):
        response = client.post(
            f"{settings.API_V1_STR}/items/",
            headers=normal_user_token_headers,
            json={"title": "Mine"},
        )
        assert response.status_code == 200
        ids.append(response.json()["id"])
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=normal_user_token_headers,
        json={"ids": ids},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "2 items deleted successfully"
    db.expire_all()
    for id in ids:
        assert db.get(Item, uuid.UUID(id)) is None


def test_delete_items_not_found(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(uuid.uuid4())]},
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Item not found"
    # Nothing is deleted when any item is missing
    db.expire_all()
    assert db.get(Item, item.id) is not None


def test_delete_items_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/items/",
        headers=normal_user_token_headers,
        json={"title": "Mine"},
    )
    assert response.status_code == 200
    own_id = response.json()["id"]
    other_item = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=normal_user_token_headers,
        json={"ids": [own_id, str(other_item.id)]},
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"
    # Nothing is deleted when any item is forbidden
    db.expire_all()
    assert db.get(Item, uuid.UUID(own_id)) is not None
    assert db.get(Item, other_item.id) is not None


def test_delete_items_empty_list(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": []},
    )
    assert response.status_code == 422


def test_delete_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.delete(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=normal_user_token_headers,
    )
    assert response.status_code == 403
    content = response.json()
    assert content["detail"] == "Not enough permissions"
