# Boucherie de Pignans

Application de caisse mobile pour un commerce de détail. Le personnel retrouve les articles dans le catalogue ou par code-barres, compose un panier et enregistre la vente. Le gérant dispose d’écrans pour gérer les articles et les comptes de l’équipe, suivre les ventes et clôturer la caisse.

## Fonctionnement

Next.js sert l’interface et les routes serveur. Supabase assure l’authentification et stocke le catalogue, les ventes et les rôles dans PostgreSQL. L’intégration SumUp dépend de la configuration du commerçant. Sur téléphone, l’application peut transmettre un encaissement à l’application SumUp, qui dialogue avec le lecteur.

## Développement local

1. Installer les dépendances avec `npm ci`.
2. Copier `.env.local.example` vers `.env.local` et renseigner les identifiants d’un environnement de test Supabase. Configurer SumUp uniquement pour tester l’encaissement correspondant.
3. Appliquer les migrations de `supabase/migrations/` dans l’ordre à une base de test, puis créer un compte de test avec le rôle requis.
4. Lancer `npm run dev` et ouvrir `http://localhost:3000`. L’accès à la caméra depuis un téléphone requiert un contexte HTTPS.

`src/app/` rassemble les écrans et routes de l’application. `src/lib/` contient la logique partagée. Les identifiants serveur restent dans l’environnement local.
