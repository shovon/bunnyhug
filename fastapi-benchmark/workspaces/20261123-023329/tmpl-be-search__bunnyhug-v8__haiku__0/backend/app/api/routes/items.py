import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlmodel import Select, col, func, select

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


# Rule: superusers see every item; everyone else sees only the items they own.
def _visible_items(current_user: User) -> Select:
    statement = select(Item)
    if not current_user.is_superuser:
        statement = statement.where(Item.owner_id == current_user.id)
    return statement


def _page_of_items(
    session: SessionDep, statement: Select, skip: int, limit: int
) -> ItemsPublic:
    count = session.exec(
        select(func.count()).select_from(statement.subquery())
    ).one()
    page = session.exec(
        statement.order_by(col(Item.created_at).desc()).offset(skip).limit(limit)
    ).all()
    return ItemsPublic(
        data=[ItemPublic.model_validate(item) for item in page], count=count
    )


@router.get("/", response_model=ItemsPublic)
def read_items(
    session: SessionDep, current_user: CurrentUser, skip: int = 0, limit: int = 100
) -> Any:
    """
    Retrieve items.
    """
    return _page_of_items(session, _visible_items(current_user), skip, limit)


# Must be declared before "/{id}" so "search" is not parsed as a UUID.
@router.get("/search/", response_model=ItemsPublic)
def search_items(
    session: SessionDep,
    current_user: CurrentUser,
    q: str = Query(min_length=1, max_length=255),
    skip: int = 0,
    limit: int = 100,
) -> Any:
    """
    Search visible items by title (case-insensitive substring match).
    """
    statement = _visible_items(current_user).where(
        col(Item.title).icontains(q, autoescape=True)
    )
    return _page_of_items(session, statement, skip, limit)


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
