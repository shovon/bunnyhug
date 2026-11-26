import uuid
from typing import Any

from fastapi import APIRouter, HTTPException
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


def get_item_for_user(session: Session, user: User, id: uuid.UUID) -> Item:
    """The single rule for item access: owners and superusers only."""
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not user.is_superuser and (item.owner_id != user.id):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    return item


@router.get("/", response_model=ItemsPublic)
def read_items(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    archived: bool = False,
) -> Any:
    """
    Retrieve items. Archived items are excluded unless `archived=true`,
    in which case only archived items are returned.
    """
    archived_filter = (
        col(Item.archived_at).is_not(None)
        if archived
        else col(Item.archived_at).is_(None)
    )
    count_statement = select(func.count()).select_from(Item).where(archived_filter)
    statement = select(Item).where(archived_filter)
    if not current_user.is_superuser:
        count_statement = count_statement.where(Item.owner_id == current_user.id)
        statement = statement.where(Item.owner_id == current_user.id)

    count = session.exec(count_statement).one()
    items = session.exec(
        statement.order_by(col(Item.created_at).desc()).offset(skip).limit(limit)
    ).all()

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
    Archive an item. Idempotent: archiving an archived item keeps its original timestamp.
    """
    item = get_item_for_user(session, current_user, id)
    if item.archived_at is None:
        item.archived_at = get_datetime_utc()
        session.add(item)
        session.commit()
        session.refresh(item)
    return item


@router.post("/{id}/unarchive", response_model=ItemPublic)
def unarchive_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Unarchive an item. Idempotent.
    """
    item = get_item_for_user(session, current_user, id)
    if item.archived_at is not None:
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
