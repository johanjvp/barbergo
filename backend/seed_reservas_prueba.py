"""
Reservas de PRUEBA entre el 2 y el 24 de diciembre, repartidas entre los barberos existentes.

  * Todo es ficticio (correos @example.com) y las reservas llevan la marca [PRUEBA].
  * No se envían correos: los recordatorios quedan marcados como ya enviados.
  * Las completadas solo pueden ser anteriores a la hora actual.
  * El cliente se crea con una clave aleatoria; ponles la tuya con --claves.

Uso (desde la carpeta backend):
    .venv/Scripts/python seed_reservas_prueba.py            # crea los datos
    .venv/Scripts/python seed_reservas_prueba.py --diarias  # mínimo 3 por barbero y día laboral
    .venv/Scripts/python seed_reservas_prueba.py --diarias --simular  # solo muestra qué haría
    .venv/Scripts/python seed_reservas_prueba.py --rehacer  # borra las de prueba y las vuelve a crear
    .venv/Scripts/python seed_reservas_prueba.py --claves   # define las contraseñas
    .venv/Scripts/python seed_reservas_prueba.py --borrar   # borra reservas y desactiva el cliente
"""

import argparse
import getpass
import random
import secrets
import sys
from datetime import date, datetime, timedelta

from sqlalchemy import text

from app.core.security import hash_password
from app.db.session import engine

CLIENT_EMAIL = "cliente.prueba@example.com"
# Barbero de demostración que ya existía, habilitado para iniciar sesión.
BARBER_EMAIL = "barbero.demo@example.com"
MARK = "[PRUEBA]"
FIRST_DAY, LAST_DAY = date(2026, 12, 2), date(2026, 12, 24)
PLAN = {"COMPLETED": 10, "CONFIRMED": 17, "PENDING": 15, "CANCELLED": 8}
GUESTS = ["Laura Gómez", "Mateo Ríos", "Daniela Pérez", "Samuel Castro", "Valentina Mora",
          "Tomás Herrera", "Sara Villalba", "Julián Ortiz", "Camila Núñez", "Andrés Polo"]


INSERT_BOOKING = """
INSERT INTO bookings (
    client_user_id, barbershop_id, barber_id, service_id, status_id,
    start_at, end_at, service_price, customer_notes,
    guest_name, guest_phone, guest_email, manage_token, contact_verified_at,
    reminder_24h_sent_at, reminder_2h_sent_at,
    payment_method, payment_status, payment_confirmed_at)
VALUES (
    :client, :shop, :barber, :service, :status,
    :start, :end, :price, :notes,
    :gname, :gphone, :gemail, :token, :verified,
    :now, :now, 'CASH', :pstatus, :paid_at)
"""


def rows(c, sql, **params):
    return c.execute(text(sql), params).mappings().all()


def one(c, sql, **params):
    return c.execute(text(sql), params).scalar()


def create_user(c, email, first, last, role):
    user_id = one(c, "SELECT id FROM users WHERE email=:e", e=email)
    if user_id is None:
        user_id = one(c, """INSERT INTO users (first_name, last_name, email, password_hash, phone)
                            VALUES (:f, :l, :e, :p, '300 000 0000') RETURNING id""",
                      f=first, l=last, e=email, p=hash_password(secrets.token_urlsafe(32)))
        c.execute(text("INSERT INTO user_roles (user_id, role_id) SELECT :u, id FROM roles WHERE name=:r"),
                  {"u": user_id, "r": role})
    else:
        c.execute(text("UPDATE users SET is_active=TRUE WHERE id=:u"), {"u": user_id})
    return user_id


def free_slots(c, barber, service, taken, rng):
    """Horarios válidos: dentro del turno, sin descansos, bloqueos ni cruces."""
    minutes = timedelta(minutes=service["duration_minutes"])
    day = FIRST_DAY
    while day <= LAST_DAY:
        dow = day.isoweekday()
        shift = rows(c, """SELECT start_time, end_time FROM barber_schedules
                           WHERE barber_id=:b AND day_of_week=:d AND is_working""", b=barber, d=dow)
        if shift and shift[0]["start_time"]:
            breaks = rows(c, """SELECT start_time, end_time FROM barbershop_breaks
                                WHERE barbershop_id=:s AND day_of_week=:d AND is_active""",
                          s=service["barbershop_id"], d=dow)
            start = datetime.combine(day, shift[0]["start_time"])
            close = datetime.combine(day, shift[0]["end_time"])
            while start + minutes <= close:
                end = start + minutes
                busy = taken + [(datetime.combine(day, b["start_time"]), datetime.combine(day, b["end_time"]))
                                for b in breaks]
                if all(end <= a or start >= z for a, z in busy):
                    yield start, end
                start += timedelta(minutes=30)
        day += timedelta(days=1)


def seed(c):
    if one(c, "SELECT count(*) FROM bookings WHERE customer_notes LIKE :m", m=f"{MARK}%"):
        sys.exit("Ya hay reservas de prueba. Usa --borrar antes de volver a crearlas.")

    rng = random.Random(24)
    now = datetime.now()
    client_id = create_user(c, CLIENT_EMAIL, "Cliente", "Prueba", "CLIENT")
    status = {r["code"]: r["id"] for r in rows(c, "SELECT id, code FROM booking_statuses")}
    # Solo barberos que ya existen.
    barbers = [r["id"] for r in rows(c, """SELECT b.id FROM barbers b
                                           JOIN barbershops s ON s.id=b.barbershop_id
                                           JOIN users u ON u.id=b.user_id
                                           WHERE b.is_active AND s.is_active AND u.is_active
                                           ORDER BY b.id""")]
    rng.shuffle(barbers)

    wanted = [kind for kind, n in PLAN.items() for _ in range(n)]
    created = {kind: 0 for kind in PLAN}

    for index, kind in enumerate(wanted):
        # Por turnos, para repartir parejo. 1 de cada 3 va al cliente de prueba.
        preferred = barbers[index % len(barbers)]
        for barber in [preferred] + rng.sample(barbers, len(barbers)):
            service = rng.choice(rows(c, """SELECT s.id, s.price, s.duration_minutes, s.barbershop_id
                                            FROM services s JOIN barber_services bs ON bs.service_id=s.id
                                            WHERE bs.barber_id=:b AND s.is_active ORDER BY s.id""", b=barber))
            taken = [(r["start_at"], r["end_at"]) for r in rows(
                c, """SELECT start_at, end_at FROM bookings WHERE barber_id=:b
                      UNION ALL SELECT start_at, end_at FROM barber_blocks WHERE barber_id=:b""", b=barber)]
            slots = list(free_slots(c, barber, service, taken, rng))
            if kind == "COMPLETED":
                slots = [s for s in slots if s[1] <= now]
            elif kind != "CANCELLED":
                slots = [s for s in slots if s[0] > now + timedelta(hours=1)]
            if slots:
                break
        else:
            continue

        start, end = rng.choice(slots)
        registered = index % 3 == 0
        guest = None if registered else rng.choice(GUESTS)
        code = rng.choice(["CANCELLED_BY_CUSTOMER", "CANCELLED_BY_BARBER"]) if kind == "CANCELLED" else kind
        paid = kind == "COMPLETED"

        c.execute(text(INSERT_BOOKING), {
            "client": client_id if registered else None,
            "shop": service["barbershop_id"], "barber": barber, "service": service["id"],
            "status": status[code], "start": start, "end": end, "price": service["price"],
            "notes": f"{MARK} reserva de ejemplo",
            "gname": guest,
            "gphone": "300 000 0000" if guest else None,
            "gemail": f"invitado{index}@example.com" if guest else None,
            "token": secrets.token_urlsafe(24) if guest else None,
            "verified": now if guest else None,
            "now": now,
            "pstatus": "PAID" if paid else "PENDING",
            "paid_at": end if paid else None,
        })
        created[kind] += 1

    print("Reservas creadas:", created, "total", sum(created.values()))
    print("Cliente de prueba:", CLIENT_EMAIL)


PER_DAY = 3
NAMES = ["Laura", "Mateo", "Daniela", "Samuel", "Valentina", "Tomás", "Sara", "Julián", "Camila",
         "Andrés", "Isabella", "Sebastián", "Mariana", "Nicolás", "Gabriela", "Felipe"]
SURNAMES = ["Gómez", "Ríos", "Pérez", "Castro", "Mora", "Herrera", "Villalba", "Ortiz", "Núñez",
            "Polo", "Barrios", "Cantillo", "De la Hoz", "Marimón"]


def seed_daily(c):
    """Completa hasta PER_DAY reservas activas por barbero en cada día que trabaja.

    Se puede repetir: solo agrega lo que falte. Los días sin turno no se llenan.
    """
    rng = random.Random(3)
    now = datetime.now()
    client_id = create_user(c, CLIENT_EMAIL, "Cliente", "Prueba", "CLIENT")
    status = {r["code"]: r["id"] for r in rows(c, "SELECT id, code FROM booking_statuses")}

    # Todo se lee una sola vez: la base es remota.
    barbers = rows(c, """SELECT b.id, b.barbershop_id FROM barbers b
                         JOIN barbershops s ON s.id=b.barbershop_id
                         JOIN users u ON u.id=b.user_id
                         WHERE b.is_active AND s.is_active AND u.is_active ORDER BY b.id""")
    services, shifts, breaks, taken, count = {}, {}, {}, {}, {}
    for r in rows(c, """SELECT bs.barber_id, s.id, s.price, s.duration_minutes FROM services s
                        JOIN barber_services bs ON bs.service_id=s.id WHERE s.is_active
                        ORDER BY bs.barber_id, s.id"""):
        services.setdefault(r["barber_id"], []).append(r)
    for r in rows(c, """SELECT barber_id, day_of_week, start_time, end_time FROM barber_schedules
                        WHERE is_working AND start_time IS NOT NULL"""):
        shifts[r["barber_id"], r["day_of_week"]] = (r["start_time"], r["end_time"])
    for r in rows(c, """SELECT barbershop_id, day_of_week, start_time, end_time
                        FROM barbershop_breaks WHERE is_active"""):
        breaks.setdefault((r["barbershop_id"], r["day_of_week"]), []).append((r["start_time"], r["end_time"]))
    for r in rows(c, """SELECT k.barber_id, k.start_at, k.end_at FROM bookings k
                        JOIN booking_statuses st ON st.id=k.status_id
                        WHERE k.end_at >= :a AND st.code NOT LIKE 'CANCELLED%'""", a=FIRST_DAY):
        taken.setdefault(r["barber_id"], []).append((r["start_at"], r["end_at"]))
        key = r["barber_id"], r["start_at"].date()
        count[key] = count.get(key, 0) + 1
    for r in rows(c, "SELECT barber_id, start_at, end_at FROM barber_blocks WHERE end_at >= :a", a=FIRST_DAY):
        taken.setdefault(r["barber_id"], []).append((r["start_at"], r["end_at"]))

    new, short, days = [], 0, 0
    day = FIRST_DAY
    while day <= LAST_DAY:
        dow = day.isoweekday()
        with_client = False  # el cliente de prueba: máximo una cita nueva por día
        for barber in rng.sample(barbers, len(barbers)):
            bid, shop = barber["id"], barber["barbershop_id"]
            if (bid, dow) not in shifts or bid not in services:
                continue
            days += 1
            opening, closing = (datetime.combine(day, t) for t in shifts[bid, dow])
            busy = taken.get(bid, []) + [(datetime.combine(day, a), datetime.combine(day, z))
                                         for a, z in breaks.get((shop, dow), [])]
            for _ in range(PER_DAY - count.get((bid, day), 0)):
                options = []
                for service in services[bid]:
                    minutes = timedelta(minutes=service["duration_minutes"])
                    start = opening
                    while start + minutes <= closing:
                        end = start + minutes
                        if all(end <= a or start >= z for a, z in busy):
                            options.append((service, start, end))
                        start += timedelta(minutes=30)
                if not options:
                    short += 1
                    continue
                service, start, end = rng.choice(options)
                busy.append((start, end))

                if end <= now:
                    code = "COMPLETED"
                elif start <= now:
                    code = "CONFIRMED"
                else:
                    code = "CONFIRMED" if rng.random() < 0.7 else "PENDING"
                registered = not with_client
                with_client = True
                guest = None if registered else f"{rng.choice(NAMES)} {rng.choice(SURNAMES)}"
                paid = code == "COMPLETED"
                new.append({
                    "client": client_id if registered else None,
                    "shop": shop, "barber": bid, "service": service["id"], "status": status[code],
                    "start": start, "end": end, "price": service["price"],
                    "notes": f"{MARK} agenda diaria",
                    "gname": guest,
                    "gphone": "300 000 0000" if guest else None,
                    "gemail": f"agenda{len(new)}@example.com" if guest else None,
                    "token": secrets.token_urlsafe(24) if guest else None,
                    "verified": now if guest else None,
                    "now": now,
                    "pstatus": "PAID" if paid else "PENDING",
                    "paid_at": end if paid else None,
                    "code": code,
                })
        day += timedelta(days=1)

    if new:
        c.execute(text(INSERT_BOOKING), new)

    totals = {}
    for booking in new:
        totals[booking["code"]] = totals.get(booking["code"], 0) + 1
    print("Barberos:", len(barbers), "| días-barbero laborales:", days)
    print("Reservas agregadas:", totals, "total", len(new), "| sin espacio:", short)

    # Comprobación sobre lo que quedó en la base.
    found = {(r["barber_id"], r["day"]): r["n"] for r in rows(
        c, """SELECT k.barber_id, CAST(k.start_at AS DATE) AS day, count(*) AS n FROM bookings k
              JOIN booking_statuses st ON st.id=k.status_id
              WHERE st.code NOT LIKE 'CANCELLED%' AND k.start_at >= :a AND k.start_at < :z
              GROUP BY 1, 2""", a=FIRST_DAY, z=LAST_DAY + timedelta(days=1))}
    below = 0
    day = FIRST_DAY
    while day <= LAST_DAY:
        below += sum((b["id"], day.isoweekday()) in shifts and found.get((b["id"], day), 0) < PER_DAY
                     for b in barbers)
        day += timedelta(days=1)
    overlaps = one(c, """SELECT count(*) FROM bookings a JOIN bookings b
                         ON a.barber_id=b.barber_id AND a.id<b.id AND a.start_at<b.end_at AND b.start_at<a.end_at
                         JOIN booking_statuses x ON x.id=a.status_id JOIN booking_statuses y ON y.id=b.status_id
                         WHERE x.code NOT LIKE 'CANCELLED%' AND y.code NOT LIKE 'CANCELLED%'
                         AND a.start_at >= :a""", a=FIRST_DAY)
    print("Días-barbero con menos de", PER_DAY, "reservas:", below, "| cruces de horario:", overlaps)


def set_passwords(c):
    existing = [r["email"] for r in rows(c, "SELECT email FROM users WHERE email IN (:a, :b)",
                                         a=CLIENT_EMAIL, b=BARBER_EMAIL)]
    for email in existing:
        password = getpass.getpass(f"Contraseña para {email} (mínimo 8): ")
        if len(password) < 8 or password != getpass.getpass("Repítela: "):
            sys.exit("Muy corta o no coincide. No se cambió ninguna contraseña.")
        done = c.execute(text("UPDATE users SET password_hash=:p WHERE email=:e"),
                         {"p": hash_password(password), "e": email}).rowcount
        if not done:
            sys.exit("La cuenta no existe: ejecuta primero el script sin opciones.")
    print("Contraseñas guardadas.")


def delete(c):
    total = c.execute(text("DELETE FROM bookings WHERE customer_notes LIKE :m"), {"m": f"{MARK}%"}).rowcount
    c.execute(text("UPDATE users SET is_active=FALSE WHERE email=:e"), {"e": CLIENT_EMAIL})
    print(f"Borradas {total} reservas de prueba; el cliente de prueba quedó desactivado.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Datos de prueba de reservas")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--claves", action="store_true")
    group.add_argument("--borrar", action="store_true")
    group.add_argument("--rehacer", action="store_true")
    group.add_argument("--diarias", action="store_true")
    parser.add_argument("--simular", action="store_true", help="deshace todo al terminar")
    args = parser.parse_args()

    # Una sola transacción: si algo falla, no queda nada a medias.
    with engine.connect() as connection, connection.begin() as transaction:
        if args.rehacer:
            gone = connection.execute(text("DELETE FROM bookings WHERE customer_notes LIKE :m"),
                                      {"m": f"{MARK}%"}).rowcount
            print("Reservas de prueba borradas:", gone)
        action = (set_passwords if args.claves else delete if args.borrar
                  else seed_daily if args.diarias else seed)
        action(connection)
        if args.simular:
            transaction.rollback()
            print("SIMULACIÓN: no se guardó nada.")
