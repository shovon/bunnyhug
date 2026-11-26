import uuid
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import ColumnElement
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.models import (
    Item,
    ItemCreate,
    ItemPublic,
    ItemsPublic,
    ItemUpdate,
    Message,
    User,
)

router = APIRouter(prefix="/items", tags=["items"])


def _visible_items(current_user: User) -> list[ColumnElement[bool]]:
    """Superusers see every item; everyone else sees only their own."""
    return [] if current_user.is_superuser else [col(Item.owner_id) == current_user.id]


def _title_contains(q: str) -> ColumnElement[bool]:
    """Case-insensitive substring match on title; LIKE wildcards in q are literal."""
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return col(Item.title).ilike(f"%{escaped}%", escape="\\")


def _page_items(
    session: SessionDep,
    filters: list[ColumnElement[bool]],
    skip: int,
    limit: int,
) -> ItemsPublic:
    count = session.exec(select(func.count()).select_from(Item).where(*filters)).one()
    items = session.exec(
        select(Item)
        .where(*filters)
        .order_by(col(Item.created_at).desc())
        .offset(skip)
        .limit(limit)
    ).all()
    return ItemsPublic(
        data=[ItemPublic.model_validate(item) for item in items], count=count
    )


@router.get("/", response_model=ItemsPublic)
def read_items(
    session: SessionDep, current_user: CurrentUser, skip: int = 0, limit: int = 100
) -> Any:
    """
    Retrieve items.
    """
    return _page_items(session, _visible_items(current_user), skip, limit)


@router.get("/search", response_model=ItemsPublic)
def search_items(
    session: SessionDep,
    current_user: CurrentUser,
    q: Annotated[str, Query(min_length=1, max_length=255)],
    skip: int = 0,
    limit: int = 100,
) -> Any:
    """
    Search visible items by title (case-insensitive substring match).
    """
    filters = [*_visible_items(current_user), _title_contains(q)]
    return _page_items(session, filters, skip, limit)


@router.get("/{id}", response_model=ItemPublic)
def read_item(session: SessionDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """
    Get item by ID.
    """
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not current_user.is_superuser and (item.owner_id != current_user.id):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    return item


@router.post("/", response_model=ItemPublic)
def create_item(
    *, session: SessionDep, current_user: CurrentUser, item_in: ItemCreate
) -> Any:
    """
    Create new item.
    """
    item = Item.model_validate(item_in, update={"owner_id": current_user.id})
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.put("/{id}", response_model=ItemPublic)
def update_item(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    item_in: ItemUpdate,
) -> Any:
    """
    Update an item.
    """
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not current_user.is_superuser and (item.owner_id != current_user.id):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    update_dict = item_in.model_dump(exclude_unset=True)
    item.sqlmodel_update(update_dict)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.delete("/{id}")
def delete_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Message:
    """
    Delete an item.
    """
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not current_user.is_superuser and (item.owner_id != current_user.id):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    session.delete(item)
    session.commit()
    return Message(message="Item deleted successfully")
