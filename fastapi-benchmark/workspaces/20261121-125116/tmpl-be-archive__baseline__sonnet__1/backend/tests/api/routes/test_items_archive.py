import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item


def test_archive_and_unarchive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    assert item.is_archived is False

    response = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/archive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    assert response.json()["is_archived"] is True

    response = client.get(
        f"{settings.API_V1_STR}/items/?archived=true",
        headers=superuser_token_headers,
    )
    assert str(item.id) in [i["id"] for i in response.json()["data"]]

    response = client.get(
        f"{settings.API_V1_STR}/items/?archived=false",
        headers=superuser_token_headers,
    )
    assert str(item.id) not in [i["id"] for i in response.json()["data"]]

    response = client.post(
        f"{settings.API_V1_STR}/items/{item.id}/unarchive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    assert response.json()["is_archived"] is False


def test_archive_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/items/{uuid.uuid4()}/archive",
        headers=superuser_token_headers,
    )
    assert response.status_code == 404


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
