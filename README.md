# Auto Hall CRM – Application Commerciale Automobile (Maroc)

Application CRM automobile complète et sécurisée conçue pour les équipes commerciales des concessions **Auto Hall** au Maroc.

- **Interface principale** : Français
- **Devise** : MAD (DH)
- **Format de date** : DD/MM/YYYY
- **Téléphones** : Maroc (+212) avec liens directs `tel:` et `wa.me`

---

## 1. Stack technique

- **Frontend / Fullstack** : Next.js 15 (App Router), TypeScript strict
- **Style & UI** : Tailwind CSS v4, composants inspirés shadcn/ui (Radix UI), Lucide React, Sonner
- **Backend / Base de données** : Supabase (PostgreSQL, Auth, Storage privé, Row Level Security)
- **Graphiques** : Recharts (100 % alimentés par la base de données)
- **Validation** : React Hook Form + Zod
- **Pipeline Kanban** : `@dnd-kit/core`
- **Exports** : `pdf-lib` (devis PDF & rapport PDF), `exceljs` (rapport Excel `.xlsx`), CSV clients sécurisé
- **Tests** : Vitest

---

## 2. Modules inclus

| Route | Module | Fonctionnalités principales |
| --- | --- | --- |
| `/dashboard` | Tableau de bord | KPI réels (clients, prospects, livrés, attente livraison, conversion, relances en retard), objectif mensuel, 4 graphiques Recharts, prochains RDV, tâches & flux d'activité |
| `/clients` | CRM Clients | Recherche, filtres, tri, pagination, archivage, export CSV, détection automatique des doublons (`+212` / e-mail) |
| `/clients/[id]` | Fiche Client 360° | 10 onglets : informations, véhicules d'intérêt, historique, RDV, essais, devis, commandes, documents, relances, notes internes |
| `/prospects` | Pipeline Kanban | Vue Kanban drag-and-drop & vue liste, qualification sur 7 statuts, historisation automatique via trigger SQL |
| `/vehicules` | Catalogue | Catalogue configurable (admin/manager), filtres par disponibilité/carburant, badge explicite *Modèle exemple* |
| `/rendez-vous` | RDV & Essais | Calendrier interactif, agenda quotidien, vérification du permis, prévention des conflits véhicules (app + trigger SQL) |
| `/devis` | Offres & Devis | Calcul automatique (remise, frais, accessoires, simulation financement), historique des révisions, export PDF, conversion directe en commande |
| `/commandes` | Commandes & Ventes | Suivi des règlements (recalcul automatique du solde via trigger SQL), checklist documentaire, vente finalisée uniquement au statut *Livrée* |
| `/relances` | Relances clients | Alertes de retard, actions rapides (`tel:`, `wa.me`, `mailto:`, RDV), clôture avec reprogrammation automatique |
| `/documents` | Documents privés | Bucket privé Supabase `customer-documents` avec URL signées temporaires (120 s) et isolation par concession |
| `/rapports` | Rapports & Perf. | Ventes mensuelles, par modèle, par commercial, taux de conversion, délai moyen de clôture, motifs de perte, exports PDF & Excel |
| `/parametres` | Administration | Infos concession (ICE, RC, TVA), gestion des rôles RBAC, objectifs mensuels, journal d'audit |

---

## 3. Installation locale

```bash
npm install
cp .env.example .env.local
```

Renseignez vos identifiants Supabase dans `.env.local` :

```env
NEXT_PUBLIC_SUPABASE_URL=https://votre-projet.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=votre-cle-anon-publique

# Optionnel – côté serveur uniquement (ne JAMAIS préfixer avec NEXT_PUBLIC_)
SUPABASE_SERVICE_ROLE_KEY=

NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Démarrez le serveur de développement :

```bash
npm run dev
```

---

## 4. Configuration de la base de données Supabase

Exécutez les scripts SQL **dans cet ordre exact** dans l'éditeur SQL de votre projet Supabase (ou via Supabase CLI `supabase db push`) :

1. [`supabase/migrations/00001_initial_schema.sql`](supabase/migrations/00001_initial_schema.sql) — 18+ tables normalisées (UUID, contraintes, index, clés étrangères)
2. [`supabase/migrations/00002_functions_triggers.sql`](supabase/migrations/00002_functions_triggers.sql) — triggers `updated_at`, normalisation `+212`, calcul automatique des paiements, historique des prospects, prévention de conflits d'essais, helpers RLS, buckets Storage
3. [`supabase/migrations/00003_rls_policies.sql`](supabase/migrations/00003_rls_policies.sql) — politiques Row Level Security sur **toutes** les tables et sur Storage
4. [`supabase/seed.sql`](supabase/seed.sql) — concession initiale et modèles de véhicules *exemples configurables* (`is_sample_data = true`)

> **Important :** Les véhicules de `seed.sql` ne représentent **pas** le stock ni les tarifs réels d'Auto Hall. Les administrateurs doivent les configurer ou les remplacer via `/vehicules`.

---

## 5. Configuration du premier compte Administrateur

1. Créez votre compte via `/register` (ou dans Supabase Auth → Users).
2. Exécutez cette requête dans l'éditeur SQL Supabase en remplaçant l'e-mail :

```sql
INSERT INTO public.dealership_members (dealership_id, user_id, role, is_active)
SELECT
  '11111111-1111-1111-1111-111111111111',
  id,
  'admin',
  true
FROM public.profiles
WHERE email = 'admin@votre-concession.ma'
ON CONFLICT (dealership_id, user_id)
DO UPDATE SET role = 'admin', is_active = true;
```

3. Connectez-vous sur `/login` : vous avez accès à tous les modules et pouvez attribuer les rôles `admin`, `sales_manager` ou `salesperson` depuis `/parametres`.

---

## 6. Sécurité & Rôles (RBAC + RLS)

- **Admin** : paramètres concession, utilisateurs & rôles, catalogue véhicules, objectifs, journal d'audit, accès complet à sa concession.
- **Directeur commercial (`sales_manager`)** : vue équipe, rapports, objectifs, gestion du catalogue et validation des paiements.
- **Conseiller commercial (`salesperson`)** : accès restreint à ses propres clients, prospects, devis, commandes, rendez-vous et relances.
- Toutes les permissions sont vérifiées **côté serveur** (Server Actions + API routes) **et** au niveau PostgreSQL (RLS).
- La clé `SUPABASE_SERVICE_ROLE_KEY` n'est jamais exposée côté client.
- Les liens WhatsApp utilisent `https://wa.me/...` ; aucun envoi automatique n'est prétendu sans intégration officielle WhatsApp Business API.

---

## 7. Scripts de vérification & Tests

```bash
npm run typecheck   # Vérification TypeScript stricte
npm run test        # Tests unitaires Vitest (règles métier, formats Maroc, Zod)
npm run lint        # Vérification ESLint
npm run build       # Build de production Next.js
```

---

## 8. Déploiement sur Vercel

1. Poussez ce dépôt sur GitHub / GitLab.
2. Importez le projet sur [Vercel](https://vercel.com).
3. Ajoutez les variables d'environnement :
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (URL de production Vercel)
4. Dans Supabase → Authentication → URL Configuration, ajoutez votre domaine Vercel dans *Site URL* et *Redirect URLs* (`https://votre-domaine.vercel.app/api/auth/callback`).
5. Lancez le déploiement : `next build` vérifie automatiquement le typage et génère le bundle de production.
