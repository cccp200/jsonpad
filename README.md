# jsonpad

Paste, format, and edit JSON in the browser — and optionally save named documents to Azure Blob Storage so they can be reopened, edited, and deleted later. Protected by Entra ID sign-in.

## Architecture

- **App Service (Linux, F1 free tier)** running an ASP.NET Core (.NET 10) app that serves the React SPA (`wwwroot`) and a small Minimal API under `/api/documents`.
- **Blob Storage** — one blob per saved document, accessed via the App Service's system-assigned Managed Identity (no keys/connection strings).
- **Entra ID** — App Service Authentication (Easy Auth) gates the whole app; anyone in the configured tenant can sign in.

See `.claude/plans` or project history for the full design rationale. Estimated cost: **$0–1/month**.

## Repo layout

```
infra/          Bicep (resource-group scoped)
scripts/        One-time setup scripts (not part of CI/CD)
src/ClientApp/  React + Vite SPA
src/Api/        ASP.NET Core Minimal API
.github/workflows/deploy.yml
```

## Local development

Requires the [Azurite](https://learn.microsoft.com/azure/storage/common/storage-use-azurite) storage emulator running locally (the API's `Development` settings point at it via `UseDevelopmentStorage=true`):

```bash
npm install -g azurite   # one-time
azurite --silent --skipApiVersionCheck &
```

(`--skipApiVersionCheck` is needed because the `Azure.Storage.Blobs` SDK version used here defaults to a newer REST API version than Azurite currently emulates.)

Then, in two terminals:

```bash
# Terminal 1 — API (http://localhost:5027)
cd src/Api
dotnet run

# Terminal 2 — SPA (http://localhost:5173, proxies /api to the API)
cd src/ClientApp
npm install
npm run dev
```

Open http://localhost:5173. There's no Easy Auth locally, so the app is unauthenticated — that's expected.

## One-time setup (before the first deploy)

These can't be pure IaC — they create Entra ID objects and the initial resource group, and must be run once by hand by someone with the right permissions in the tenant/subscription.

1. `scripts/setup-app-registration.sh` — creates the App Registration Easy Auth uses to sign users in. Prints `AAD_CLIENT_ID` / `AAD_CLIENT_SECRET` to store as GitHub repo secrets.
2. Edit `GITHUB_REPO` at the top of `scripts/setup-github-oidc.sh` to `<your-username>/jsonpad`, then run it — creates the resource group, a separate app registration + GitHub OIDC federated credential (no secret needed for this one), and grants it Contributor + User Access Administrator scoped to just that resource group. Prints `AZURE_CLIENT_ID` / `AZURE_TENANT_ID` / `AZURE_SUBSCRIPTION_ID` to store as GitHub repo secrets.

After that, every push to `main` deploys infra + app via `.github/workflows/deploy.yml`.

## Deploying manually (optional)

```bash
az deployment group create \
  --resource-group rg-jsonpad-prod-neu \
  --template-file infra/main.bicep \
  --parameters infra/main.bicepparam
```

(Requires `AAD_CLIENT_ID` and `AAD_CLIENT_SECRET` environment variables set, since `main.bicepparam` reads them via `readEnvironmentVariable()`.)
