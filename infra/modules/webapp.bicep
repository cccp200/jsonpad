@description('Name of the Web App (also determines its azurewebsites.net hostname).')
param name string

@description('Azure region.')
param location string

@description('Tags to apply to the resources.')
param tags object

@description('Blob endpoint of the storage account the app reads/writes documents to.')
param storageBlobEndpoint string

@description('Entra ID App Registration client ID used for Easy Auth.')
param aadClientId string

@description('Entra ID tenant ID the app is restricted to.')
param aadTenantId string

@secure()
@description('Entra ID App Registration client secret used for Easy Auth.')
param aadClientSecret string

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'plan-${name}'
  location: location
  tags: tags
  kind: 'linux'
  sku: {
    name: 'F1'
    tier: 'Free'
  }
  properties: {
    reserved: true
  }
}

resource site 'Microsoft.Web/sites@2023-12-01' = {
  name: name
  location: location
  tags: tags
  kind: 'app,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'DOTNETCORE|10.0'
      alwaysOn: false
      ftpsState: 'Disabled'
      appSettings: [
        {
          name: 'Storage__AccountUri'
          value: storageBlobEndpoint
        }
        {
          name: 'MICROSOFT_PROVIDER_AUTHENTICATION_SECRET'
          value: aadClientSecret
        }
      ]
    }
  }
}

resource authSettings 'Microsoft.Web/sites/config@2022-09-01' = {
  parent: site
  name: 'authsettingsV2'
  properties: {
    globalValidation: {
      requireAuthentication: true
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureactivedirectory'
    }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        registration: {
          clientId: aadClientId
          clientSecretSettingName: 'MICROSOFT_PROVIDER_AUTHENTICATION_SECRET'
          openIdIssuer: '${environment().authentication.loginEndpoint}${aadTenantId}/v2.0'
        }
        validation: {
          defaultAuthorizationPolicy: {
            allowedApplications: [
              aadClientId
            ]
          }
        }
      }
    }
    login: {
      tokenStore: {
        enabled: true
      }
    }
  }
}

output webAppName string = site.name
output principalId string = site.identity.principalId
output defaultHostname string = site.properties.defaultHostName
