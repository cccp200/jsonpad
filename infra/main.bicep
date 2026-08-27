// Deployed at resource-group scope on purpose: the resource group is created once
// manually (see /scripts), so the GitHub Actions deployment identity only ever
// needs Contributor + User Access Administrator on this one resource group,
// not subscription-wide rights.

@description('Environment identifier — used in resource names and tags.')
param environmentName string = 'prod'

@description('Azure region for all resources.')
param location string = 'northeurope'

@description('Short workload identifier used in resource names.')
param workload string = 'jsonpad'

@description('Public-facing Web App name (becomes <name>.azurewebsites.net).')
param webAppName string = 'jsonpad'

@description('Entra ID App Registration client ID used for Easy Auth.')
param aadClientId string

@description('Entra ID tenant ID the app is restricted to.')
param aadTenantId string = '348063e6-d1f3-4d32-9c31-ea3cf79d9cd0'

@secure()
@description('Entra ID App Registration client secret used for Easy Auth.')
param aadClientSecret string

@description('Cost center tag value.')
param costCenter string = 'TBD'

var regionAbbreviation = 'neu'

var defaultTags = {
  project: 'jsonpad'
  environment: environmentName
  workload: workload
  managedBy: 'bicep'
  costCenter: costCenter
  createdBy: 'github-actions'
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: {
    name: 'st${workload}${environmentName}${regionAbbreviation}'
    location: location
    tags: defaultTags
  }
}

module webapp 'modules/webapp.bicep' = {
  name: 'webapp'
  params: {
    name: webAppName
    location: location
    tags: defaultTags
    storageBlobEndpoint: storage.outputs.blobEndpoint
    aadClientId: aadClientId
    aadTenantId: aadTenantId
    aadClientSecret: aadClientSecret
  }
}

module rbac 'modules/rbac.bicep' = {
  name: 'rbac'
  params: {
    storageAccountName: storage.outputs.storageAccountName
    principalId: webapp.outputs.principalId
  }
}

output webAppName string = webapp.outputs.webAppName
output webAppHostname string = webapp.outputs.defaultHostname
