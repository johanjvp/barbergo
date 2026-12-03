"""
Panel del administrador de UNA barbería.

Todas las consultas filtran por barbershop_id; el permiso sobre esa barbería
se valida en la ruta antes de llegar aquí.
"""

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.repositories.admin_repository import AdminRepository

# Colombia no tiene horario de verano.
BOGOTA = timezone(timedelta(hours=-5))

CANCELLED = (
    "CANCELLED_BY_CUSTOMER",
    "CANCELLED_BY_BARBER",
    "CANCELLED_BY_ADMIN"
)

STATUS_GROUPS = {
    "PENDING": ("PENDING",),
    "CONFIRMED": ("CONFIRMED", "IN_PROGRESS"),
    "COMPLETED": ("COMPLETED",),
    "CANCELLED": CANCELLED + ("REJECTED", "NO_SHOW")
}

ACTIONS = {
    "confirm": ("confirm_booking_admin", "confirmed", "Reserva confirmada."),
    "complete": ("complete_booking_admin", "completed", "Reserva completada."),
    "cancel": ("cancel_booking_admin", "cancelled", "Reserva cancelada.")
}

# Las reservas de invitados no tienen usuario: se usan los datos guest_*.
BOOKING_FROM = """
    FROM bookings b
    LEFT JOIN users client ON client.id = b.client_user_id
    JOIN barbers barber ON barber.id = b.barber_id
    JOIN users barber_user ON barber_user.id = barber.user_id
    JOIN services service ON service.id = b.service_id
    JOIN booking_statuses st ON st.id = b.status_id
"""

BOOKING_COLUMNS = """
    b.id, b.start_at, b.end_at, b.service_price, b.customer_notes,
    COALESCE(b.guest_name,
             CONCAT(client.first_name, ' ', client.last_name)) AS client_name,
    COALESCE(b.guest_phone, client.phone) AS client_phone,
    COALESCE(b.guest_email, client.email) AS client_email,
    b.client_user_id IS NULL AS is_guest,
    b.barber_id,
    CONCAT(barber_user.first_name, ' ', barber_user.last_name) AS barber_name,
    service.name AS service_name,
    st.code AS status_code, st.name AS status_name
"""


def _now() -> datetime:
    return datetime.now(BOGOTA).replace(tzinfo=None)


def _booking(row) -> dict:
    item = dict(row)
    item["service_price"] = float(item["service_price"] or 0)
    item["is_guest"] = bool(item["is_guest"])
    return item


class ShopAdminService:

    @staticmethod
    def dashboard(db: Session, barbershop_id: int) -> dict:

        now = _now()
        today = datetime.combine(now.date(), datetime.min.time())
        tomorrow = today + timedelta(days=1)
        month = today.replace(day=1)
        next_month = (month + timedelta(days=32)).replace(day=1)
        week_end = today + timedelta(days=7)
        params = {"shop": barbershop_id}

        def rows(sql: str, **extra):
            return db.execute(text(sql), {**params, **extra}).mappings().all()

        shop = rows("""SELECT id, name, city, neighborhood, is_active
                       FROM barbershops WHERE id = :shop""")[0]

        status_counts = {
            row["code"]: row["total"]
            for row in rows("""SELECT st.code, COUNT(*) AS total
                               FROM bookings b
                               JOIN booking_statuses st ON st.id = b.status_id
                               WHERE b.barbershop_id = :shop
                               GROUP BY st.code""")
        }

        # Reservas del mes y de hoy (sin contar canceladas ni rechazadas).
        month_rows = rows("""SELECT b.start_at, b.service_price, st.code
                             FROM bookings b
                             JOIN booking_statuses st ON st.id = b.status_id
                             WHERE b.barbershop_id = :shop
                               AND b.start_at >= :a AND b.start_at < :z""",
                          a=month, z=next_month)
        dropped = set(CANCELLED) | {"REJECTED"}
        valid = [r for r in month_rows if r["code"] not in dropped]

        week = rows("""SELECT b.start_at FROM bookings b
                       JOIN booking_statuses st ON st.id = b.status_id
                       WHERE b.barbershop_id = :shop
                         AND b.start_at >= :a AND b.start_at < :z
                         AND st.code NOT IN ('CANCELLED_BY_CUSTOMER',
                             'CANCELLED_BY_BARBER', 'CANCELLED_BY_ADMIN',
                             'REJECTED')""",
                    a=today, z=week_end)

        next_days = []
        for offset in range(7):
            day: date = (today + timedelta(days=offset)).date()
            next_days.append({
                "date": day.isoformat(),
                "total": sum(r["start_at"].date() == day for r in week)
            })

        upcoming = rows(f"""SELECT {BOOKING_COLUMNS} {BOOKING_FROM}
                            WHERE b.barbershop_id = :shop
                              AND b.start_at >= :now
                              AND st.code IN ('PENDING', 'CONFIRMED')
                            ORDER BY b.start_at LIMIT 6""", now=now)

        top_services = rows("""SELECT service.name, COUNT(*) AS total
                               FROM bookings b
                               JOIN services service ON service.id = b.service_id
                               JOIN booking_statuses st ON st.id = b.status_id
                               WHERE b.barbershop_id = :shop
                                 AND st.code IN ('PENDING', 'CONFIRMED',
                                     'IN_PROGRESS', 'COMPLETED')
                               GROUP BY service.id, service.name
                               ORDER BY total DESC, service.name LIMIT 5""")

        top_barbers = rows("""SELECT CONCAT(u.first_name, ' ', u.last_name) AS name,
                                     COUNT(b.id) AS total
                              FROM barbers br
                              JOIN users u ON u.id = br.user_id
                              LEFT JOIN bookings b ON b.barber_id = br.id
                                   AND b.start_at >= :a AND b.start_at < :z
                                   AND b.status_id IN (
                                       SELECT id FROM booking_statuses
                                       WHERE code IN ('PENDING', 'CONFIRMED',
                                           'IN_PROGRESS', 'COMPLETED'))
                              WHERE br.barbershop_id = :shop AND br.is_active
                              GROUP BY br.id, u.first_name, u.last_name
                              ORDER BY total DESC, name""",
                           a=month, z=next_month)

        return {
            "barbershop": {**shop, "is_active": bool(shop["is_active"])},
            "today": sum(today <= r["start_at"] < tomorrow for r in valid),
            "month": len(valid),
            "pending": status_counts.get("PENDING", 0),
            "active_barbers": len(top_barbers),
            "revenue_month": float(sum(
                r["service_price"] for r in month_rows if r["code"] == "COMPLETED"
            )),
            "expected_month": float(sum(
                r["service_price"] for r in month_rows
                if r["code"] in ("PENDING", "CONFIRMED", "IN_PROGRESS")
            )),
            "status_groups": {
                group: sum(status_counts.get(code, 0) for code in codes)
                for group, codes in STATUS_GROUPS.items()
            },
            "next_days": next_days,
            "upcoming": [_booking(r) for r in upcoming],
            "top_services": [dict(r) for r in top_services],
            "top_barbers": [dict(r) for r in top_barbers]
        }

    @staticmethod
    def bookings(
        db: Session,
        barbershop_id: int,
        status_group: str = "ALL",
        barber_id: int | None = None,
        search: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        limit: int = 20,
        offset: int = 0
    ) -> dict:

        conditions = ["b.barbershop_id = :shop"]
        params: dict = {"shop": barbershop_id}

        if barber_id:
            conditions.append("b.barber_id = :barber")
            params["barber"] = barber_id

        if date_from:
            conditions.append("b.start_at >= :date_from")
            params["date_from"] = datetime.combine(date_from, datetime.min.time())

        if date_to:
            conditions.append("b.start_at < :date_to")
            params["date_to"] = (
                datetime.combine(date_to, datetime.min.time()) + timedelta(days=1)
            )

        if search and search.strip():
            params["search"] = f"%{search.strip().lower()}%"
            conditions.append("""(
                LOWER(COALESCE(b.guest_name,
                      CONCAT(client.first_name, ' ', client.last_name))) LIKE :search
                OR LOWER(service.name) LIKE :search
                OR LOWER(CONCAT(barber_user.first_name, ' ',
                                barber_user.last_name)) LIKE :search
            )""")

        # Los contadores respetan los filtros, menos el de estado.
        grouped = db.execute(
            text(f"""SELECT st.code, COUNT(*) AS total {BOOKING_FROM}
                     WHERE {' AND '.join(conditions)} GROUP BY st.code"""),
            params
        ).mappings().all()
        by_code = {row["code"]: row["total"] for row in grouped}
        counts = {
            group: sum(by_code.get(code, 0) for code in codes)
            for group, codes in STATUS_GROUPS.items()
        }
        counts["ALL"] = sum(by_code.values())

        if status_group in STATUS_GROUPS:
            # Códigos fijos definidos arriba; no vienen del usuario.
            codes = ", ".join(f"'{code}'" for code in STATUS_GROUPS[status_group])
            conditions.append(f"st.code IN ({codes})")

        items = db.execute(
            text(f"""SELECT {BOOKING_COLUMNS} {BOOKING_FROM}
                     WHERE {' AND '.join(conditions)}
                     ORDER BY b.start_at DESC, b.id DESC
                     LIMIT :limit OFFSET :offset"""),
            {**params, "limit": limit, "offset": offset}
        ).mappings().all()

        return {
            "items": [_booking(r) for r in items],
            "total": counts.get(status_group, counts["ALL"]),
            "counts": counts
        }

    @staticmethod
    def change_status(
        db: Session,
        barbershop_id: int,
        booking_id: int,
        action: str
    ) -> dict:

        if action not in ACTIONS:
            raise HTTPException(status_code=404, detail="Acción no válida.")

        # La reserva debe pertenecer a la barbería autorizada.
        belongs = db.execute(
            text("""SELECT 1 FROM bookings
                    WHERE id = :id AND barbershop_id = :shop"""),
            {"id": booking_id, "shop": barbershop_id}
        ).scalar()

        if not belongs:
            raise HTTPException(status_code=404, detail="Reserva no encontrada.")

        method, flag, message = ACTIONS[action]
        result = getattr(AdminRepository, method)(db=db, booking_id=booking_id)

        if result is None:
            raise HTTPException(status_code=404, detail="Reserva no encontrada.")

        if result.get(flag) is False:
            raise HTTPException(
                status_code=409,
                detail="La reserva no permite esa acción en su estado actual."
            )

        return {"message": message}

    @staticmethod
    def barbers(db: Session, barbershop_id: int) -> dict:

        now = _now()
        month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        next_month = (month + timedelta(days=32)).replace(day=1)
        params = {"shop": barbershop_id}

        def rows(sql: str, **extra):
            return db.execute(text(sql), {**params, **extra}).mappings().all()

        barbers = rows("""
            SELECT br.id, u.first_name, u.last_name, u.email, u.phone,
                   br.bio, br.years_experience, br.accepts_home_service,
                   br.is_active,
                   (SELECT COUNT(*) FROM bookings b
                    JOIN booking_statuses st ON st.id = b.status_id
                    WHERE b.barber_id = br.id
                      AND b.start_at >= :a AND b.start_at < :z
                      AND st.code IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS',
                          'COMPLETED')) AS month_bookings
            FROM barbers br
            JOIN users u ON u.id = br.user_id
            WHERE br.barbershop_id = :shop
            ORDER BY br.is_active DESC, u.first_name, u.last_name""",
                       a=month, z=next_month)

        links = rows("""SELECT bs.barber_id, bs.service_id
                        FROM barber_services bs
                        JOIN barbers br ON br.id = bs.barber_id
                        WHERE br.barbershop_id = :shop""")

        schedules = rows("""SELECT s.barber_id, s.day_of_week, s.start_time,
                                   s.end_time, s.is_working
                            FROM barber_schedules s
                            JOIN barbers br ON br.id = s.barber_id
                            WHERE br.barbershop_id = :shop
                            ORDER BY s.day_of_week""")

        services = rows("""SELECT id, name FROM services
                           WHERE barbershop_id = :shop AND is_active
                           ORDER BY name""")

        return {
            "barbers": [
                {
                    **row,
                    "is_active": bool(row["is_active"]),
                    "accepts_home_service": bool(row["accepts_home_service"]),
                    "service_ids": [
                        l["service_id"] for l in links if l["barber_id"] == row["id"]
                    ],
                    "schedules": [
                        {
                            "day_of_week": s["day_of_week"],
                            "start_time": s["start_time"],
                            "end_time": s["end_time"],
                            "is_working": bool(s["is_working"])
                        }
                        for s in schedules if s["barber_id"] == row["id"]
                    ]
                }
                for row in barbers
            ],
            "services": [dict(r) for r in services]
        }
