using 'main.bicep'

param environmentName = 'prod'
param location = 'northeurope'
param workload = 'jsonpad'
param webAppName = 'jsonpad'
param aadTenantId = '348063e6-d1f3-4d32-9c31-ea3cf79d9cd0'
param costCenter = 'TBD'

// Supplied at deploy time — never committed. GitHub Actions sets these
// as process environment variables from repo secrets before deployment.
param aadClientId = readEnvironmentVariable('AAD_CLIENT_ID')
param aadClientSecret = readEnvironmentVariable('AAD_CLIENT_SECRET')
