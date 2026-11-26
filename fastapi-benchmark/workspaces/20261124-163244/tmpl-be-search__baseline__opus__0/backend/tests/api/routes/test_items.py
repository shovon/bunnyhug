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


def _create_item_with_title(db: Session, title: str, owner_id: uuid.UUID) -> Item:
    return crud.create_item(
        session=db, item_in=ItemCreate(title=title), owner_id=owner_id
    )


def test_search_items_by_title(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    token = random_lower_string()
    owner = create_random_item(db).owner_id
    match_1 = _create_item_with_title(db, f"Alpha {token} one", owner)
    match_2 = _create_item_with_title(db, f"{token.upper()} two", owner)
    _create_item_with_title(db, f"unrelated {random_lower_string()}", owner)

    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
        params={"q": token},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 2
    ids = {item["id"] for item in content["data"]}
    assert ids == {str(match_1.id), str(match_2.id)}


def test_search_items_no_results(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
        params={"q": random_lower_string()},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 0
    assert content["data"] == []


def test_search_items_wildcards_are_literal(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    token = random_lower_string()
    owner = create_random_item(db).owner_id
    literal = _create_item_with_title(db, f"{token} 100% done", owner)
    _create_item_with_title(db, f"{token} 100 done", owner)

    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
        params={"q": f"{token} 100%"},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 1
    assert content["data"][0]["id"] == str(literal.id)


def test_search_items_only_own_items_for_normal_user(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    token = random_lower_string()
    user = crud.get_user_by_email(session=db, email=settings.EMAIL_TEST_USER)
    assert user
    own = _create_item_with_title(db, f"mine {token}", user.id)
    other_owner = create_random_item(db).owner_id
    _create_item_with_title(db, f"theirs {token}", other_owner)

    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=normal_user_token_headers,
        params={"q": token},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 1
    assert content["data"][0]["id"] == str(own.id)


def test_search_items_pagination(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    token = random_lower_string()
    owner = create_random_item(db).owner_id
    for i in range(3):
        _create_item_with_title(db, f"{token} {i}", owner)

    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
        params={"q": token, "skip": 1, "limit": 1},
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 3
    assert len(content["data"]) == 1


def test_search_items_requires_query(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
    )
    assert response.status_code == 422

    response = client.get(
        f"{settings.API_V1_STR}/items/search",
        headers=superuser_token_headers,
        params={"q": ""},
    )
    assert response.status_code == 422


def test_search_items_unauthenticated(client: TestClient) -> None:
    response = client.get(f"{settings.API_V1_STR}/items/search", params={"q": "x"})
    assert response.status_code in (401, 403)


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
