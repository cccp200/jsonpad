#!/usr/bin/env bash
# One-time setup: creates the Entra ID App Registration jsonpad's Easy Auth
# uses to sign users in. Run once, by hand, by someone with permission to
# create app registrations in the tenant. Not part of CI/CD.
set -euo pipefail

APP_NAME="jsonpad"
TENANT_ID="348063e6-d1f3-4d32-9c31-ea3cf79d9cd0"
REDIRECT_URI="https://jsonpad.azurewebsites.net/.auth/login/aad/callback"

echo "Creating app registration '$APP_NAME' (single-tenant, tenant $TENANT_ID)..."
APP_ID=$(az ad app create \
  --display-name "$APP_NAME" \
  --sign-in-audience AzureADMyOrg \
  --web-redirect-uris "$REDIRECT_URI" \
  --query appId -o tsv)

echo "Created app registration. Client ID: $APP_ID"

echo "Enabling ID token issuance (Easy Auth uses the hybrid code+id_token flow)..."
az ad app update --id "$APP_ID" --enable-id-token-issuance true

echo "Creating a client secret (valid 2 years)..."
SECRET=$(az ad app credential reset \
  --id "$APP_ID" \
  --display-name "easyauth" \
  --years 2 \
  --query password -o tsv)

cat <<EOF

Done. Store these as GitHub Actions repository secrets/variables — they are
never committed to source control:

  AAD_CLIENT_ID     = $APP_ID
  AAD_CLIENT_SECRET = $SECRET   (shown once — copy it now)

gh secret set AAD_CLIENT_ID --body "$APP_ID"
gh secret set AAD_CLIENT_SECRET --body "$SECRET"
EOF
