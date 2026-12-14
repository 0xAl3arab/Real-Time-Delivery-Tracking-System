# Real-Time Delivery Tracking System

Application de gestion et de suivi des livraisons destinée aux administrateurs, aux livreurs et aux destinataires.

## Fonctionnalités

### Administrateur

- Connexion sécurisée avec un compte administrateur.
- Gestion des boutiques, livreurs et colis.
- Affectation, désaffectation et réaffectation des colis.
- Suivi des colis actifs, livrés, échoués et retournés.
- Consultation des motifs d’échec et de l’historique des tentatives.
- Tableau de bord, statistiques, encaissements COD et règlements des boutiques.
- Export CSV de l’historique et des règlements.

### Livreur

- Interface dédiée aux comptes ayant le rôle `DELIVERY`.
- Consultation des colis actifs assignés.
- Téléphone, adresse, montant COD et boutique associés à chaque colis.
- Changement du statut : `PICKED_UP`, `DELIVERED` ou `FAILED`; le démarrage d’une tournée passe les colis en `IN_TRANSIT`.
- Les tournées sont préparées par l’administration; le livreur récupère les colis, démarre une tournée, puis livre les arrêts dans l’ordre indiqué.
- Motif obligatoire pour une livraison échouée.
- Historique personnel des livraisons et tentatives.
- Mise à jour périodique de la position GPS.
- Envoi instantané des statuts et positions via Socket.IO.

### Suivi public

- Recherche d’un colis par son numéro de suivi `DLV-XXXXXXXX`.
- Affichage du statut, de la ville, de la boutique et de la dernière mise à jour.
- Historique public des tentatives sans exposer les données personnelles.
- étapes précédentes mises en évidence et étapes suivantes avec effet flou.
- carte live avec la position du livreur mise à jour par WebSocket.

## Architecture

```text
Frontend : React 19 + Vite
Backend  : Node.js + Express 5
Base     : PostgreSQL 15
Conteneur: Docker Compose
Auth     : JWT dans un cookie HTTP-only
```

## Structure du projet

```text
Backend/
  src/modules/auth       Authentification
  src/modules/courier    Fonctionnalités du livreur
  src/modules/couriers   Administration des livreurs
  src/modules/shops      Gestion des boutiques
  src/modules/packages   Gestion des colis
  src/modules/assignments Affectation des colis
  src/modules/dashboard  Statistiques et exports
  src/modules/tracking   Suivi public
Frontend/
  src/pages              Pages administrateur, livreur et suivi
  src/api                Clients HTTP
  src/context           Contexte d’authentification
```

## Prérequis

- Node.js 18 ou supérieur
- npm
- Docker Desktop
- PostgreSQL 15 fourni par Docker Compose

## Configuration

Créer un fichier `.env` à la racine du projet avec les variables suivantes :

```env
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5433
POSTGRES_DB=ragdb
POSTGRES_USER=postgres
POSTGRES_PASSWORD=password

DB_HOST=127.0.0.1
DB_PORT=5433
DB_NAME=ragdb
DB_USER=postgres
DB_PASSWORD=password

PORT=5001
NODE_ENV=development
JWT_SECRET=change-this-secret-in-production
JWT_EXPIRES_IN=1d
CLIENT_URL=http://127.0.0.1:5175
VITE_BACKEND_URL=http://127.0.0.1:5001

ADMIN_NAME=Delivery Administrator
ADMIN_EMAIL=admin@delivery.local
ADMIN_PASSWORD=change-this-password
```

Le fichier `.env` contient des informations sensibles et ne doit pas être publié. Il est exclu par `.gitignore`.

## Démarrage avec Docker

Démarrer PostgreSQL :

```powershell
docker compose up -d postgres
```

Vérifier son état :

```powershell
docker compose ps
docker exec rag_postgres pg_isready -U postgres -d ragdb
```

Arrêter PostgreSQL :

```powershell
docker compose down
```

## Démarrage du backend

```powershell
cd Backend
npm install
npm run dev
```

Le backend initialise automatiquement le schéma PostgreSQL au démarrage.

Vérification :

```text
http://127.0.0.1:5001/health
```

## Création du compte administrateur initial

Depuis `Backend` :

```powershell
npm run seed:admin
```

Les variables `ADMIN_NAME`, `ADMIN_EMAIL` et `ADMIN_PASSWORD` peuvent être utilisées pour préparer automatiquement le compte. Utiliser un mot de passe fort en production.

## Démarrage du frontend

```powershell
cd Frontend
npm install
npm run dev
```

Adresses disponibles :

- Interface administrateur : `http://127.0.0.1:5175/login`
- Interface livreur : `http://127.0.0.1:5175/courier`
- Suivi public : `http://127.0.0.1:5175/track`

## Compte administrateur de développement

Si les valeurs présentes dans `.env` ont été utilisées :

- Email : `admin@delivery.local`
- Mot de passe : `Admin123!`

Ces identifiants sont réservés au développement. Ils doivent être remplacés avant tout déploiement.

## Schéma PostgreSQL

### Tables principales

- `users` : administrateurs et livreurs.
- `delivery_profiles` : poids maximal, activité, position GPS du livreur.
- `shops` : boutiques expéditrices.
- `packages` : colis, destinataires, adresse, COD et statut.
- `trips` : tournées planifiées, en cours ou terminées; les colis gardent leur ordre d’arrêt.
- `delivery_attempts` : résultat, motif d’échec et date des tentatives.

### Organisation des tournées

- L’administrateur affecte les colis au livreur, puis prépare la liste de sa prochaine tournée.
- Un colis doit avoir des coordonnées de destination pour être ajouté à une tournée.
- Le livreur marque chaque colis prévu comme récupéré. Il peut démarrer la tournée uniquement lorsque tous ses colis sont récupérés.
- La liste est verrouillée au démarrage. Le livreur livre les arrêts un par un; l’ordre est calculé depuis sa position GPS récente et les destinations.
- Un livreur ne peut avoir qu’une tournée planifiée ou active à la fois. Après avoir terminé tous les colis, il termine la tournée; l’administration peut alors en préparer une autre.

### Statuts d’un colis

```text
RECEIVED → ASSIGNED → PICKED_UP → IN_TRANSIT
                                    ├─ DELIVERED
                                    └─ FAILED → RECEIVED
                                              └─ RETURNED
```

## API principale

### Authentification

```text
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me
```

### Administration

```text
/api/shops
/api/couriers
/api/packages
/api/assignments
/api/dashboard
```

### Livreur

```text
GET   /api/courier/me/packages
PATCH /api/courier/packages/:id/status
PUT   /api/courier/location
GET   /api/courier/me/history
POST  /api/courier/trips/start
GET   /api/courier/trips/me
POST  /api/courier/trips/end
```

### Suivi public

```text
GET /api/tracking/:trackingNumber
```

### Temps réel Socket.IO

Événements serveur vers les clients de suivi :

```text
tracking:subscribe
tracking:unsubscribe
tracking:status
tracking:location
```

Exemple :

```text
http://127.0.0.1:5000/api/tracking/DLV-A8088F01
```

## Sécurité

- Les mots de passe sont chiffrés avec bcrypt.
- Le JWT est stocké dans un cookie HTTP-only.
- Les routes administrateur utilisent `requireAuth` et `requireRole("ADMIN")`.
- Les routes livreur utilisent `requireAuth` et `requireRole("DELIVERY")`.
- Les mises à jour de colis vérifient que le colis appartient au livreur connecté.
- Les coordonnées GPS sont validées avant stockage.
- Le suivi public n’expose pas les informations privées du client.

## Validation

Backend :

```powershell
cd Backend
npm run dev
```

Frontend :

```powershell
cd Frontend
npm run build
npm run lint
```

Le frontend est compilé avec Vite. Le lint peut actuellement afficher des avertissements React préexistants ou liés aux effets synchrones, mais ne contient pas d’erreur bloquante.

## Limitations actuelles

- Les pages livreur restent actualisées toutes les 30 secondes en complément du GPS.
- La position GPS est envoyée périodiquement lorsque le navigateur autorise la géolocalisation.
- Les notifications instantanées de l’administration nécessitent encore une interface Socket.IO dédiée.
- La carte publique utilise OpenStreetMap embarqué et peut nécessiter une connexion Internet.
