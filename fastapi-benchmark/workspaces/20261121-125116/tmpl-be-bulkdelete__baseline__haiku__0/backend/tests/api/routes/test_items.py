import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app import crud
from app.core.config import settings
from app.models import Item, ItemCreate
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


def test_delete_items_bulk(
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
    assert content["message"] == "2 items deleted successfully"
    db.expire_all()
    assert db.get(Item, item1.id) is None
    assert db.get(Item, item2.id) is None


def test_delete_items_bulk_own_items(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    db: Session,
) -> None:
    owner = crud.get_user_by_email(session=db, email=settings.EMAIL_TEST_USER)
    assert owner is not None
    item1 = crud.create_item(
        session=db, item_in=ItemCreate(title="a"), owner_id=owner.id
    )
    item2 = crud.create_item(
        session=db, item_in=ItemCreate(title="b"), owner_id=owner.id
    )
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=normal_user_token_headers,
        json={"ids": [str(item1.id), str(item2.id)]},
    )
    assert response.status_code == 200
    db.expire_all()
    assert db.get(Item, item1.id) is None
    assert db.get(Item, item2.id) is None


def test_delete_items_bulk_not_found_deletes_nothing(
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
    content = response.json()
    assert content["detail"] == "Item not found"
    db.expire_all()
    assert db.get(Item, item.id) is not None


def test_delete_items_bulk_not_enough_permissions_deletes_nothing(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    db: Session,
) -> None:
    own = crud.get_user_by_email(session=db, email=settings.EMAIL_TEST_USER)
    assert own is not None
    own_item = crud.create_item(
        session=db, item_in=ItemCreate(title="mine"), owner_id=own.id
    )
    other_item = create_random_item(db)
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=normal_user_token_headers,
        json={"ids": [str(own_item.id), str(other_item.id)]},
    )
    assert response.status_code == 403
    content = response.json()
    assert content["detail"] == "Not enough permissions"
    db.expire_all()
    assert db.get(Item, own_item.id) is not None
    assert db.get(Item, other_item.id) is not None


def test_delete_items_bulk_empty_ids(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.request(
        "DELETE",
        f"{settings.API_V1_STR}/items/",
        headers=superuser_token_headers,
        json={"ids": []},
    )
    assert response.status_code == 422
