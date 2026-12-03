"""
Un usuario administrador por barbería.

Crea una cuenta solo para las barberías que no tengan ya un administrador
asignado. Las cuentas nuevas quedan con una clave aleatoria que nadie conoce.

Uso (desde la carpeta backend):
    .venv/Scripts/python crear_admins_barberias.py            # crea los que falten y los lista
    .venv/Scripts/python crear_admins_barberias.py --claves   # define UNA clave para las cuentas @example.com

Para la clave de una sola cuenta:  .venv/Scripts/python cambiar_clave.py correo
"""

import argparse
import getpass
import re
import secrets
import sys
import unicodedata

from sqlalchemy import text

from app.core.security import hash_password
from app.db.session import engine

DOMAIN = "@example.com"


def slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def admins(c):
    return c.execute(text("""
        SELECT s.id, s.name, u.email
        FROM barbershops s
        LEFT JOIN barbershop_admins ba ON ba.barbershop_id = s.id AND ba.is_active
        LEFT JOIN users u ON u.id = ba.user_id AND u.is_active
        ORDER BY s.id, u.email""")).mappings().all()


def create_missing(c):
    covered = {r["id"] for r in admins(c) if r["email"]}

    for shop in c.execute(text("SELECT id, name FROM barbershops ORDER BY id")).mappings().all():
        if shop["id"] in covered:
            continue

        email = f"admin.{slug(shop['name'])}{DOMAIN}"

        if c.execute(text("SELECT 1 FROM users WHERE email=:e"), {"e": email}).scalar():
            print(f"{email} ya existe sin asignación activa; revísalo a mano.")
            continue

        user_id = c.execute(text("""
            INSERT INTO users (first_name, last_name, email, password_hash)
            VALUES ('Admin', :l, :e, :p) RETURNING id"""),
            {"l": shop["name"][:100], "e": email,
             "p": hash_password(secrets.token_urlsafe(32))}).scalar()

        c.execute(text("""INSERT INTO user_roles (user_id, role_id)
                          SELECT :u, id FROM roles WHERE name='BARBERSHOP_ADMIN'"""),
                  {"u": user_id})
        c.execute(text("""INSERT INTO barbershop_admins (user_id, barbershop_id, is_active)
                          VALUES (:u, :s, TRUE)"""),
                  {"u": user_id, "s": shop["id"]})
        print("Creado:", email)


def set_password(c):
    emails = [r["email"] for r in admins(c) if r["email"] and r["email"].endswith(DOMAIN)]

    if not emails:
        sys.exit("No hay cuentas de prueba. Ejecuta primero el script sin opciones.")

    print("Se usará la misma clave de PRUEBA en:", *emails, sep="\n  ")
    password = getpass.getpass("Contraseña (mínimo 8): ")

    if not 8 <= len(password) <= 128 or password != getpass.getpass("Repítela: "):
        sys.exit("Muy corta, muy larga o no coincide. No se cambió nada.")

    for email in emails:
        c.execute(text("""UPDATE users SET password_hash=:p, updated_at=CURRENT_TIMESTAMP
                          WHERE email=:e"""), {"p": hash_password(password), "e": email})

    print(f"Contraseña guardada en {len(emails)} cuentas.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Administradores por barbería")
    parser.add_argument("--claves", action="store_true")
    args = parser.parse_args()

    # Una sola transacción: si algo falla, no queda nada a medias.
    with engine.begin() as connection:
        if args.claves:
            set_password(connection)
        else:
            create_missing(connection)
            print("\nAdministradores por barbería:")
            for row in admins(connection):
                print(f"  {row['id']:>2}  {row['name']:<26} {row['email'] or '(sin administrador)'}")
