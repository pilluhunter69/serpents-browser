# Installs Serpents Browser like a user would, checks the result and runs the
# tests on it. Usage: test.ps1 INSTALLER
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
$failed = 0
function Check($name, $ok, $extra = '') {
  if ($ok) { Write-Host "ok   $name $extra" } else { Write-Host "FAIL $name $extra"; $script:failed++ }
}
function Shot($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  New-Item -ItemType Directory -Force shots | Out-Null
  $picture.Save("$pwd\shots\$name.png")
}

$application = "$env:LOCALAPPDATA\Serpents Browser\Application"
$browser = "$application\chrome.exe"

# With the window, like a double click. It opens the browser at the end.
$setup = Start-Process $Installer -PassThru
Start-Sleep 3
Shot 'installer'
$setup.WaitForExit(300000) | Out-Null
Check 'the installer succeeds' ($setup.ExitCode -eq 0) "(code $($setup.ExitCode))"
Check 'the browser is there' (Test-Path $browser)
Start-Sleep 12
Check 'the installer opens the browser' (Get-Process chrome -ErrorAction SilentlyContinue | Where-Object Path -eq $browser)
Shot 'first-start'
$titles = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | ForEach-Object MainWindowTitle
Write-Host "     window title: $titles"
Get-Process chrome, serpents-helper -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2

$version = (Get-Item $browser).VersionInfo
Check 'the program has the right name' ($version.ProductName -eq 'Serpents Browser' -and $version.CompanyName -eq 'The Serpents') "($($version.ProductName), $($version.CompanyName), $($version.FileVersion))"
$entry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Serpents Browser' -ErrorAction SilentlyContinue
Check 'Windows lists it under installed apps' ($entry.DisplayName -eq 'Serpents Browser') "($($entry.DisplayName))"
$clients = Get-ChildItem 'HKCU:\Software\Clients\StartMenuInternet' -ErrorAction SilentlyContinue | ForEach-Object PSChildName
Check 'it can be the default browser' ($clients -match 'Serpents Browser') "($clients)"
$shortcuts = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs", ([Environment]::GetFolderPath('Desktop')) -Recurse -Filter '*.lnk' | Where-Object Name -match 'Serpents|Chromium' | ForEach-Object Name
Check 'there are shortcuts' ($shortcuts -contains 'Serpents Browser.lnk') "($shortcuts)"
$resources = Get-ChildItem $application -Directory | Where-Object Name -match '^\d' | ForEach-Object { "$($_.FullName)\resources" }
Check 'the pages and the helper are there' ((Test-Path "$resources\serpents\newtab.html") -and (Test-Path "$resources\serpents_helper\serpents-helper.exe"))

$env:SERPENTS_BROWSER = $browser
$env:SERPENTS_SHOTS = "$pwd\shots"
Push-Location $PSScriptRoot\..\..\test
npm ci --no-audit --no-fund
npm test
Check 'the tests pass' ($LASTEXITCODE -eq 0)
node --test online.mjs
Check 'the tests with the real internet pass' ($LASTEXITCODE -eq 0)
Pop-Location

$again = Start-Process $Installer '/silent' -PassThru -Wait
Check 'installing again without a window works' ($again.ExitCode -eq 0) "(code $($again.ExitCode))"
Check 'and leaves nothing in the temporary folder' (-not (Get-ChildItem $env:TEMP -Filter 'Serpents Browser {*'))

$remove = Get-ChildItem $application -Recurse -Filter setup.exe | Select-Object -First 1
Start-Process $remove.FullName '--uninstall --force-uninstall' -Wait
Start-Sleep 5
Check 'uninstalling removes it' (-not (Test-Path $browser))

if ($failed) { Write-Host "$failed checks failed"; exit 1 }
Write-Host 'all checks passed'
