#Requires -Version 5.1
<#
.SYNOPSIS
    Registers a Windows Scheduled Task so QURVANTA auto-starts automatically after reboot.
    Run in an elevated PowerShell prompt (Run as Administrator).
#>
param(
    [string]$TaskName = 'QURVANTA-Server',
    [switch]$IncludeCloudflared
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$StartScript = Join-Path $PSScriptRoot 'start-qurvanta.ps1'

Write-Host "Registering Windows startup task '$TaskName' for $RepoRoot..." -ForegroundColor Cyan

$Action = New-ScheduledTaskAction `
    -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$StartScript`"" `
    -WorkingDirectory $RepoRoot

$Trigger = New-ScheduledTaskTrigger -AtStartup
$Trigger.Delay = 'PT15S'

$Settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Days 0)

$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Highest

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Settings $Settings `
    -Principal $Principal `
    -Description 'Auto-starts the QURVANTA Quran Learning Platform server via PM2.' `
    -Force | Out-Null

Write-Host "✓ Scheduled task '$TaskName' installed. Verify with: Get-ScheduledTask -TaskName $TaskName" -ForegroundColor Green

if ($IncludeCloudflared) {
    $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cf) {
        Write-Host 'To run Cloudflare Tunnel as a native Windows service, run:' -ForegroundColor Yellow
        Write-Host '  cloudflared service install <YOUR_TUNNEL_TOKEN>'
    } else {
        Write-Host 'cloudflared not found in PATH. Install from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/' -ForegroundColor Yellow
    }
}
