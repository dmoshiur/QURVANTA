#Requires -Version 5.1
<#
.SYNOPSIS
    Starts the QURVANTA production server via PM2 (serving both API + React SPA).
#>
$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RepoRoot

New-Item -ItemType Directory -Force -Path (Join-Path $RepoRoot 'logs') | Out-Null

if (-not (Test-Path (Join-Path $RepoRoot 'apps\api\dist\index.js')) -or
    -not (Test-Path (Join-Path $RepoRoot 'apps\web\dist\index.html'))) {
    Write-Host 'Building @qurvanta/shared, @qurvanta/api, and @qurvanta/web...' -ForegroundColor Cyan
    npm run build
}

$pm2 = Get-Command pm2 -ErrorAction SilentlyContinue
if ($pm2) {
    pm2 startOrRestart (Join-Path $RepoRoot 'deploy\windows\ecosystem.config.cjs') --update-env
    pm2 save
    pm2 status
} else {
    Write-Host 'PM2 not installed globally; starting directly with Node.js (install with `npm i -g pm2` for daemon mode)...' -ForegroundColor Yellow
    $env:NODE_ENV = 'production'
    $env:HOST = '0.0.0.0'
    if (-not $env:PORT) { $env:PORT = '4000' }
    node (Join-Path $RepoRoot 'apps\api\dist\index.js')
}
