#!/usr/bin/env bash
# One-time setup: creates the resource group, plus a separate app registration
# + federated credential so GitHub Actions can deploy via OIDC (no client
# secret for the deployment identity itself). Run once, by hand, by someone
# with Owner/User Access Administrator rights on the subscription. Scope is
# deliberately limited to the single resource group this project owns.
set -euo pipefail

GITHUB_REPO="<your-github-username>/jsonpad"   # <-- fill in before running
SUBSCRIPTION_ID="9f4dc8ac-2fc8-4ca8-a1b7-9989e2bf9326"
RESOURCE_GROUP="rg-jsonpad-prod-neu"
LOCATION="northeurope"
APP_NAME="jsonpad-github-deploy"

echo "Creating resource group $RESOURCE_GROUP..."
az group create --name "$RESOURCE_GROUP" --location "$LOCATION" \
  --tags project=jsonpad workload=jsonpad managedBy=manual environment=prod

echo "Creating deployment app registration '$APP_NAME'..."
APP_ID=$(az ad app create --display-name "$APP_NAME" --query appId -o tsv)
az ad sp create --id "$APP_ID" >/dev/null

echo "Adding GitHub OIDC federated credential for repo $GITHUB_REPO (branch main)..."
az ad app federated-credential create --id "$APP_ID" --parameters "{
  \"name\": \"github-main\",
  \"issuer\": \"https://token.actions.githubusercontent.com\",
  \"subject\": \"repo:${GITHUB_REPO}:ref:refs/heads/main\",
  \"audiences\": [\"api://AzureADTokenExchange\"]
}"

RG_SCOPE="/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}"

echo "Granting Contributor + User Access Administrator on $RG_SCOPE..."
az role assignment create --assignee "$APP_ID" --role "Contributor" --scope "$RG_SCOPE"
az role assignment create --assignee "$APP_ID" --role "User Access Administrator" --scope "$RG_SCOPE"

TENANT_ID=$(az account show --query tenantId -o tsv)

cat <<EOF

Done. Store these as GitHub Actions repository secrets:

  AZURE_CLIENT_ID       = $APP_ID
  AZURE_TENANT_ID       = $TENANT_ID
  AZURE_SUBSCRIPTION_ID = $SUBSCRIPTION_ID

gh secret set AZURE_CLIENT_ID --body "$APP_ID"
gh secret set AZURE_TENANT_ID --body "$TENANT_ID"
gh secret set AZURE_SUBSCRIPTION_ID --body "$SUBSCRIPTION_ID"
EOF
