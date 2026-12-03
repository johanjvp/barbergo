from fastapi import (
    APIRouter,
    Depends,
    status
)

from sqlalchemy.orm import Session

from app.controllers.auth_controller import AuthController
from app.db.session import get_db
from app.core.rate_limit import check_rate_limit

from app.dependencies.auth_dependencies import (
    get_current_user
)

from app.models.user_model import User

from app.schemas.user_schema import (
    UserRegister,
    UserResponse,
    UserMeResponse,
    UserProfileUpdate,
    PasswordChange
)

from app.schemas.auth_schema import (
    LoginRequest,
    TokenResponse
)


router = APIRouter(
    prefix="/auth",
    tags=["Autenticación"]
)


# =========================================================
# REGISTRO
# =========================================================

@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register(
    data: UserRegister,
    db: Session = Depends(get_db)
):

    return AuthController.register(
        db,
        data
    )


# =========================================================
# LOGIN
# =========================================================

@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK
)
def login(
    data: LoginRequest,
    db: Session = Depends(get_db)
):

    return AuthController.login(
        db,
        data
    )


# =========================================================
# USUARIO AUTENTICADO
# =========================================================

@router.get(
    "/me",
    response_model=UserMeResponse
)
def get_me(
    current_user: User = Depends(
        get_current_user
    )
):

    return current_user


# =========================================================
# ACTUALIZAR MI PERFIL
# =========================================================

@router.patch(
    "/me",
    response_model=UserMeResponse
)
def update_me(
    data: UserProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    )
):

    check_rate_limit(f"profile:{current_user.id}", max_hits=20, window_seconds=600)

    return AuthController.update_profile(
        db,
        current_user,
        data
    )


# =========================================================
# CAMBIAR MI CONTRASEÑA
# =========================================================

@router.put(
    "/me/password",
    status_code=status.HTTP_204_NO_CONTENT
)
def change_my_password(
    data: PasswordChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    )
):

    check_rate_limit(f"password:{current_user.id}", max_hits=5, window_seconds=600)

    AuthController.change_password(
        db,
        current_user,
        data
    )
