import bcrypt
from sqlalchemy import create_engine, text
from passlib.context import CryptContext

# Utiliser EXACTEMENT le même pwd_context que le code
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
new_hash = pwd_context.hash("1234")
print("Hash généré:", new_hash)

# Vérifier qu'il est valide immédiatement
assert pwd_context.verify("1234", new_hash), "Hash invalide !"
print("✅ Hash vérifié OK")

# Connexion DB via l'engine de l'app
import sys
sys.path.insert(0, 'app')
from app.database import engine

with engine.begin() as conn:
    r1 = conn.execute(
        text("UPDATE users SET password_hash = :h WHERE email = :e"),
        {"h": new_hash, "e": "ines@gmail.com"},
    )
    print(f"users UPDATE: {r1.rowcount} ligne(s)")

    r2 = conn.execute(
        text("UPDATE drivers SET password_hash = :h WHERE email = :e"),
        {"h": new_hash, "e": "ines@gmail.com"},
    )
    print(f"drivers UPDATE: {r2.rowcount} ligne(s)")

print("✅ Terminé. Testez le login.")