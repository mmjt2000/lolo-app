import bcrypt
from sqlalchemy import create_engine, text

# Générer le hash pour '1234'
new_hash = bcrypt.hashpw(b'1234', bcrypt.gensalt(rounds=12)).decode()
print("Nouveau hash:", new_hash)

# Se connecter à la DB (adapter si votre config diffère)
# Essayer d'abord depuis la config de l'app
import sys
sys.path.insert(0, 'app')
try:
    from app.database import engine
except Exception:
    # Fallback : URL standard
    engine = create_engine("postgresql://lolo_user:lolo_pass@localhost:5432/lolo_db")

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

print("✅ Terminé. Testez le login avec ines@gmail.com / 1234")