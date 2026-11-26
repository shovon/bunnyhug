import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item

URL = f"{settings.API_V1_STR}/items/bulk-delete"


def test_bulk_delete_items(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    ids = [str(create_random_item(db).id) for _ in range(2)]
    response = client.post(URL, headers=superuser_token_headers, json={"ids": ids})
    assert response.status_code == 200
    for id in ids:
        got = client.get(
            f"{settings.API_V1_STR}/items/{id}", headers=superuser_token_headers
        )
        assert got.status_code == 404


def test_bulk_delete_is_all_or_nothing(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        URL,
        headers=superuser_token_headers,
        json={"ids": [str(item.id), str(uuid.uuid4())]},
    )
    assert response.status_code == 404
    got = client.get(
        f"{settings.API_V1_STR}/items/{item.id}", headers=superuser_token_headers
    )
    assert got.status_code == 200


def test_bulk_delete_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    response = client.post(
        URL, headers=normal_user_token_headers, json={"ids": [str(item.id)]}
    )
    assert response.status_code == 403
