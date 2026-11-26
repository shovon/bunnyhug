import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.item import create_random_item

BASE = f"{settings.API_V1_STR}/items"


def test_archive_and_unarchive_item(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    assert item.is_archived is False

    r = client.post(f"{BASE}/{item.id}/archive", headers=superuser_token_headers)
    assert r.status_code == 200
    assert r.json()["is_archived"] is True

    r = client.post(f"{BASE}/{item.id}/unarchive", headers=superuser_token_headers)
    assert r.status_code == 200
    assert r.json()["is_archived"] is False


def test_archived_items_filtered_from_list(
    client: TestClient, superuser_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    client.post(f"{BASE}/{item.id}/archive", headers=superuser_token_headers)

    default = client.get(f"{BASE}/?limit=1000", headers=superuser_token_headers)
    assert str(item.id) not in [i["id"] for i in default.json()["data"]]

    archived = client.get(
        f"{BASE}/?archived=true&limit=1000", headers=superuser_token_headers
    )
    assert str(item.id) in [i["id"] for i in archived.json()["data"]]

    client.post(f"{BASE}/{item.id}/unarchive", headers=superuser_token_headers)
    default = client.get(f"{BASE}/?limit=1000", headers=superuser_token_headers)
    assert str(item.id) in [i["id"] for i in default.json()["data"]]


def test_archive_item_not_found(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    for action in ("archive", "unarchive"):
        r = client.post(
            f"{BASE}/{uuid.uuid4()}/{action}", headers=superuser_token_headers
        )
        assert r.status_code == 404


def test_archive_item_not_enough_permissions(
    client: TestClient, normal_user_token_headers: dict[str, str], db: Session
) -> None:
    item = create_random_item(db)
    for action in ("archive", "unarchive"):
        r = client.post(
            f"{BASE}/{item.id}/{action}", headers=normal_user_token_headers
        )
        assert r.status_code == 403
