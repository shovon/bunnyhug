import uuid
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import ColumnElement
from sqlmodel import Session, col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.models import (
    Item,
    ItemCreate,
    ItemPublic,
    ItemsPublic,
    ItemUpdate,
    Message,
    User,
    get_datetime_utc,
)

router = APIRouter(prefix="/items", tags=["items"])


def can_access_item(user: User, item: Item) -> bool:
    return user.is_superuser or item.owner_id == user.id


def get_item_for_user(session: Session, user: User, id: uuid.UUID) -> Item:
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not can_access_item(user, item):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    return item


@router.get("/", response_model=ItemsPublic)
def read_items(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    include_archived: bool = False,
) -> Any:
    """
    Retrieve items. Archived items are excluded unless include_archived is set.
    """
    conditions: list[ColumnElement[bool]] = []
    if not current_user.is_superuser:
        conditions.append(col(Item.owner_id) == current_user.id)
    if not include_archived:
        conditions.append(col(Item.archived_at).is_(None))

    count_statement = select(func.count()).select_from(Item).where(*conditions)
    count = session.exec(count_statement).one()
    statement = (
        select(Item)
        .where(*conditions)
        .order_by(col(Item.created_at).desc())
        .offset(skip)
        .limit(limit)
    )
    items = session.exec(statement).all()

    items_public = [ItemPublic.model_validate(item) for item in items]
    return ItemsPublic(data=items_public, count=count)


@router.get("/{id}", response_model=ItemPublic)
def read_item(session: SessionDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """
    Get item by ID.
    """
    return get_item_for_user(session, current_user, id)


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
    item = get_item_for_user(session, current_user, id)
    update_dict = item_in.model_dump(exclude_unset=True)
    item.sqlmodel_update(update_dict)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.post("/{id}/archive", response_model=ItemPublic)
def archive_item(session: SessionDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """
    Archive an item. Archiving an already-archived item keeps its original timestamp.
    """
    item = get_item_for_user(session, current_user, id)
    item.archived_at = item.archived_at or get_datetime_utc()
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.post("/{id}/unarchive", response_model=ItemPublic)
def unarchive_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Unarchive an item.
    """
    item = get_item_for_user(session, current_user, id)
    item.archived_at = None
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
    item = get_item_for_user(session, current_user, id)
    session.delete(item)
    session.commit()
    return Message(message="Item deleted successfully")
