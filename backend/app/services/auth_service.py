from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings

from app.core.exceptions import (
    EmailAlreadyRegisteredError,
    DefaultRoleNotFoundError,
    InvalidCredentialsError,
    InactiveUserError
)

from app.core.security import (
    hash_password,
    verify_password,
    create_access_token
)

from app.repositories.user_repository import (
    UserRepository
)

from app.models.user_model import User
from app.schemas.user_schema import (
    UserRegister,
    UserProfileUpdate,
    PasswordChange
)
from app.schemas.auth_schema import LoginRequest


class AuthService:

    # =====================================================
    # REGISTRO
    # =====================================================

    @staticmethod
    def register_client(
        db: Session,
        data: UserRegister
    ):

        email = data.email.lower()

        existing_user = UserRepository.get_by_email(
            db,
            email
        )

        if existing_user:
            raise EmailAlreadyRegisteredError()

        client_role = UserRepository.get_role_by_name(
            db,
            "CLIENT"
        )

        if not client_role:
            raise DefaultRoleNotFoundError()

        try:

            hashed_password = hash_password(
                data.password
            )

            user = UserRepository.create(
                db,
                first_name=data.first_name,
                last_name=data.last_name,
                email=email,
                password_hash=hashed_password,
                phone=data.phone
            )

            user.roles.append(client_role)

            db.commit()

            db.refresh(user)

            return user

        except SQLAlchemyError:

            db.rollback()

            raise


    # =====================================================
    # LOGIN
    # =====================================================

    @staticmethod
    def login(
        db: Session,
        data: LoginRequest
    ):

        email = data.email.lower()

        user = UserRepository.get_by_email(
            db,
            email
        )

        # No decimos si falló el correo
        # o la contraseña.
        if not user:
            raise InvalidCredentialsError()

        if not verify_password(
            data.password,
            user.password_hash
        ):
            raise InvalidCredentialsError()

        if not user.is_active:
            raise InactiveUserError()

        access_token = create_access_token(
            user.id
        )

        return {
            "access_token": access_token,
            "token_type": "bearer",
            "expires_in":
                settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60
        }


    # =====================================================
    # ACTUALIZAR PERFIL
    # =====================================================

    @staticmethod
    def update_profile(
        db: Session,
        user: User,
        data: UserProfileUpdate
    ):

        email = data.email.lower()
        phone = data.phone or None

        if email != user.email.lower():

            # El correo sirve para iniciar sesión:
            # cambiarlo exige confirmar la contraseña.
            if not data.current_password or not verify_password(
                data.current_password,
                user.password_hash
            ):
                raise InvalidCredentialsError()

            existing_user = UserRepository.get_by_email(db, email)

            if existing_user and existing_user.id != user.id:
                raise EmailAlreadyRegisteredError()

            user.email = email
            user.email_verified = False

        if phone != user.phone:
            user.phone = phone
            user.phone_verified = False

        user.first_name = data.first_name
        user.last_name = data.last_name
        user.updated_at = func.current_timestamp()

        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise EmailAlreadyRegisteredError()
        except SQLAlchemyError:
            db.rollback()
            raise

        db.refresh(user)

        return user


    # =====================================================
    # CAMBIAR CONTRASEÑA
    # =====================================================

    @staticmethod
    def change_password(
        db: Session,
        user: User,
        data: PasswordChange
    ):

        if not verify_password(
            data.current_password,
            user.password_hash
        ):
            raise InvalidCredentialsError()

        user.password_hash = hash_password(data.new_password)
        user.updated_at = func.current_timestamp()

        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            raise
