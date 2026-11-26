import uuid
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.models import Item, ItemCreate, ItemPublic, ItemsPublic, ItemUpdate, Message

router = APIRouter(prefix="/items", tags=["items"])


def _scope_items(
    statement: Any, current_user: CurrentUser, archived: bool | None
) -> Any:
    """
    Restrict an Item statement to what the user may see, and optionally to
    archived (True) or non-archived (False) items. None means no archive filter.
    """
    if not current_user.is_superuser:
        statement = statement.where(Item.owner_id == current_user.id)
    if archived is not None:
        statement = statement.where(col(Item.archived) == archived)
    return statement


def _get_accessible_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Item:
    item = session.get(Item, id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not current_user.is_superuser and (item.owner_id != current_user.id):
        raise HTTPException(status_code=403, detail="Not enough permissions")
    return item


def _set_archived(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID, archived: bool
) -> Item:
    item = _get_accessible_item(session, current_user, id)
    if item.archived != archived:
        item.archived = archived
        session.add(item)
        session.commit()
        session.refresh(item)
    return item


@router.get("/", response_model=ItemsPublic)
def read_items(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    archived: bool | None = None,
) -> Any:
    """
    Retrieve items. Pass `archived=true` for only archived items or
    `archived=false` for only non-archived items; omit to return both.
    """

    count_statement = _scope_items(
        select(func.count()).select_from(Item), current_user, archived
    )
    count = session.exec(count_statement).one()

    statement = _scope_items(select(Item), current_user, archived)
    statement = (
        statement.order_by(col(Item.created_at).desc()).offset(skip).limit(limit)
    )
    items = session.exec(statement).all()

    items_public = [ItemPublic.model_validate(item) for item in items]
    return ItemsPublic(data=items_public, count=count)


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


@router.post("/{id}/archive", response_model=ItemPublic)
def archive_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Archive an item. Archiving an already-archived item is a no-op.
    """
    return _set_archived(session, current_user, id, archived=True)


@router.post("/{id}/unarchive", response_model=ItemPublic)
def unarchive_item(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Any:
    """
    Unarchive an item. Unarchiving a non-archived item is a no-op.
    """
    return _set_archived(session, current_user, id, archived=False)
