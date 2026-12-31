import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text

from app import entitlements
from app.models import AppRole, Profile, RoleEntitlement
from tests.conftest import H


def set_role(c, user, role):
    c.get("/api/v1/auth/me", headers=H(user))
    with c.session_factory() as s:
        p = s.query(Profile).filter_by(email=f"{user}@gmail.com").one()
        p.role = role
        s.commit()
        return str(p.id)


def test_members_on_the_free_plan_get_every_app(client):
    c = client
    me = c.get("/api/v1/auth/me", headers=H("alice")).json()
    assert (me["role"], me["plan"]) == ("member", "free")
    assert me["entitlements"] == ["money", "food", "plate"]
    assert c.get("/api/v1/food/entries", headers=H("alice")).status_code == 200
    assert c.get("/api/v1/plate/kitchens", headers=H("alice")).status_code == 200


def test_a_role_without_an_app_is_kept_out(client, monkeypatch):
    monkeypatch.setitem(entitlements.DEFAULT_ENTITLEMENTS, "member", ("money",))
    assert client.get("/api/v1/auth/me", headers=H("alice")).json()["entitlements"] == ["money"]
    assert client.get("/api/v1/food/entries", headers=H("alice")).status_code == 403


def test_the_migration_opens_every_app_to_members():
    path = Path(__file__).parents[1] / "migrations/versions/r9d0e1f2a3b4_members_get_every_app.py"
    spec = importlib.util.spec_from_file_location("members_get_every_app", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        RoleEntitlement.__table__.create(connection)
        connection.execute(
            text(
                "INSERT INTO role_entitlements (role, feature) VALUES"
                " ('member', 'money'), ('admin', 'money'), ('admin', 'food')"
            )
        )

        def members():
            rows = connection.execute(
                text("SELECT feature FROM role_entitlements WHERE role = 'member' ORDER BY feature")
            )
            return [feature for (feature,) in rows]

        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()  # a second run adds nothing
            assert members() == ["food", "money", "plate"]
            migration.downgrade()
            assert members() == ["money"]


def test_admins_and_owners_get_everything(client):
    c = client
    set_role(c, "bob", AppRole.ADMIN)
    set_role(c, "carol", AppRole.OWNER)
    assert c.get("/api/v1/auth/me", headers=H("bob")).json()["entitlements"] == [
        "money",
        "food",
        "plate",
    ]
    assert c.get("/api/v1/food/entries", headers=H("bob")).status_code == 200
    assert c.get("/api/v1/plate/kitchens", headers=H("bob")).status_code == 200
    assert c.get("/api/v1/auth/me", headers=H("carol")).json()["entitlements"] == [
        "money",
        "food",
        "plate",
    ]


def test_owner_manages_members(client):
    c = client
    set_role(c, "owner", AppRole.OWNER)
    bob = set_role(c, "bob", AppRole.MEMBER)
    rows = c.get("/api/v1/admin/members", headers=H("owner")).json()
    assert {r["email"] for r in rows} == {"owner@gmail.com", "bob@gmail.com"}
    r = c.put(f"/api/v1/admin/members/{bob}/role", json={"role": "admin"}, headers=H("owner"))
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert c.put(f"/api/v1/admin/members/{bob}/role", json={"role": "owner"}, headers=H("owner")).status_code == 422


def test_non_owner_blocked_and_owner_protected(client):
    c = client
    owner = set_role(c, "owner", AppRole.OWNER)
    set_role(c, "bob", AppRole.ADMIN)
    assert c.get("/api/v1/admin/members", headers=H("bob")).status_code == 403
    assert c.put(f"/api/v1/admin/members/{owner}/role", json={"role": "member"}, headers=H("bob")).status_code == 403
    assert c.put(f"/api/v1/admin/members/{owner}/role", json={"role": "member"}, headers=H("owner")).status_code == 409
