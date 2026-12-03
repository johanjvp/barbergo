from fastapi import HTTPException, status

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    EmailAlreadyRegisteredError,
    DefaultRoleNotFoundError,
    InvalidCredentialsError,
    InactiveUserError
)

from app.models.user_model import User
from app.schemas.user_schema import (
    UserRegister,
    UserProfileUpdate,
    PasswordChange
)
from app.schemas.auth_schema import LoginRequest

from app.services.auth_service import AuthService


class AuthController:

    # =====================================================
    # REGISTRO
    # =====================================================

    @staticmethod
    def register(
        db: Session,
        data: UserRegister
    ):

        try:

            return AuthService.register_client(
                db,
                data
            )

        except EmailAlreadyRegisteredError:

            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El correo ya está registrado."
            )

        except DefaultRoleNotFoundError:

            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No se encuentra configurado el rol CLIENT."
            )

        except SQLAlchemyError as error:

            print("ERROR SQL:", repr(error))

            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible crear el usuario."
            )


    # =====================================================
    # LOGIN
    # =====================================================

    @staticmethod
    def login(
        db: Session,
        data: LoginRequest
    ):

        try:

            return AuthService.login(
                db,
                data
            )

        except InvalidCredentialsError:

            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Correo o contraseña incorrectos."
            )

        except InactiveUserError:

            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="El usuario se encuentra inactivo."
            )


    # =====================================================
    # ACTUALIZAR PERFIL
    # =====================================================

    @staticmethod
    def update_profile(
        db: Session,
        user: User,
        data: UserProfileUpdate
    ):

        try:

            return AuthService.update_profile(db, user, data)

        except InvalidCredentialsError:

            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Para cambiar el correo escribe tu contraseña actual correcta."
            )

        except EmailAlreadyRegisteredError:

            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El correo ya está registrado."
            )

        except SQLAlchemyError as error:

            print("ERROR SQL:", repr(error))

            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible guardar tus datos."
            )


    # =====================================================
    # CAMBIAR CONTRASEÑA
    # =====================================================

    @staticmethod
    def change_password(
        db: Session,
        user: User,
        data: PasswordChange
    ):

        try:

            AuthService.change_password(db, user, data)

        except InvalidCredentialsError:

            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La contraseña actual no es correcta."
            )

        except SQLAlchemyError as error:

            print("ERROR SQL:", repr(error))

            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cambiar la contraseña."
            )
