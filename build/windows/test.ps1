# Installs Serpents Browser like a user would, checks the result and runs the
# tests on it. Usage: test.ps1 INSTALLER, with the name of the release that has it
# in RELEASE.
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

function Keys($keys, $seconds = 2) {
  [System.Windows.Forms.SendKeys]::SendWait($keys)
  Start-Sleep $seconds
}

Add-Type -Namespace Native -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, System.UIntPtr extra);
'@
function Click($x, $y) {
  [Native.Mouse]::SetCursorPos($x, $y) | Out-Null
  [Native.Mouse]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
  [Native.Mouse]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
}

$defender = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe"
if (Test-Path $defender) {
  & $defender -SignatureUpdate | Out-Null
  $report = & $defender -Scan -ScanType 3 -DisableRemediation -File (Resolve-Path $Installer).Path
  Check 'Windows Defender finds nothing' ($LASTEXITCODE -eq 0) "(code ${LASTEXITCODE}, $($report | Select-Object -Last 1))"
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

# Saving videos needs yt-dlp. The browser offers to install it.
Push-Location $PSScriptRoot\..\..\test
node download.mjs
Check 'videos can be saved' ($LASTEXITCODE -eq 0)
Pop-Location

# Pictures of what the tests cannot see: menus, private windows and the window itself.
Start-Process $browser "--user-data-dir=$env:TEMP\serpents-look --no-first-run --start-maximized https://github.com/pilluhunter69/serpents-browser"
Start-Sleep 10
Shot 'look-site'
Keys '%f'
Shot 'look-menu'
Keys '{ESC}{ESC}' 1
Keys '+{F10}'
Shot 'look-page-menu'
Keys '{ESC}{ESC}' 1
Keys '^t' 1
Keys 'chrome://settings/importData{ENTER}' 4
Shot 'look-import'
Keys '^+n' 5
Shot 'look-private'
Get-Process chrome, serpents-helper -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2

$again = Start-Process $Installer '/silent' -PassThru -Wait
Check 'installing again without a window works' ($again.ExitCode -eq 0) "(code $($again.ExitCode))"
Check 'and leaves nothing in the temporary folder' (-not (Get-ChildItem $env:TEMP -Filter 'Serpents Browser {*'))

# Updates are downloaded with the browser itself, so it is usually open.
$versionFile = "$resources\serpents\version.json"
$newest = Get-Content $versionFile -Raw
Set-Content $versionFile '{"version":"an older one"}'
# Stopping the browser above looked like a crash, and after one it does not open the tabs by itself.
Remove-Item "$env:LOCALAPPDATA\Serpents Browser\User Data" -Recurse -Force
Start-Process $browser 'https://example.org/ https://example.com/'
Start-Sleep 12
$update = Start-Process $Installer -PassThru
Start-Sleep 4
Shot 'installer-asks'
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
Click ($screen.Left + ($screen.Width - 520) / 2 + 204) ($screen.Top + ($screen.Height - 320) / 2 + 281)
Start-Sleep 2
Shot 'installer-updates'
$update.WaitForExit(300000) | Out-Null
Check 'an update works while the browser is open' ($update.ExitCode -eq 0) "(code $($update.ExitCode))"
Check 'and replaces the files' ((Get-Content $versionFile -Raw) -eq $newest)
Start-Sleep 10
Shot 'after-update'
$titles = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | ForEach-Object MainWindowTitle
Check 'the browser opens again with the same tabs' ("$titles" -like 'Example Domain*') "($titles)"
Get-Process chrome, serpents-helper -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2

# The browser can also update itself: right away with a button, or after it was closed.
foreach ($how in 'now', 'later') {
  Set-Content $versionFile '{"version":"0.0.1"}'
  Push-Location $PSScriptRoot\..\..\test
  node update.mjs $how $env:RELEASE
  Check "the browser closes for an update ($how)" ($LASTEXITCODE -eq 0)
  Pop-Location
  $end = (Get-Date).AddMinutes(3)
  while ((Get-Content $versionFile -Raw -ErrorAction SilentlyContinue) -ne $newest -and (Get-Date) -lt $end) { Start-Sleep 1 }
  Check "and is up to date afterwards ($how)" ((Get-Content $versionFile -Raw -ErrorAction SilentlyContinue) -eq $newest)
  Start-Sleep 15
  Shot "update-$how"
  $open = [bool](Get-Process chrome -ErrorAction SilentlyContinue | Where-Object Path -eq $browser)
  Check "it only opens again if somebody asked for the update ($how)" ($open -eq ($how -eq 'now'))
  Get-Process chrome, serpents-helper -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep 2
}

$remove = Get-ChildItem $application -Recurse -Filter setup.exe | Select-Object -First 1
Start-Process $remove.FullName '--uninstall --force-uninstall' -Wait
Start-Sleep 5
Check 'uninstalling removes it' (-not (Test-Path $browser))

if ($failed) { Write-Host "$failed checks failed"; exit 1 }
Write-Host 'all checks passed'
