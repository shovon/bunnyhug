import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item


def test_archive_and_unarchive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    base = f"{settings.API_V1_STR}/items/{item.id}"

    response = client.post(f"{base}/archive", headers=superuser_token_headers)
    assert response.status_code == 200
    archived_at = response.json()["archived_at"]
    assert archived_at is not None

    # Idempotent: archiving again keeps the original timestamp
    response = client.post(f"{base}/archive", headers=superuser_token_headers)
    assert response.status_code == 200
    assert response.json()["archived_at"] == archived_at

    response = client.post(f"{base}/unarchive", headers=superuser_token_headers)
    assert response.status_code == 200
    assert response.json()["archived_at"] is None

    response = client.post(f"{base}/unarchive", headers=superuser_token_headers)
    assert response.status_code == 200
    assert response.json()["archived_at"] is None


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
