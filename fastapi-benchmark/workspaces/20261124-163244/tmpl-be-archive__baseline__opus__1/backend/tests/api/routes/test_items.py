import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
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


def test_new_item_is_not_archived(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"title": "Foo"},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["is_archived"] is False
    assert content["archived_at"] is None


def test_archive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["id"] == str(item.id)
    assert content["is_archived"] is True
    assert content["archived_at"] is not None

    db.refresh(item)
    assert item.is_archived is True
    assert item.archived_at is not None


def test_archive_item_is_idempotent(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    first = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    second = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["is_archived"] is True
    assert second.json()["archived_at"] == first.json()["archived_at"]


def test_unarchive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    response = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/unarchive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["is_archived"] is False
    assert content["archived_at"] is None

    db.refresh(item)
    assert item.is_archived is False
    assert item.archived_at is None


def test_unarchive_non_archived_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/unarchive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    assert response.json()["is_archived"] is False


def test_archive_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    for action in ("archive", "unarchive"):
        response = client.post(
            f"{settings.API_V1_STR}/items/{uuid.uuid4()}/{action}",
            headers=superuser_token_headers,
        )
        assert response.status_code == 404
        assert response.json()["detail"] == "Item not found"


def test_archive_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    for action in ("archive", "unarchive"):
        response = client.post(
            f"{settings.API_V1_STR}/items/{item.id}/{action}",
            headers=normal_user_token_headers,
        )
        assert response.status_code == 403
        assert response.json()["detail"] == "Not enough permissions"
    db.refresh(item)
    assert item.is_archived is False


def test_read_items_excludes_archived_by_default(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    active_item = create_random_item(db)
    archived_item = create_random_item(db)
    client.post(
        f"{settings.API_V1_STR}/items/{archived_item.id}/archive",
        headers=superuser_token_headers,
    )

    response = client.get(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        params={"limit": 10000},
    )
    assert response.status_code == 200
    content = response.json()
    ids = {item["id"] for item in content["data"]}
    assert str(active_item.id) in ids
    assert str(archived_item.id) not in ids
    assert all(item["is_archived"] is False for item in content["data"])


def test_read_archived_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    active_item = create_random_item(db)
    archived_item = create_random_item(db)
    client.post(
        f"{settings.API_V1_STR}/items/{archived_item.id}/archive",
        headers=superuser_token_headers,
    )

    response = client.get(
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        params={"archived": True, "limit": 10000},
    )
    assert response.status_code == 200
    content = response.json()
    ids = {item["id"] for item in content["data"]}
    assert str(archived_item.id) in ids
    assert str(active_item.id) not in ids
    assert all(item["is_archived"] is True for item in content["data"])
    assert content["count"] == len(content["data"])


def test_archived_item_still_readable_by_id(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    response = client.get(
        f"{settings.API_V1_STR}/items/{item.id}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    assert response.json()["is_archived"] is True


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
