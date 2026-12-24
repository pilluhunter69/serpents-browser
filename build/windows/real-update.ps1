# The installed browser finds the newest version on the real Releases page and installs it when it is closed.
$ErrorActionPreference = 'Stop'
$application = "$env:LOCALAPPDATA\Serpents Browser\Application"
Start-Process .\Serpents-Browser-Setup.exe /silent -Wait
$versionFile = (Get-ChildItem "$application\*\resources\serpents\version.json" | Select-Object -First 1).FullName
$newest = Get-Content $versionFile -Raw
Write-Host "installed: $newest"
Set-Content $versionFile '{"version":"1.0.5","extension":"1.0.5.1"}'
$env:SERPENTS_BROWSER = "$application\chrome.exe"
Push-Location test
npm ci
node real-update.mjs
$code = $LASTEXITCODE
Pop-Location
Write-Host "the browser closed ($code)"
$end = (Get-Date).AddMinutes(4)
while ((Get-Content $versionFile -Raw -ErrorAction SilentlyContinue) -ne $newest -and (Get-Date) -lt $end) { Start-Sleep 1 }
Write-Host "now: $(Get-Content $versionFile -Raw -ErrorAction SilentlyContinue)"
if ($code -or (Get-Content $versionFile -Raw) -ne $newest) { exit 1 }
Start-Sleep 5
Push-Location test
node real-update.mjs after
Pop-Location
