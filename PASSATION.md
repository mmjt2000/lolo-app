📋 PASSATION DE PROJET — LOLO Servicios y Movilidad
Date : 25 décembre 2026
Porteur : Jean Thomas (ingénieur RF, fondateur LOLO)
Localisation : Québec, Canada (développement) → Querétaro, Mexique (marché cible)
Objectif : MVP de plateforme multiservices (VTC + Nettoyage) — démo investisseur / pilote opérationnel

1. STACK TECHNIQUE
Couche	Technologie
Backend	Python 3.11 + FastAPI + SQLAlchemy + PostgreSQL 15 (PostGIS)
Frontend	React 18 + TypeScript + Vite + Tailwind + Leaflet
Base de données	PostgreSQL 15 + PostGIS (Docker : lolo-app-db-1)
Cache/Messages	Redis (Docker : lolo-app-redis-1)
Routing	OSRM public (router.project-osrm.org)
Paiement	Conekta (MX) — carte/OXXO/SPEI/Efectivo
Temps réel	WebSocket (FastAPI) + polling HTTP
Auth	JWT (HS256) + bcrypt (passlib)
Migrations	Alembic (baseline en place)
Tests	Pytest (5 tests, 5/5 passed)
Environnement	Windows 11, localhost, Chrome
2. STRUCTURE DU PROJET
text
C:\Dev\lolo-app\
├── backend\
│   ├── app\
│   │   ├── main.py                 # FastAPI + WebSockets + load_dotenv
│   │   ├── database.py             # engine SQLAlchemy
│   │   ├── websocket_manager.py    # ConnectionManager
│   │   └── routers\
│   │       ├── auth.py             # JWT passager
│   │       ├── rides.py            # quote, create, pending, state, rate, accept-driver, reject-driver, sos, track
│   │       ├── rides_driver.py     # accept, en_route, arrived, board, start_trip, finish_trip, confirm_payment
│   │       ├── drivers.py          # login, stats, location, demand-heatmap
│   │       ├── payments.py         # create-order (Conekta)
│   │       ├── admin.py            # KPIs, drivers, active-rides, activity, alerts, limpieza, sos
│   │       ├── services.py         # quote, bookings, pay, rate (Limpieza)
│   │       ├── history.py          # historique
│   │       ├── notifications.py
│   │       ├── referral.py
│   │       └── webhook.py
│   ├── alembic\                    # migrations versionnées
│   ├── tests\
│   │   └── test_workflow.py        # 5 tests pytest
│   └── venv\
└── frontend\
    ├── src\
    │   ├── App.tsx                 # Passager VTC (/)
    │   ├── Chauffeur.tsx           # Chauffeur VTC (/chauffeur)
    │   ├── Admin.tsx               # Admin (/admin)
    │   ├── Limpieza.tsx            # Passager Limpieza (/limpieza)
    │   ├── Prestataire.tsx         # Prestataire Limpieza (/prestataire)
    │   ├── Track.tsx               # Suivi live public (/track/:ride_id)
    │   ├── main.tsx                # Routing par pathname
    │   └── index.css
    └── public\
        ├── lolo-banner.png         # LOGO OFFICIEL
        ├── lolo-icon.svg
        ├── favicon.svg
        └── manifest.json
3. LES 6 INTERFACES OPÉRATIONNELLES
Interface	URL	Rôle
🚕 Passager VTC	http://localhost:5173/	Commander un trajet (Express / Económico / Compartido)
🚗 Chauffeur VTC	http://localhost:5173/chauffeur	Disponible/Indisponible + gains + heatmap + workflow 8 états
🧹 Passager Limpieza	http://localhost:5173/limpieza	Réserver un nettoyage + paiement + notation
🧼 Prestataire Limpieza	http://localhost:5173/prestataire	Recevoir + exécuter les réservations
👨‍💼 Admin	http://localhost:5173/admin	KPIs + chauffeurs + VTC + Limpieza + SOS + alertes
🔗 Suivi live	http://localhost:5173/track/:ride_id	Suivi public sans login (partage à un proche)
4. COMPTES DE TEST
Rôle	Email	Mot de passe	Notes
Admin	admin@lolo.mx	admin123	Accès /admin
Chauffeur Ines	ines@gmail.com	1234	Véhicule : Nissan Versa · Blanco · QRO-2026 · ⭐ 4.8 · Vérifié
Chauffeur Pedro	chofer@lolo.mx	1234	
Chauffeur Carlos	chofer2@lolo.mx	1234	
Prestataire Maria	maria@lolo.mx	1234	Provider ID : 222b122b-13c2-49d6-b14a-fb9fbe23c432
Passager hardcodé	—	—	ID : dd7dfe72-6c7e-494c-9a21-bafa069b1cf0 (test@lolo.mx)
5. COMMANDES DE DÉMARRAGE
Fenêtre 1 : LOLO-BACKEND
powershell
$Host.UI.RawUI.WindowTitle = "LOLO-BACKEND"
cd C:\Dev\lolo-app\backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8000 --reload
Fenêtre 2 : LOLO-FRONTEND
powershell
$Host.UI.RawUI.WindowTitle = "LOLO-FRONTEND"
cd C:\Dev\lolo-app\frontend
npm run dev
Fenêtre 3 : LOLO-CMD
powershell
$Host.UI.RawUI.WindowTitle = "LOLO-CMD"
Docker Desktop
Les conteneurs lolo-app-db-1 (PostGIS) et lolo-app-redis-1 doivent tourner.

6. CE QUI FONCTIONNE (validé en démo)
✅ VTC Passager
Sélection origine/destination par clic carte (Leaflet)

Devis Express / Économico / Compartido (-50%) via OSRM

4 méthodes de paiement : Carte (Conekta test), OXXO, SPEI, Efectivo

Profil chauffeur complet (nom, véhicule, plaque, note, badge Verificado)

Bouton 📞 Appeler + 📤 WhatsApp (partage de trajet)

🆘 SOS - Emergencia (alerte envoyée à l'admin)

🔗 Partage live (/track/:ride_id public, sans login)

Flux driver_proposed : le passager accepte/refuse le chauffeur

Notation 1-5 étoiles + commentaire après finalizado

Écran de confirmation paiement + reset propre

✅ VTC Chauffeur
Login unifié (users avec role='driver')

Bouton 🟢 Disponible / ⚪ Fuera de servicio

Polling /api/rides/pending (1.5s)

Workflow 8 états : solicitado → driver_pro
posed
 → 
conductor_asignado
 → en_camino → llegado → pasajero_abordo → viaje_iniciado → finalizado → pagado

🔥 Zonas (heatmap zones chaudes, rafraîchi 30s)

Route OSRM tracée + animation en mode démo

Écran Gains (voyages, note moyenne, revenus 85%)

Acceptation atomique (UPDATE ... WHERE status)

✅ LOLO Limpieza
Passager : réservation (type, surface, niveau, adresse, date, fréquence)

Admin : assignation manuelle du prestataire

Prestataire : acceptation → démarrage → fin

Passager : paiement (4 méthodes) + notation

Mise à jour automatique de la note prestataire

✅ Admin
KPIs : viajes totaux, pagados, revenus bruts, commission LOLO (15%), note moyenne

7 onglets : Vue d'ensemble, Chauffeurs, Courses actives, Activité, Alertes, Limpieza, SOS

Profil chauffeur complet + historique détaillé

Actions : Approuver, Suspendre/Activer, Assigner prestataire, Résoudre SOS

✅ Infrastructure
Backend FastAPI + WebSocket + polling

PostgreSQL/PostGIS (Docker)

5 tests automatisés Pytest (5/5 passed)

Alembic baseline en place

.env centralisé (JWT_SECRET, CONEKTA_KEY)

7. STATUTS DES COURSES (HARMONISÉS)
Statut	Signification
solicitado	Course créée, en attente de chauffeur
driver_proposed	Chauffeur accepté, en attente d'acceptation passager
conductor_asignado	Passager a accepté le chauffeur
en_camino	Chauffeur en route vers le passager
llegado	Chauffeur arrivé au point de pickup
pasajero_abordo	Passager à bord confirmé
viaje_iniciado	Trajet en cours
finalizado	Trajet terminé, en attente de paiement
pagado	Paiement confirmé
pendiente_pago	En attente de paiement (Limpieza)
cancelado	Annulé
Contrainte CHECK : rides_status_check en base (empêche les statuts anglais).

8. ENDPOINTS BACKEND
Auth / Drivers
POST /api/auth/passenger/register — inscription passager

POST /api/auth/passenger/login — login passager

POST /api/drivers/login — login chauffeur (via users)

GET /api/drivers/stats?driver_id= — stats chauffeur

POST /api/drivers/{driver_id}/status — disponible/offline

GET /api/drivers/demand-heatmap — zones chaudes

VTC (Rides)
POST /api/rides/quote — devis OSRM

POST /api/rides/ — créer course (avec is_shared)

GET /api/rides/pending — polling chauffeur

GET /api/rides/{id}/state — polling passager (avec profil chauffeur)

POST /api/rides/{id}/rate — notation

POST /api/rides/{id}/accept-driver — passager accepte le chauffeur

POST /api/rides/{id}/reject-driver — passager refuse

POST /api/rides/{id}/sos — alerte SOS

GET /api/rides/{id}/track — suivi public

VTC (Driver actions)
POST /api/rides/driver/{id}/accept — accepter (→ driver_proposed)

POST /api/rides/driver/{id}/en_route

POST /api/rides/driver/{id}/arrived

POST /api/rides/driver/{id}/board

POST /api/rides/driver/{id}/start_trip

POST /api/rides/driver/{id}/finish_trip

POST /api/rides/driver/{id}/confirm_payment

Limpieza
POST /api/services/quote — devis nettoyage

POST /api/services/bookings — créer réservation

GET /api/services/bookings/pending?provider_id= — réservations assignées

GET /api/services/bookings/{id}/state — statut

POST /api/services/bookings/{id}/accept — prestataire accepte

POST /api/services/bookings/{id}/start — démarre

POST /api/services/bookings/{id}/finish — termine

POST /api/services/bookings/{id}/pay — paiement

POST /api/services/bookings/{id}/rate — notation

Admin (toutes protégées par require_admin)
POST /api/admin/login — login admin

GET /api/admin/kpis

GET /api/admin/drivers

GET /api/admin/active-rides

GET /api/admin/activity

GET /api/admin/alerts

POST /api/admin/drivers/{id}/suspend | /activate | /approve | /reject

GET /api/admin/drivers/{id}/rides

GET /api/admin/services/bookings

GET /api/admin/providers

POST /api/admin/services/bookings/{id}/assign

GET /api/admin/sos

POST /api/admin/sos/{id}/resolve

WebSockets
WS /ws/{ride_id}?role=driver|passenger — position live

WS /ws/discover — notifications nouvelles courses

9. CE QUI RESTE À FAIRE (priorités)
🔴 Priorité 1 — Sécurité finale (30 min)
Révoquer la clé Conekta exposée (key_o6nQ5oi...) sur le dashboard

Générer une nouvelle clé test et la mettre dans .env

Changer JWT_SECRET dans .env (utiliser openssl rand -hex 32)

Vérifier que .env est dans .gitignore

Corriger auth.py pour utiliser users au lieu de passengers (ou supprimer passengers)

🟠 Priorité 2 — Mise en ligne gratuite (30 min)
Cloudflare Tunnel (cloudflared tunnel --url http://localhost:5173) pour avoir une URL HTTPS publique gratuite

Configurer le proxy Vite pour que le frontend appelle /api au lieu de localhost:8000

OU migrer vers Render + Supabase (gratuit)

🟡 Priorité 3 — Finaliser le suivi live (30 min)
Débugger les marqueurs (origine/destination/chauffeur) sur /track/:ride_id

Ajouter le panneau statut en bas (actuellement caché)

🟢 Priorité 4 — Améliorations
Notifications push

Déploiement VPS + HTTPS (3-4 €/mois)

Tests E2E Playwright

LOLO Hogar (plomberie, réparations)

10. DIFFÉRENCIANTS vs UBER/DIDI
Feature	LOLO	Uber	DiDi
Commission	15%	~25%	~20%
Badge "Conductor Verificado"	✅	❌	❌
Heatmap zones chaudes	✅	❌	❌
Acceptation/refus chauffeur par passager	✅	❌	❌
Partage WhatsApp	✅	⚠️	⚠️
Bouton SOS + admin	✅	⚠️	⚠️
Partage live public	✅	⚠️	⚠️
LOLO Compartido (-50%)	✅	⚠️	⚠️
Multi-services (VTC + Limpieza)	✅	❌	❌
Paiement cash + OXXO + SPEI	✅	⚠️	⚠️
Admin complète	✅	✅	✅
11. LEÇONS APPRISES (à transmettre)
Ne jamais utiliser python -c "..." avec des quotes imbriquées dans PowerShell → toujours écrire un fichier .py temporaire.

Vérifier que Set-Content / Out-File a bien écrit le fichier avant de dire "c'est livré".

Les colonnes DB doivent être créées AVANT que le code les utilise → ALTER TABLE en premier.

Ne pas remplacer les assets officiels par des emojis → utiliser les images du porteur.

React StrictMode double-render → useEffect avec WebSocket doit gérer le cleanup.

Leaflet : appeler invalidateSize() après qu'un div carte devient visible.

OSRM retourne [lng, lat] (pas [lat, lng]) → attention aux inversions.

PowerShell + curl.exe : les guillemets imbriqués cassent → utiliser Invoke-WebRequest avec variable $body.

Token admin en localStorage : après un redémarrage backend (changement JWT_SECRET), il devient invalide → faire localStorage.removeItem('lolo_admin_token'); location.reload();.

Uvicorn --reload sous Windows : peut rester bloqué sur Shutting down → Ctrl+C puis relancer.

12. VARIABLES D'ENVIRONNEMENT (.env backend)
text
JWT_SECRET=lolo_secret_key_2024
CONEKTA_KEY=key_o6nQ5oiTQVKYvterWq9yrAkaBjwXncTr6opSYHHMnGlEjFpBQ9u14DGYY9ldUFWOUD1tfcGZe4DrhjypDMgINdbhjkSqj5JlVIfY
DATABASE_URL=postgresql://lolo_user:lolo_password@localhost:5432/lolo_db
⚠️ Ces secrets sont exposés → à renouveler avant tout déploiement public.

13. RÈGLES DE DÉVELOPPEMENT
À partir de maintenant :

Un seul problème critique traité à la fois.

Une sauvegarde avant chaque modification importante.

Vérification systématique des fichiers réellement écrits.

Tests backend et frontend après chaque correction.

Aucun faux résultat présenté comme fonctionnel.

Conservation du logo officiel LOLO et de la charte graphique.

Interface intégralement en espagnol.

Aucun déploiement commercial avant validation de la sécurité et des obligations réglementaires.

14. CONNAISSANCE POUR LA PROCHAINE IA
Ne pas réécrire App.tsx : il est déjà complet (statuts, notation, profil chauffeur, SOS, partage live).

Ne pas refondre l'ENUM ridestatus : il est inutilisé (colonne rides.status est VARCHAR).

Ne pas supprimer drivers : elle a déjà été supprimée (mais passengers existe encore, utilisée par auth.py).

Le login chauffeur lit users (pas drivers).

La contrainte rides_status_check empêche les statuts anglais → si erreur invalid input value for enum, c'est qu'un ancien code écrit requested/accepted/finished.

Les tests Pytest couvrent : quote, driver login, full cycle, double accept, admin auth.

Alembic est configuré avec psycopg2 + 127.0.0.1 (pas localhost, problème de résolution DNS).