import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item

BASE = f"{settings.API_V1_STR}/items"


def test_archive_unarchive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    assert item.archived is False

    r = client.post(f"{BASE}/{item.id}/archive", headers=superuser_token_headers)
    assert r.status_code == 200
    assert r.json()["archived"] is True

    # idempotent
    r = client.post(f"{BASE}/{item.id}/archive", headers=superuser_token_headers)
    assert r.status_code == 200
    assert r.json()["archived"] is True

    r = client.get(f"{BASE}/{item.id}", headers=superuser_token_headers)
    assert r.json()["archived"] is True

    r = client.post(f"{BASE}/{item.id}/unarchive", headers=superuser_token_headers)
    assert r.status_code == 200
    assert r.json()["archived"] is False


def test_archive_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    for verb in ("archive", "unarchive"):
        r = client.post(f"{BASE}/{uuid.uuid4()}/{verb}", headers=superuser_token_headers)
        assert r.status_code == 404
        assert r.json()["detail"] == "Item not found"


def test_archive_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    for verb in ("archive", "unarchive"):
        r = client.post(f"{BASE}/{item.id}/{verb}", headers=normal_user_token_headers)
        assert r.status_code == 403
        assert r.json()["detail"] == "Not enough permissions"


def test_update_cannot_set_archived(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    r = client.put(
        f"{BASE}/{item.id}", headers=superuser_token_headers, json={"archived": True}
    )
    assert r.status_code == 200
    assert r.json()["archived"] is False
