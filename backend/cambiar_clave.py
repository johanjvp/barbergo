"""
Valida la contraseña de un usuario y, si quieres, la cambia.

La contraseña se escribe en la terminal (no se ve) y nunca se guarda en texto.

Uso (desde la carpeta backend):
    .venv/Scripts/python cambiar_clave.py correo@dominio.com
"""

import argparse
import getpass
import sys

from sqlalchemy import text

from app.core.security import hash_password, verify_password
from app.db.session import engine


def ask(prompt: str) -> bool:
    return input(f"{prompt} (s/n): ").strip().lower().startswith("s")


parser = argparse.ArgumentParser(description="Validar o cambiar una contraseña")
parser.add_argument("correo")
email = parser.parse_args().correo.strip().lower()

with engine.connect() as c:
    user = c.execute(text("""SELECT id, password_hash, is_active FROM users
                             WHERE lower(email)=:e"""), {"e": email}).mappings().first()
    if not user:
        sys.exit("No existe un usuario con ese correo.")
    roles = [r[0] for r in c.execute(text("""SELECT r.name FROM user_roles ur
                                             JOIN roles r ON r.id=ur.role_id
                                             WHERE ur.user_id=:u"""), {"u": user["id"]})]

print(f"Cuenta: {email} | activa: {'sí' if user['is_active'] else 'no'} | roles: {', '.join(roles) or 'ninguno'}")

current = getpass.getpass("Contraseña a validar (Enter para omitir): ")
if current:
    ok = verify_password(current, user["password_hash"])
    print("La contraseña es CORRECTA." if ok else "La contraseña NO es correcta.")

if not ask("¿Quieres cambiarla?"):
    sys.exit(0)

new = getpass.getpass("Nueva contraseña (mínimo 8): ")
if not 8 <= len(new) <= 128:
    sys.exit("Debe tener entre 8 y 128 caracteres. No se cambió nada.")
if new != getpass.getpass("Repítela: "):
    sys.exit("No coinciden. No se cambió nada.")

with engine.begin() as c:
    c.execute(text("""UPDATE users SET password_hash=:p, updated_at=CURRENT_TIMESTAMP
                      WHERE id=:u"""), {"p": hash_password(new), "u": user["id"]})

print("Contraseña actualizada.")
