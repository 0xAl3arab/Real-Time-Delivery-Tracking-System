# Contexte du projet

## Présentation générale

**Real-Time Delivery System**, aussi présenté sous le nom **Delivery Ops**, est une application web de gestion et de suivi des livraisons. Elle centralise les colis, les boutiques, les livreurs, les tournées et les tentatives de livraison. L’application fournit un espace d’administration, un espace pour les livreurs et une page publique de suivi pour les destinataires.

Le problème traité est opérationnel : les personnes qui organisent les livraisons ont besoin de savoir quels colis existent, à quel livreur ils sont affectés et dans quelle tournée ils sont regroupés. Les livreurs ont besoin de consulter leurs colis et de signaler les résultats. Les destinataires ont besoin de connaître l’état de leur colis sans devoir créer un compte.

## Utilisateurs et responsabilités

### Administrateur

- Gère les boutiques, les comptes des livreurs et les colis.
- Affecte un ou plusieurs colis à un livreur.
- Prépare une tournée en regroupant les colis destinés à un même livreur.
- Consulte les tournées, les colis, les échecs et les historiques.
- Consulte des indicateurs et peut exporter certains historiques au format CSV.

### Livreur

- Consulte sa tournée planifiée et les colis qu’elle contient.
- Confirme la récupération des colis avant le départ.
- Démarre la tournée lorsque les colis prévus ont été récupérés.
- Choisit lui-même le prochain colis à traiter.
- Indique la livraison réussie ou signale un échec avec un motif.
- Partage sa position GPS pendant la livraison si le navigateur autorise la géolocalisation.
- Consulte son historique de tentatives.

### Destinataire

- Ouvre le suivi public sans compte.
- Saisit le numéro de suivi du colis.
- Consulte le statut, la boutique, la ville, les tentatives disponibles et, lorsque le colis est en transit et une position connue, la carte avec la dernière position du livreur.

## Logique des colis et des tournées

Une **tournée** regroupe plusieurs colis affectés à un livreur pour une session de livraison. Elle est créée par l’administration. La tournée conserve son propre statut, son livreur et ses colis. Chaque colis conserve une référence vers sa tournée et un ordre d’arrêt.

Le déroulement normal est le suivant :

1. L’administration crée les colis et les affecte à un livreur.
2. Elle sélectionne les colis affectés qui composeront une tournée.
3. Le livreur consulte cette tournée et confirme la récupération de chaque colis.
4. Il démarre la tournée lorsque tous les colis prévus sont récupérés. La liste est alors verrouillée.
5. Il choisit les colis à livrer dans l’ordre qu’il décide.
6. Il marque chaque colis comme livré ou signale un échec avec un motif.
7. Il peut terminer la tournée lorsque tous ses colis sont résolus.

Un livreur ne peut avoir qu’une tournée planifiée ou active à la fois. Cette règle évite de mélanger des colis de tournées différentes. La tournée et le colis ont des états séparés : un colis peut être livré alors que la tournée reste active pour les autres colis.

Lorsqu’un colis échoue, l’administration peut demander une nouvelle tentative ou le retour au dépôt. Une nouvelle tentative remet le colis en transit dans sa tournée active. Un retour au dépôt marque le colis comme retourné et enlève son affectation au livreur et à sa tournée, afin qu’il puisse être réaffecté ultérieurement.

## États principaux

Les statuts de colis utilisés par le flux principal sont :

`RECEIVED` → `ASSIGNED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED`

Depuis `IN_TRANSIT`, un colis peut aussi passer à `FAILED`. Depuis `FAILED`, il peut être retenté dans sa tournée active et revenir à `IN_TRANSIT`, ou être `RETURNED` au dépôt pour être réaffecté.

Les statuts de tournée sont `PLANNED`, `ACTIVE` et `ENDED`.

## Fonctionnalités de l’application

### Portail d’administration

Le portail rassemble les opérations de gestion : tableau de bord, gestion des boutiques, livreurs et colis, affectations, préparation et consultation des tournées, échecs, historique, exports et vues cartographiques de suivi disponibles dans l’application.

### Portail livreur

Le livreur voit sa tournée courante, son contenu, les actions de statut disponibles, la carte de livraison et son historique. La carte peut afficher la position du livreur, le colis choisi, l’itinéraire, le guidage, la distance et la durée estimées. Le guidage utilise Ferrostar avec les itinéraires calculés par Valhalla. La carte est rendue par MapLibre GL JS avec le style OpenFreeMap.

### Suivi public

La recherche publique se fait à partir du numéro de suivi. La page obtient d’abord les informations du colis par HTTP. Elle reçoit ensuite la position initiale et les mises à jour suivantes par Socket.IO. Les informations personnelles non nécessaires au suivi ne sont pas retournées par le service public.

## Position et communication en temps réel

Lorsque la géolocalisation est autorisée, le navigateur du livreur transmet les coordonnées au backend. Le serveur valide les coordonnées et enregistre la dernière latitude, longitude et date de mise à jour dans le profil de livraison.

Le backend diffuse ensuite les changements de position aux pages de suivi abonnées aux colis en transit du livreur. Le suivi public combine donc deux sources : la réponse HTTP fournit l’état initial enregistré en base, tandis que Socket.IO fournit un instantané lors de l’abonnement puis les événements de position et de statut en temps réel.

Le navigateur peut basculer vers une mise à jour HTTP si l’envoi de position par socket ne reçoit pas de réponse. Les mises à jour ne sont possibles que si le navigateur a accès à la géolocalisation et si le livreur partage sa position pendant la livraison.

## Architecture technique

Le projet suit une architecture client-serveur composée de trois parties principales :

- **Frontend** : React 19 et Vite. Les pages et composants présentent les données et envoient les requêtes.
- **Backend** : Node.js et Express 5. Les routes, contrôleurs et services valident les demandes, appliquent les règles métier et accèdent à la base.
- **Base de données** : PostgreSQL. Elle persiste les utilisateurs, profils de livreurs, boutiques, colis, tournées et tentatives.

Socket.IO complète les requêtes HTTP pour la communication en temps réel. Docker Compose est utilisé pour fournir PostgreSQL dans l’environnement local.

### Cartographie et itinéraires

- MapLibre GL JS rend les cartes.
- OpenFreeMap fournit le style cartographique.
- Valhalla calcule les itinéraires et son URL est configurable par variable d’environnement.
- Ferrostar fournit des composants de navigation web utilisés par le portail livreur.
- La carte publique de suivi montre le trajet et les positions utiles sans exposer le guidage de navigation du livreur.

Les fonds de carte et le calcul d’itinéraire nécessitent un accès aux services en ligne configurés. Leur disponibilité, leur couverture géographique et leurs limites de service peuvent influer sur l’affichage ou le calcul d’un itinéraire.

## Modèle de données

Les principales tables PostgreSQL sont :

- `users` : comptes et rôles administrateur ou livreur.
- `delivery_profiles` : statut d’activité du livreur et dernière position GPS.
- `shops` : boutiques expéditrices.
- `packages` : numéro de suivi, destinataire, adresse, coordonnées, montant, statut, livreur et tournée.
- `trips` : tournées, livreur associé, statut et dates.
- `delivery_attempts` : résultat, motif, date, colis, livreur et, lorsque connu, tournée de la tentative.

Les clés étrangères relient les objets. Les transactions SQL protègent certaines opérations composées, notamment la création d’une tournée avec ses colis. Le statut courant d’un colis est conservé dans `packages`; les tentatives précédentes sont enregistrées séparément dans `delivery_attempts`.

## API et limitation de fréquence

Le backend expose notamment les familles de routes suivantes :

- `/api/auth` pour la connexion, la déconnexion et l’utilisateur connecté.
- `/api/shops`, `/api/couriers`, `/api/packages` et `/api/assignments` pour la gestion administrative.
- `/api/courier` pour les opérations du livreur, ses colis, sa position et ses tournées.
- `/api/dashboard` pour les indicateurs, l’historique et certains exports.
- `/api/tracking/:trackingNumber` pour le suivi public.

La route publique de suivi est limitée à **20 recherches par adresse cliente sur une fenêtre d’une minute**, via `express-rate-limit`. Lorsque la limite est dépassée, le serveur refuse temporairement les recherches et renvoie un message demandant de patienter. Cette règle est côté serveur, donc elle ne peut pas être contournée en supprimant une simple vérification du navigateur. La configuration est actuellement destinée au déploiement simple; plusieurs instances de backend nécessiteraient un stockage de compteur partagé pour appliquer une limite commune.

## Sécurité

- L’authentification utilise un JWT stocké dans un cookie HTTP-only.
- Les mots de passe sont enregistrés sous forme de condensat avec bcrypt.
- Les routes protégées contrôlent le rôle de l’utilisateur.
- Le backend vérifie qu’un colis est affecté au livreur qui tente de modifier son statut.
- Les changements de statut suivent les transitions prévues par les règles métier.
- Les coordonnées GPS sont validées avant enregistrement.
- Le service public ne renvoie que les données nécessaires au suivi.
- Les secrets de développement doivent être remplacés par des secrets adaptés avant une mise en production; le fichier `.env` ne doit pas être publié.

## Limites et points à présenter honnêtement

- La position GPS dépend des permissions du navigateur, de l’appareil et de la connexion réseau.
- Les cartes et itinéraires dépendent de services en ligne et de leur disponibilité.
- Le nombre de clients que le système peut traiter n’a pas été mesuré dans ce document; ne pas annoncer de capacité chiffrée sans test de charge.
- Le paiement ou le transfert d’argent n’est pas intégré comme service externe. Le système conserve le montant à collecter et les données utiles à l’exploitation.
- La notification en temps réel aux interfaces d’administration est limitée par rapport aux événements dédiés au suivi client et à la position.
- Les données historiques créées avant l’introduction des tournées peuvent ne pas avoir d’identifiant de tournée associé.

## Parcours conseillé pour une présentation

1. Présenter le problème de coordination et les trois utilisateurs.
2. Expliquer le modèle simple : l’administration prépare une tournée contenant plusieurs colis pour un livreur.
3. Montrer le cycle du colis et les choix en cas d’échec.
4. Décrire l’architecture React, Express, PostgreSQL et Socket.IO.
5. Expliquer le trajet des données GPS, de l’appareil du livreur au suivi public.
6. Présenter les technologies cartographiques et leurs rôles respectifs.
7. Terminer par l’authentification, la limitation du suivi public, les limites et les pistes d’évolution.

## Vocabulaire

- **Colis** : unité de livraison avec un destinataire, un statut et un numéro de suivi.
- **Tournée (run)** : groupe de colis confié à un livreur pour une session de livraison.
- **Tentative** : événement décrivant un résultat de livraison, réussi ou échoué.
- **Position initiale** : dernière position connue chargée au début du suivi depuis la base de données.
- **Mise à jour temps réel** : nouvelle position ou nouveau statut reçu via Socket.IO après l’abonnement.
- **COD (Cash on Delivery)** : montant à collecter auprès du destinataire lors de la livraison, conservé dans les informations du colis.
