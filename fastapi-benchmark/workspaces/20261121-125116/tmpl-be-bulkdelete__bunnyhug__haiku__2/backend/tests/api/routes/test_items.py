import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app import crud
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


def _item_exists(db: Session, item_id: uuid.UUID) -> bool:
    # Query the DB directly rather than db.get(), which may return a stale
    # identity-map entry for a row deleted through another session.
    statement = select(Item).where(Item.id == item_id)
    return db.exec(statement).first() is not None


def test_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item1 = create_random_item(db)
    item2 = create_random_item(db)
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": [str(item1.id), str(item2.id)]},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["message"] == "Items deleted successfully"
    assert not _item_exists(db, item1.id)
    assert not _item_exists(db, item2.id)


def test_delete_items_duplicate_ids(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(item.id)]},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "Items deleted successfully"
    assert not _item_exists(db, item.id)


def test_delete_items_not_found_deletes_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(uuid.uuid4())]},
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Item not found"
    assert _item_exists(db, item.id)


def test_delete_items_not_enough_permissions_deletes_nothing(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    own_item = create_random_item(db)
    other_item = create_random_item(db)
    # Make the normal user own one item but not the other.
    own_item_owner = crud.get_user_by_email(session=db, email=settings.EMAIL_TEST_USER)
    assert own_item_owner is not None
    own_item.owner_id = own_item_owner.id
    db.add(own_item)
    db.commit()

    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=normal_user_token_headers,
        json={"ids": [str(own_item.id), str(other_item.id)]},
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"
    assert _item_exists(db, own_item.id)
    assert _item_exists(db, other_item.id)


def test_delete_items_empty_list_rejected(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": []},
    )
    assert response.status_code == 422


def test_delete_items_too_many_rejected(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": [str(uuid.uuid4()) for _ in range(101)]},
    )
    assert response.status_code == 422
