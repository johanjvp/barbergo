from sqlalchemy.orm import Session

from app.repositories.barbershop_admin_repository import (
    BarbershopAdminRepository
)


def can_manage_shop(db: Session, barbershop, user) -> bool:
    """Dueño, o administrador con asignación activa a ESA barbería."""

    if barbershop is None:
        return False

    if barbershop.owner_user_id == user.id:
        return True

    if "BARBERSHOP_ADMIN" not in {role.name for role in user.roles}:
        return False

    return BarbershopAdminRepository.has_active_access(
        db=db,
        user_id=user.id,
        barbershop_id=barbershop.id
    )
