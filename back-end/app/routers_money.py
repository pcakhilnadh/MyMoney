import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app import memberships
from app import schemas as s
from app.access import active_group, require_admin, require_member
from app.auth import GoogleIdentity, get_current_user, get_identity
from app.category_rules import direct_transaction_account_error, transfer_category_account_error
from app.db import get_db
from app.account_defaults import clear_other_defaults, lock_account_defaults
from app.mailer import invite_email, send_email
from app.models import (
    Account,
    Budget,
    Category,
    ExpenseGroup,
    GroupMember,
    Profile,
    Settlement,
    SplitAllocation,
    Transaction,
)
from app.splits import SplitError, compute_shares, net_balances, simplify_debts

router = APIRouter(
    prefix="/money",
    tags=["money"],
    dependencies=[Depends(get_current_user)],
)


# ---------- preferences ----------
@router.get("/preferences", response_model=s.CurrencyPreferenceOut)
def get_preferences(user: Profile = Depends(get_current_user)):
    return {"preferred_currency": user.preferred_currency}


@router.put("/preferences", response_model=s.CurrencyPreferenceOut)
def update_preferences(
    body: s.CurrencyPreferenceIn,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.preferred_currency = body.preferred_currency
    db.commit()
    return {"preferred_currency": user.preferred_currency}


# ---------- accounts & categories ----------
@router.get("/accounts", response_model=list[s.AccountOut])
def list_accounts(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Account).where(Account.user_id == user.id, Account.status == "active")
    ).all()


@router.post("/accounts", response_model=s.AccountOut, status_code=201)
def create_account(
    body: s.AccountIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    data = body.model_dump()
    data["currency"] = user.preferred_currency
    lock_account_defaults(db, user.id)
    if data["is_default"]:
        clear_other_defaults(db, user.id)
    acc = Account(user_id=user.id, **data)
    db.add(acc)
    db.commit()
    return acc


@router.get("/categories", response_model=list[s.CategoryOut])
def list_categories(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Category).where((Category.user_id == user.id) | (Category.is_system.is_(True)))
    ).all()


@router.post("/categories", response_model=s.CategoryOut, status_code=201)
def create_category(
    body: s.CategoryIn,
    response: Response,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    normalized_name = " ".join(body.name.split()).casefold()
    if not normalized_name:
        raise HTTPException(422, "Category name cannot be empty")
    existing = db.scalars(
        select(Category).where(
            or_(
                Category.user_id == user.id,
                (Category.user_id.is_(None) & Category.is_system.is_(True)),
            ),
            Category.transaction_type == body.transaction_type,
            Category.status == "active",
        )
    ).all()
    for category in existing:
        if " ".join(category.name.split()).casefold() == normalized_name:
            response.status_code = 200
            return category

    cat = Category(user_id=user.id, is_system=False, **body.model_dump())
    db.add(cat)
    db.commit()
    return cat


# ---------- transactions ----------
def _visible_filter(user: Profile, db: Session):
    group_ids = select(GroupMember.group_id).where(
        GroupMember.user_id == user.id, GroupMember.status == "active"
    )
    return (Transaction.status == "active") & (
        (Transaction.owner_user_id == user.id) | Transaction.group_id.in_(group_ids)
    )


def validated_splits(db: Session, body: s.TransactionIn, user: Profile):
    """Validate group/context rules and return list[(user_id, share, paid)]."""
    if body.transaction_type not in {"expense", "income", "refund", "transfer"}:
        raise HTTPException(422, "Unsupported transaction type")
    if body.context == "personal":
        if body.group_id or body.splits:
            raise HTTPException(422, "Personal transactions cannot have a group or splits")
        account = db.get(Account, body.account_id) if body.account_id else None
        category = db.get(Category, body.category_id) if body.category_id else None
        if body.category_id and (
            category is None
            or (
                category.user_id != user.id
                and not (category.user_id is None and category.is_system)
            )
        ):
            raise HTTPException(422, "Unknown category")
        if category is not None:
            expected_type = "expense" if body.transaction_type == "refund" else body.transaction_type
            if category.transaction_type != expected_type:
                raise HTTPException(422, "Category does not match the transaction type")
            if category.is_hidden:
                raise HTTPException(422, "Hidden categories cannot be used for new transactions")
        if body.transaction_type == "transfer":
            destination = (
                db.get(Account, body.transfer_to_account_id)
                if body.transfer_to_account_id
                else None
            )
            if category is None:
                raise HTTPException(422, "A category is required for transfers")
            error = transfer_category_account_error(
                category.name, bool(body.account_id), bool(body.transfer_to_account_id)
            )
            if error:
                raise HTTPException(422, error)
            if body.account_id == body.transfer_to_account_id:
                raise HTTPException(422, "A transfer must use different accounts")
            for account_id, selected in (
                (body.account_id, account),
                (body.transfer_to_account_id, destination),
            ):
                if account_id is not None and (
                    selected is None
                    or selected.user_id != user.id
                    or selected.status != "active"
                ):
                    raise HTTPException(422, "An active account owned by the caller is required")
        else:
            if body.transfer_to_account_id is not None:
                raise HTTPException(422, "Only transfers can have a destination account")
            if account is None or account.user_id != user.id or account.status != "active":
                raise HTTPException(422, "An active account owned by the caller is required")
            if error := direct_transaction_account_error(account.account_type):
                raise HTTPException(422, error)
        return []
    if body.group_id is None:
        raise HTTPException(422, "group_id required for family/group transactions")
    require_member(db, body.group_id, user)
    active_group(db, body.group_id)
    account = db.get(Account, body.account_id) if body.account_id else None
    if account is None or account.user_id != user.id or account.status != "active":
        raise HTTPException(422, "An active account owned by the caller is required")
    if error := direct_transaction_account_error(account.account_type):
        raise HTTPException(422, error)
    if body.transaction_type != "expense":
        raise HTTPException(422, "Group transactions must be expenses")
    if body.transfer_to_account_id is not None:
        raise HTTPException(422, "Only transfers can have a destination account")
    if not body.splits:
        return []
    method = body.split_method or "equal"
    active_ids = set(
        db.scalars(
            select(GroupMember.user_id).where(
                GroupMember.group_id == body.group_id, GroupMember.status == "active"
            )
        )
    )
    if any(sp.user_id not in active_ids for sp in body.splits):
        raise HTTPException(422, "All participants must be active group members")
    if len({sp.user_id for sp in body.splits}) != len(body.splits):
        raise HTTPException(422, "Duplicate participant")
    try:
        shares = compute_shares(
            method, body.amount_minor, {str(sp.user_id): sp.value for sp in body.splits}
        )
    except SplitError as e:
        raise HTTPException(422, str(e)) from e
    paid = {str(sp.user_id): sp.paid_minor for sp in body.splits}
    if sum(paid.values()) == 0:  # default: creator paid everything
        paid = {str(user.id): body.amount_minor}
    elif sum(paid.values()) != body.amount_minor:
        raise HTTPException(422, "Paid amounts must sum to the transaction amount")
    uids = set(shares) | set(paid)
    if any(uuid.UUID(u) not in active_ids for u in uids):
        raise HTTPException(422, "Payer must be an active group member")
    return [(u, shares.get(u, 0), paid.get(u, 0)) for u in uids]


@router.post("/transactions", response_model=s.TransactionOut, status_code=201)
def create_transaction(
    body: s.TransactionIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    if body.client_id:  # idempotent replay
        existing = db.scalar(
            select(Transaction).where(
                Transaction.owner_user_id == user.id, Transaction.client_id == body.client_id
            )
        )
        if existing:
            return existing
    rows = validated_splits(db, body, user)
    data = body.model_dump(exclude={"splits"})
    if body.context == "personal":
        data["currency"] = user.preferred_currency
    tx = Transaction(created_by=user.id, owner_user_id=user.id, is_shared=bool(rows), **data)
    if rows:
        tx.split_method = body.split_method or "equal"
    for uid, share, paid in rows:
        tx.splits.append(SplitAllocation(user_id=uuid.UUID(uid), share_minor=share, paid_minor=paid))
    db.add(tx)
    db.flush()
    db.commit()
    return tx


@router.get("/transactions", response_model=list[s.TransactionOut])
def list_transactions(
    context: str | None = None,
    group_id: uuid.UUID | None = None,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        select(Transaction)
        .options(selectinload(Transaction.splits))
        .where(_visible_filter(user, db))
        .order_by(Transaction.transaction_date.desc())
    )
    if context:
        q = q.where(Transaction.context == context)
    if group_id:
        q = q.where(Transaction.group_id == group_id)
    return db.scalars(q).all()


def _owned_tx(db: Session, tx_id: uuid.UUID, user: Profile) -> Transaction:
    tx = db.get(Transaction, tx_id)
    if tx is None or tx.status != "active" or tx.owner_user_id != user.id:
        raise HTTPException(404, "Transaction not found")
    return tx


@router.delete("/transactions/{tx_id}", status_code=204)
def delete_transaction(
    tx_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    tx = _owned_tx(db, tx_id, user)
    tx.status = "deleted"
    tx.deleted_at = datetime.now(timezone.utc)
    tx.version += 1
    db.commit()


# ---------- groups ----------
@router.post("/groups", response_model=s.GroupOut, status_code=201)
def create_group(
    body: s.GroupIn,
    user: Profile = Depends(get_current_user),
    identity: GoogleIdentity = Depends(get_identity),
    db: Session = Depends(get_db),
):
    g = ExpenseGroup(created_by=user.id, **body.model_dump())
    db.add(g)
    db.flush()
    db.add(
        GroupMember(
            group_id=g.id,
            email=user.email,
            user_id=user.id,
            display_name=identity.name,
            role="owner",
            status="active",
            joined_at=datetime.now(timezone.utc),
        )
    )
    db.commit()
    return g


@router.get("/groups", response_model=list[s.GroupOut])
def my_groups(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(ExpenseGroup)
        .join(GroupMember)
        .where(
            GroupMember.user_id == user.id,
            GroupMember.status == "active",
            ExpenseGroup.status == "active",
        )
    ).all()


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(
    group_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    member = require_member(db, group_id, user)
    if member.role != "owner":
        raise HTTPException(403, "Only the group owner can delete this group")
    group = active_group(db, group_id)
    if group.created_by != user.id:
        raise HTTPException(403, "Only the group owner can delete this group")
    group.status = "inactive"
    for group_member in db.scalars(
        select(GroupMember).where(GroupMember.group_id == group_id)
    ):
        group_member.status = "inactive"
    db.commit()


@router.get("/groups/invitations", response_model=list[s.GroupOut])
def my_invitations(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(ExpenseGroup)
        .join(GroupMember)
        .where(memberships.invites_for(db, GroupMember, user.email).whereclause)
    ).all()


@router.get("/groups/{group_id}/members", response_model=list[s.MemberOut])
def members(
    group_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    require_member(db, group_id, user)
    return db.scalars(select(GroupMember).where(GroupMember.group_id == group_id)).all()


@router.delete("/groups/{group_id}/members/me", status_code=204)
def leave_group(
    group_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    member = require_member(db, group_id, user)
    if member.role == "owner":
        raise HTTPException(403, "The group owner cannot leave; delete the group instead")
    member.status = "inactive"
    db.commit()


@router.post("/groups/{group_id}/members", response_model=s.MemberOut, status_code=201)
def invite(
    group_id: uuid.UUID,
    body: s.InviteIn,
    background: BackgroundTasks,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_admin(db, group_id, user)
    if body.role not in ("admin", "member"):
        raise HTTPException(422, "Invalid role")
    group = active_group(db, group_id)
    email = memberships.normalize_email(body.email)
    if not memberships.valid_email(email):
        raise HTTPException(422, "Check the email address.")
    member, outcome = memberships.invite(
        db, GroupMember, {"group_id": group_id}, email, user.id, role=body.role
    )
    if outcome != "invited":
        raise HTTPException(409, "Already invited or a member")
    db.commit()
    background.add_task(send_email, email, *invite_email(group.name, user.email))
    return member


@router.post("/groups/{group_id}/join", response_model=s.MemberOut)
def join(
    group_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    identity: GoogleIdentity = Depends(get_identity),
    db: Session = Depends(get_db),
):
    """Accept the invite sent to my email."""
    invite = db.scalar(
        memberships.invites_for(db, GroupMember, user.email).where(
            GroupMember.group_id == group_id
        )
    )
    if invite is None:
        raise HTTPException(404, "No invitation found")
    member = _join(db, group_id, user, identity)
    db.commit()
    return member


def _join(db: Session, group_id: uuid.UUID, user: Profile, identity: GoogleIdentity) -> GroupMember:
    return memberships.join(
        db,
        GroupMember,
        {"group_id": group_id},
        user.id,
        user.email,
        display_name=identity.name,  # captured at join time only
    )


@router.post("/groups/{group_id}/invite-code", response_model=s.JoinCodeOut)
def group_join_code(
    group_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    """The group's join code (created once, no expiry). Admins share it, like invites."""
    require_admin(db, group_id, user)
    return {"code": memberships.join_code(db, active_group(db, group_id))}


@router.post("/groups/join-with-code", response_model=s.GroupOut)
def join_with_code(
    body: s.JoinCodeIn,
    user: Profile = Depends(get_current_user),
    identity: GoogleIdentity = Depends(get_identity),
    db: Session = Depends(get_db),
):
    """Anyone with the code joins as a member, invited or not; an invite to my email is
    taken over, and someone who left comes back."""
    group = memberships.find_by_code(db, ExpenseGroup, body.code)
    if group is None or group.status != "active":
        raise HTTPException(404, "That code doesn't match a group. Check it and try again.")
    member = _join(db, group.id, user, identity)
    if member.role not in ("owner", "admin"):
        member.role = "member"
    db.commit()
    return group


def _group_net(db: Session, group_id: uuid.UUID) -> dict[str, int]:
    splits = db.execute(
        select(SplitAllocation.user_id, SplitAllocation.share_minor, SplitAllocation.paid_minor)
        .join(Transaction)
        .where(Transaction.group_id == group_id, Transaction.status == "active")
    ).all()
    setl = db.execute(
        select(Settlement.payer_user_id, Settlement.receiver_user_id, Settlement.amount_minor).where(
            Settlement.group_id == group_id, Settlement.status != "cancelled"
        )
    ).all()
    return net_balances(
        [(str(u), sh, p) for u, sh, p in splits], [(str(a), str(b), n) for a, b, n in setl]
    )


@router.get("/groups/{group_id}/balances")
def balances(
    group_id: uuid.UUID, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    require_member(db, group_id, user)
    net = _group_net(db, group_id)
    return {
        "net": net,
        "transfers": [
            {"from": a, "to": b, "amount_minor": n} for a, b, n in simplify_debts(net)
        ],
    }


# ---------- settlements ----------
@router.post("/settlements", response_model=s.SettlementOut, status_code=201)
def create_settlement(
    body: s.SettlementIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    if body.receiver_user_id == user.id:
        raise HTTPException(422, "Cannot settle with yourself")
    if body.client_id:
        existing = db.scalar(
            select(Settlement).where(
                Settlement.created_by == user.id, Settlement.client_id == body.client_id
            )
        )
        if existing:
            return existing
    if body.group_id:
        require_member(db, body.group_id, user)
        recv = db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == body.group_id,
                GroupMember.user_id == body.receiver_user_id,
                GroupMember.status == "active",
            )
        )
        if recv is None:
            raise HTTPException(422, "Receiver is not an active group member")
    st = Settlement(
        created_by=user.id,
        payer_user_id=user.id,
        status="settled",
        settled_at=datetime.now(timezone.utc),
        **body.model_dump(),
    )
    db.add(st)
    db.flush()
    db.commit()
    return st


@router.get("/settlements", response_model=list[s.SettlementOut])
def list_settlements(
    group_id: uuid.UUID | None = None,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = select(Settlement).where(
        (Settlement.payer_user_id == user.id) | (Settlement.receiver_user_id == user.id)
    )
    if group_id:
        q = q.where(Settlement.group_id == group_id)
    return db.scalars(q.order_by(Settlement.created_at.desc())).all()


# ---------- budgets ----------
@router.post("/budgets", response_model=s.BudgetOut, status_code=201)
def create_budget(
    body: s.BudgetIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    if body.period_end and body.period_end < body.period_start:
        raise HTTPException(422, "period_end precedes period_start")
    if body.group_id:
        require_admin(db, body.group_id, user)
    data = body.model_dump()
    if not body.group_id:
        data["currency"] = user.preferred_currency
    b = Budget(
        created_by=user.id,
        owner_user_id=None if body.group_id else user.id,
        **data,
    )
    db.add(b)
    db.commit()
    return b


@router.get("/budgets", response_model=list[s.BudgetOut])
def list_budgets(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    group_ids = select(GroupMember.group_id).where(
        GroupMember.user_id == user.id, GroupMember.status == "active"
    )
    return db.scalars(
        select(Budget).where(
            Budget.is_active.is_(True),
            (Budget.owner_user_id == user.id) | Budget.group_id.in_(group_ids),
        )
    ).all()


# ---------- insights ----------
@router.get("/insights/summary")
def summary(
    year: int,
    month: int,
    context: str | None = None,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Spend for the month for the caller: own personal expenses, plus the caller's share of
    shared expenses."""
    start = datetime(year, month, 1, tzinfo=timezone.utc)
    end = datetime(year + (month == 12), month % 12 + 1, 1, tzinfo=timezone.utc)
    q = (
        select(Transaction)
        .options(selectinload(Transaction.splits))
        .where(
            _visible_filter(user, db),
            Transaction.transaction_type == "expense",
            Transaction.transaction_date >= start,
            Transaction.transaction_date < end,
        )
    )
    if context:
        q = q.where(Transaction.context == context)
    total = 0
    by_cat: dict[str, int] = {}
    for tx in db.scalars(q):
        if tx.is_shared:
            mine = sum(sp.share_minor for sp in tx.splits if sp.user_id == user.id)
        else:
            mine = tx.amount_minor if tx.owner_user_id == user.id else 0
        total += mine
        key = str(tx.category_id) if tx.category_id else "uncategorised"
        by_cat[key] = by_cat.get(key, 0) + mine
    return {"total_minor": total, "by_category": by_cat}
