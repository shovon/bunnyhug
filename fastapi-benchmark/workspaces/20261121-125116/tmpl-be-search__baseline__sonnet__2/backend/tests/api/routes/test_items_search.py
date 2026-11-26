import uuid

from fastapi.testclient import TestClient

from app.core.config import settings


def _create(client: TestClient, headers: dict[str, str], title: str) -> None:
    r = client.post(
        f"{settings.API_V1_STR}/items/", headers=headers, json={"title": title}
    )
    assert r.status_code == 200


def _search(client: TestClient, headers: dict[str, str], q: str):  # type: ignore[no-untyped-def]
    return client.get(
        f"{settings.API_V1_STR}/items/search", headers=headers, params={"q": q}
    )


def test_search_items_case_insensitive_substring(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    token = uuid.uuid4().hex
    _create(client, superuser_token_headers, f"Hello {token} World")
    _create(client, superuser_token_headers, "unrelated")
    response = _search(client, superuser_token_headers, token.upper())
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 1
    assert token in content["data"][0]["title"]


def test_search_items_wildcards_are_literal(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    token = uuid.uuid4().hex
    _create(client, superuser_token_headers, f"{token}100%")
    _create(client, superuser_token_headers, f"{token}100x")
    response = _search(client, superuser_token_headers, f"{token}100%")
    assert response.json()["count"] == 1


def test_search_items_only_own_items_for_normal_user(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    token = uuid.uuid4().hex
    _create(client, superuser_token_headers, f"{token} admin")
    _create(client, normal_user_token_headers, f"{token} mine")
    response = _search(client, normal_user_token_headers, token)
    content = response.json()
    assert content["count"] == 1
    assert content["data"][0]["title"] == f"{token} mine"
    assert _search(client, superuser_token_headers, token).json()["count"] == 2


def test_search_items_requires_query(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/items/search", headers=superuser_token_headers
    )
    assert response.status_code == 422
