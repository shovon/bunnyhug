import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app import crud
from app.core.config import settings
from app.models import Item, ItemCreate
from tests.utils.item import create_random_item
from tests.utils.utils import random_lower_string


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


def _owned_item_for(db: Session, email: str) -> uuid.UUID:
    owner = crud.get_user_by_email(session=db, email=email)
    assert owner is not None and owner.id is not None
    item = crud.create_item(
        session=db,
        item_in=ItemCreate(title=random_lower_string(), description="bulk"),
        owner_id=owner.id,
    )
    return item.id


def test_bulk_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item1 = create_random_item(db)
    item2 = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": [str(item1.id), str(item2.id)]},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "2 items deleted successfully"
    assert db.get(Item, item1.id) is None
    assert db.get(Item, item2.id) is None


def test_bulk_delete_items_owned_by_user(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    id1 = _owned_item_for(db, settings.EMAIL_TEST_USER)
    id2 = _owned_item_for(db, settings.EMAIL_TEST_USER)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=normal_user_token_headers,
        json={"ids": [str(id1), str(id2)]},
    )
    assert response.status_code == 200
    assert db.get(Item, id1) is None
    assert db.get(Item, id2) is None


def test_bulk_delete_items_not_found_deletes_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    missing = uuid.uuid4()
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(missing)]},
    )
    assert response.status_code == 404
    assert str(missing) in response.json()["detail"]
    db.expire_all()
    assert db.get(Item, item.id) is not None


def test_bulk_delete_items_not_enough_permissions_deletes_nothing(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    own_id = _owned_item_for(db, settings.EMAIL_TEST_USER)
    foreign = create_random_item(db)
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=normal_user_token_headers,
        json={"ids": [str(own_id), str(foreign.id)]},
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Not enough permissions"
    db.expire_all()
    assert db.get(Item, own_id) is not None
    assert db.get(Item, foreign.id) is not None


def test_bulk_delete_items_empty_list_rejected(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/items/bulk-delete",
        headers=superuser_token_headers,
        json={"ids": []},
    )
    assert response.status_code == 422
