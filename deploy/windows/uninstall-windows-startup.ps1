#Requires -Version 5.1
param([string]$TaskName = 'QURVANTA-Server')
$ErrorActionPreference = 'SilentlyContinue'
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
pm2 stop qurvanta-server
pm2 delete qurvanta-server
Write-Host "Removed task '$TaskName' and stopped PM2 process." -ForegroundColor Green
