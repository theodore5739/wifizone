# Portail captif Wi-Fi étudiant

Portail captif dédié basé sur Node.js 22+, Express, EJS, MySQL et UniFi Network. L'application écoute sur `127.0.0.1:3187`; Nginx est le seul point d'entrée public et transmet les requêtes vers cette adresse locale.

## Structure du projet

```text
.
├── app.js                         # Point d'entrée minimal
├── server.js                      # Assemble Express et gère démarrage/arrêt
├── .env                           # Configuration locale (à créer, ignorée par Git)
├── .env.example                   # Modèle de configuration
├── .gitignore                     # Exclut secrets, sessions et dépendances
├── config/
│   └── index.js                   # Charge .env et valide la configuration
├── db/
│   └── pool.js                    # Pool MySQL dédié à cette application
├── models/
│   └── etudiantModel.js           # Requêtes SQL centralisées pour etudiants
├── services/
│   ├── studentService.js          # Validation et vérification bcrypt
│   ├── unifiService.js            # Recherche du client et autorisation UniFi
│   └── unifiWebhookService.js     # Vérification des signatures des callbacks UniFi
├── controllers/
│   ├── authController.js          # Contrôleur de l'API d'authentification
│   ├── portalController.js        # Affichage du portail et flux de connexion
│   └── adminController.js         # Connexion admin et opérations CRUD
├── middlewares/
│   ├── auth.js                    # Vérification de la session administrateur
│   ├── csrf.js                    # Jetons et validation CSRF
│   └── rateLimit.js               # Limites pour l'API et la connexion admin
├── routes/
│   ├── portalRoutes.js            # Page captive
│   ├── authRoutes.js              # POST /api/auth
│   └── adminRoutes.js             # Routes /wifi-admin
├── utils/
│   └── flash.js                   # Messages de confirmation admin
├── views/
│   ├── portal.ejs                 # Connexion étudiant par matricule
│   └── admin/
│       ├── login.ejs              # Formulaire admin
│       └── dashboard.ejs          # Gestion des étudiants
├── public/
│   ├── portal.js                  # Envoie le matricule et la MAC à l'API
│   └── style.css                  # Styles du portail et de l'admin
├── sql/
│   └── schema.sql                 # Table etudiants et index
├── scripts/
│   ├── create-admin-account.js    # Création ou remplacement du compte admin dans .env
│   └── hash-admin-password.js     # Génération interactive du hash admin
├── nginx/
│   └── wifi-portal.conf           # Virtual host Nginx dédié
├── ecosystem.config.cjs           # Configuration PM2
└── package.json                   # Dépendances et commandes npm
```

## Fonctionnement

- À l'ajout d'un étudiant, l'application normalise le matricule en majuscules, le hache avec bcrypt (12 tours) et enregistre le hash dans `etudiants.mot_de_passe`.
- Le portail étudiant ne demande et n'envoie que le matricule. `POST /api/auth` utilise ce matricule comme mot de passe si `mot_de_passe` est absent. Les clients API qui envoient encore `mot_de_passe` restent compatibles.
- Le mode UniFi **Autorisation externe** envoie un callback signé `guest.verify` à `POST /api/auth`; l'application valide le matricule reçu et répond `{"approved": true}` ou `{"approved": false}`. Le portail externe historique continue d'utiliser ce endpoint avec `{matricule, mac}` et l'application autorise alors l'appareil via l'API UniFi.
- La connexion UniFi, la durée d'autorisation et le format de réponse API sont conservés.
- L'admin peut rechercher, ajouter, modifier le nom et le matricule, activer/désactiver et supprimer des étudiants.
- Le matricule reste le mot de passe étudiant : sa modification recalcule aussi le hash; l'admin peut réinitialiser un ancien compte au matricule.
- Le tableau de bord affiche les totaux de comptes et pagine les résultats par 25. Les comptes se gèrent individuellement, sans import CSV/Excel.
- Helmet, les limites de débit, les jetons CSRF, bcrypt et les sessions admin privées restent activés.
- MySQL utilise un compte et une base réservés au portail. Nginx relaie vers le port local; ce port ne doit pas être ouvert au public.

## Configuration et lancement local

Prérequis : Node.js 22 ou supérieur et MySQL accessible depuis la machine.

Créez la base et un utilisateur MySQL dédié comme indiqué dans la section de déploiement, puis chargez le schéma avec `mysql wifi_infas < sql/schema.sql` avant de lancer le serveur.

```bash
npm install
cp .env.example .env
```

Renseignez les paramètres MySQL et UniFi dans `.env`. Générez `SESSION_SECRET` avec `openssl rand -base64 48`. Créez le compte admin depuis un terminal interactif :

```bash
npm run create-admin-account
```

Cette commande demande un identifiant et un mot de passe, puis met à jour `ADMIN_USERNAME` et `ADMIN_PASSWORD_HASH` dans `.env`. L’application prend en charge un seul compte admin configuré de cette façon. Redémarrez le serveur après toute modification des identifiants, puis démarrez le portail :

```bash
npm start
```

`node server.js` lance également le serveur directement. Dans les deux cas, il vérifie la connexion MySQL avant d'écouter sur `HOST` et `PORT`. Par défaut, il écoute sur `127.0.0.1:3187`.

## Préparer UniFi

Dans UniFi Network, configurez le SSID avec **Hotspot / Captive Portal**. Deux modes sont possibles :

- **Serveur de portail externe** : UniFi ouvre le portail EJS de cette application (`/` ou `/guest/s/:siteId`). La page reçoit généralement la MAC dans `?id=...`; après validation, l'application autorise le client via l'API UniFi.
- **Autorisation externe native** : gardez le formulaire natif UniFi, ajoutez le champ personnalisé `MATRICULE`, puis mettez `https://wifi.hospot.online/api/auth` dans **Envoyer la soumission à**. UniFi envoie à cette URL un callback signé `test` ou `guest.verify`; le contrôleur autorise le client lui-même après une réponse `{"approved": true}`.

Créez une clé API depuis **Network > Control Plane > Integrations** et relevez le site concerné. Dans `.env` :

- `UNIFI_API_BASE_URL` est l'URL HTTPS de base se terminant par `/proxy/network/integration/v1` (ou par `/integration/v1` pour certaines installations Network auto-hébergées).
- `UNIFI_SITE_ID` est l'identifiant du site retourné par `GET /v1/sites`.
- `UNIFI_API_KEY` est la clé API Network.
- `UNIFI_WEBHOOK_SECRET` est le secret `whsec_...` utilisé pour valider les callbacks signés de l'Autorisation externe.
- `UNIFI_TIME_LIMIT_MINUTES` fixe la durée d'autorisation, entre 1 minute et 7 jours.

Pour MySQL sur le même VPS (`DB_HOST=127.0.0.1`), l'application autorise la récupération de la clé RSA uniquement sur la boucle locale, nécessaire avec `caching_sha2_password` sans TLS. Pour un serveur MySQL distant, configurez TLS et renseignez `DB_SSL_CA` avec le chemin vers son certificat CA; le certificat est alors vérifié et la récupération de clé RSA désactivée.

La valeur du champ UniFi `MATRICULE` doit correspondre au matricule normalisé en majuscules enregistré dans la base. Le serveur vérifie `X-UniFi-Signature` sur le corps HTTP brut, accepte seulement un timestamp de moins de cinq minutes et exige le `site_id` configuré. Le bouton **Test** envoie un événement `test`; une soumission étudiant envoie `guest.verify` avec `guest.custom_fields`.

Ajoutez le nom DNS du portail à la liste d'accès préalable / walled garden du SSID afin que les appareils non autorisés puissent charger la page et ses ressources. Le contrôleur UniFi doit accepter les connexions HTTPS provenant du VPS. Le certificat du contrôleur doit être reconnu par le système; l'application n'ignore pas la validation TLS.

## Déploiement sur un VPS Ubuntu

Choisissez un nom DNS réservé à ce portail, par exemple `wifi.example.org`, et faites-le pointer vers l'adresse publique du VPS. Vérifiez que le port local `3187` n'est pas déjà utilisé avant le démarrage (`sudo ss -ltnp`).

### 1. Installer les paquets système

```bash
sudo apt update
sudo apt install -y curl ca-certificates build-essential python3 mysql-server nginx rsync
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install --global pm2
```

### 2. Créer la base et l'utilisateur dédiés

Ouvrez une console MySQL administrateur :

```bash
sudo mysql
```

Exécutez ces instructions en remplaçant le mot de passe par une valeur aléatoire longue. Ne réutilisez pas un compte MySQL d'une autre application.

```sql
CREATE DATABASE wifi_infas CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'wifi_user'@'127.0.0.1' IDENTIFIED BY 'REMPLACER_PAR_UN_SECRET_LONG';
GRANT SELECT, INSERT, UPDATE, DELETE ON wifi_infas.* TO 'wifi_user'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

Créez ensuite la table du portail avec le compte MySQL administrateur :

```bash
sudo mysql wifi_infas < sql/schema.sql
```

Le schéma garde une colonne de 60 caractères, suffisante pour un hash bcrypt. Le changement de logique n'exige pas de migration de colonnes pour une base existante. Les comptes existants dont le hash correspond à un ancien mot de passe personnalisé peuvent être réinitialisés au matricule depuis le tableau de bord s'ils doivent se connecter depuis le nouveau formulaire sans mot de passe.

L'utilisateur `wifi_user` ne reçoit aucun droit sur les autres bases. La création et la migration du schéma se font avec le compte MySQL administrateur.

### 3. Installer l'application sous son propre compte système

Depuis la racine de ce dépôt :

```bash
sudo adduser --system --group --home /opt/wifi-portal wifi-portal
sudo rsync -a --exclude='.git' --exclude='node_modules' ./ /opt/wifi-portal/
sudo chown -R wifi-portal:wifi-portal /opt/wifi-portal
sudo chmod 700 /opt/wifi-portal
sudo -u wifi-portal -H sh -c 'cd /opt/wifi-portal && npm install --omit=dev'
sudo cp /opt/wifi-portal/.env.example /opt/wifi-portal/.env
sudo nano /opt/wifi-portal/.env
```

Dans `.env`, définissez le mot de passe MySQL créé plus haut, l'URL et la clé UniFi, le site ID. Générez `SESSION_SECRET` avec `openssl rand -base64 48`, puis créez ou remplacez le compte admin :

```bash
sudo -u wifi-portal -H sh -c 'cd /opt/wifi-portal && npm run create-admin-account'
```

La commande enregistre l'identifiant et le hash du mot de passe dans `.env`. Protégez le fichier :

```bash
sudo chown wifi-portal:wifi-portal /opt/wifi-portal/.env
sudo chmod 600 /opt/wifi-portal/.env
```

### 4. Démarrer avec PM2

```bash
sudo -u wifi-portal -H pm2 start /opt/wifi-portal/ecosystem.config.cjs --only wifi-portal
sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u wifi-portal --hp /opt/wifi-portal
sudo -u wifi-portal -H pm2 save
sudo -u wifi-portal -H pm2 status
```

Le processus écoute sur l'interface locale `127.0.0.1`; le port 3187 n'est donc pas exposé directement sur Internet. N'ouvrez pas ce port dans le pare-feu VPS.

### 5. Installer le virtual host Nginx

Émettez ou installez d'abord un certificat TLS valide pour votre nom DNS. Remplacez `wifi.example.org` et les chemins de certificat dans `nginx/wifi-portal.conf`. Le fichier fourni ajoute un virtual host dédié, avec ses propres journaux, sans modifier la configuration des autres sites.

```bash
sudo install -m 0644 nginx/wifi-portal.conf /etc/nginx/sites-available/wifi-portal
sudo ln -s /etc/nginx/sites-available/wifi-portal /etc/nginx/sites-enabled/wifi-portal
sudo nginx -t
sudo systemctl reload nginx
```

Si le nom `wifi-portal` existe déjà dans `sites-enabled`, vérifiez le lien avant de le remplacer. N'utilisez pas `ln -sf`. Le rechargement Nginx s'effectue seulement après que `nginx -t` confirme la configuration.

### 6. Exploitation et mises à jour

- Portail : `https://wifi.example.org/`
- Administration : `https://wifi.example.org/wifi-admin`
- Statut processus : `sudo -u wifi-portal -H pm2 status`
- Journaux application : `sudo -u wifi-portal -H pm2 logs wifi-portal`
- Journaux Nginx : `/var/log/nginx/wifi-portal.access.log` et `/var/log/nginx/wifi-portal.error.log`

Après une mise à jour, recopiez les fichiers, conservez `.env`, réinstallez les dépendances avec `npm install --omit=dev`, puis exécutez `sudo -u wifi-portal -H pm2 restart wifi-portal`.

## Routes

| Route | Usage |
| --- | --- |
| `GET /` ou `/guest/s/:siteId` | Page captive; lit la MAC depuis `?id=AA:BB:CC:DD:EE:FF` |
| `POST /api/auth` | Accepte le JSON `{ "matricule": "…", "mac": "…" }` du portail historique ou les callbacks UniFi signés `test` et `guest.verify` |
| `GET /wifi-admin` | Connexion admin ou tableau des étudiants |
| `POST /wifi-admin/etudiants` | Ajout; hash bcrypt créé à partir du matricule |
| `POST /wifi-admin/etudiants/:id/modifier` | Modification du nom et du matricule; le nouveau matricule devient le mot de passe |

La configuration Nginx, le processus PM2, le compte système, les sessions et le compte MySQL sont dédiés à cette application. Aucun fichier Nginx global ni aucune autre base MySQL n'est modifié par l'application.
