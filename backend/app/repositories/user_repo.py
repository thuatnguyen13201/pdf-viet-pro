from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.user import GuestSession, Role, User, UserRole


class UserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_email(self, email: str) -> Optional[User]:
        stmt = (
            select(User)
            .options(selectinload(User.user_roles).selectinload(UserRole.role))
            .where(User.email == email.lower(), User.deleted_at.is_(None))
        )
        return self.db.scalar(stmt)

    def get_by_id(self, user_id: uuid.UUID) -> Optional[User]:
        stmt = (
            select(User)
            .options(selectinload(User.user_roles).selectinload(UserRole.role))
            .where(User.id == user_id, User.deleted_at.is_(None))
        )
        return self.db.scalar(stmt)

    def get_or_create_role(self, name: str, description: str) -> Role:
        role = self.db.scalar(select(Role).where(Role.name == name))
        if role is None:
            role = Role(name=name, description=description)
            self.db.add(role)
            self.db.flush()
        return role

    def create_user(self, email: str, password_hash: str, full_name: str) -> User:
        member_role = self.get_or_create_role("member", "Người dùng thành viên PDF VIỆT PRO")
        user = User(
            email=email.lower(),
            password_hash=password_hash,
            full_name=full_name.strip(),
            is_verified=False,
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()

        user_role = UserRole(user_id=user.id, role_id=member_role.id)
        self.db.add(user_role)
        self.db.commit()
        return self.get_by_id(user.id)  # type: ignore[return-value]

    def update_last_login(self, user: User, login_time: datetime) -> None:
        user.last_login_at = login_time
        self.db.add(user)
        self.db.commit()

    def create_guest_session(
        self,
        token_hash: str,
        expires_at: datetime,
        daily_limit: int,
        ip_address: Optional[str],
        user_agent: Optional[str],
    ) -> GuestSession:
        session = GuestSession(
            session_token_hash=token_hash,
            expires_at=expires_at,
            daily_limit=daily_limit,
            daily_usage_count=0,
            ip_address=ip_address,
            user_agent=user_agent[:500] if user_agent else None,
        )
        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)
        return session

    def get_guest_session_by_token_hash(self, token_hash: str) -> Optional[GuestSession]:
        stmt = select(GuestSession).where(GuestSession.session_token_hash == token_hash)
        return self.db.scalar(stmt)

    def increment_guest_usage(self, session: GuestSession) -> GuestSession:
        session.daily_usage_count += 1
        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)
        return session
