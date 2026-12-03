from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.routes.barbershop_settings_routes import (
    require_barbershop_settings_access
)
from app.services.shop_admin_service import ShopAdminService

# Cada ruta exige permiso sobre la barbería de la URL: plataforma, dueño
# o administrador asignado a esa barbería.
router = APIRouter(
    prefix="/shop-admin/{barbershop_id}",
    tags=["Shop Admin"],
    dependencies=[Depends(require_barbershop_settings_access)]
)


@router.get("/dashboard")
def dashboard(barbershop_id: int, db: Session = Depends(get_db)):
    return ShopAdminService.dashboard(db, barbershop_id)


@router.get("/bookings")
def bookings(
    barbershop_id: int,
    status_group: str = "ALL",
    barber_id: int | None = Query(default=None, ge=1),
    search: str | None = Query(default=None, max_length=80),
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db)
):
    return ShopAdminService.bookings(
        db, barbershop_id, status_group.upper(), barber_id,
        search, date_from, date_to, limit, offset
    )


@router.patch("/bookings/{booking_id}/{action}")
def change_booking_status(
    barbershop_id: int,
    booking_id: int,
    action: str,
    db: Session = Depends(get_db)
):
    return ShopAdminService.change_status(db, barbershop_id, booking_id, action)


@router.get("/barbers")
def barbers(barbershop_id: int, db: Session = Depends(get_db)):
    return ShopAdminService.barbers(db, barbershop_id)
