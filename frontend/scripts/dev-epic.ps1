$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'HASHI / Epic Online Services - cliente de desarrollo'
Write-Host 'Usa los datos de la aplicacion HASHI. No introduzcas tu contrasena de Epic.'
if ([string]::IsNullOrWhiteSpace($env:HASHI_EPIC_CLIENT_ID)) {
    $env:HASHI_EPIC_CLIENT_ID = Read-Host 'Client ID'
}
if ([string]::IsNullOrWhiteSpace($env:HASHI_EPIC_DEPLOYMENT_ID)) {
    $env:HASHI_EPIC_DEPLOYMENT_ID = Read-Host 'Deployment ID'
}
if ([string]::IsNullOrWhiteSpace($env:HASHI_EPIC_CLIENT_SECRET)) {
    $value = Read-Host 'Client Secret' -AsSecureString
    try {
        $env:HASHI_EPIC_CLIENT_SECRET = [System.Net.NetworkCredential]::new('', $value).Password
    } finally {
        $value.Dispose()
    }
}
foreach ($key in 'HASHI_EPIC_CLIENT_ID', 'HASHI_EPIC_DEPLOYMENT_ID', 'HASHI_EPIC_CLIENT_SECRET') {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key))) {
        throw "Falta $key"
    }
}
try {
    & .\node_modules\.bin\electron-vite.cmd dev -w
    exit $LASTEXITCODE
} finally {
    $env:HASHI_EPIC_CLIENT_SECRET = $null
}
