$ErrorActionPreference = 'Stop'

$taskName = 'Drogueria - Sync Supabase cada 5 min'
$root = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $root 'scripts\sync-supabase-hidden.vbs'

if (-not (Test-Path $vbs)) {
    throw "No se encontro el lanzador oculto: $vbs"
}

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if (-not $task) {
    $task = Get-ScheduledTask | Where-Object { $_.TaskName -like 'Drogueria*5 min*' } | Select-Object -First 1
    if (-not $task) {
        throw "No se encontro la tarea programada de sync cada 5 minutos."
    }
    $taskName = $task.TaskName
}

$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$action = New-ScheduledTaskAction -Execute $wscript -Argument ('//B //NoLogo "' + $vbs + '"') -WorkingDirectory $root

Set-ScheduledTask -TaskName $taskName -Action $action | Out-Null

$info = Get-ScheduledTaskInfo -TaskName $taskName
Write-Host "Tarea actualizada: $taskName"
Write-Host "Accion: $wscript //B //NoLogo `"$vbs`""
Write-Host "Proxima ejecucion: $($info.NextRunTime)"
