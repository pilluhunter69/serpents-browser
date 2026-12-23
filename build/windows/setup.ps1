# Prepares a Windows machine: Python packages, the Windows SDK, and a checkout of
# the base project in D:\b with this project inside it.
$ErrorActionPreference = 'Stop'
$settings = @{}
Get-Content serpents/build/base.env | Where-Object { $_ -match '^(\w+)=(.+)$' } | ForEach-Object { $settings[$Matches[1]] = $Matches[2] }

# Keep line endings as they are, or the patches would not fit.
git config --global core.autocrlf false
git config --global core.longpaths true
git clone -q --depth 1 --recurse-submodules --shallow-submodules --branch $settings.WINDOWS_BASE_TAG `
  https://github.com/ungoogled-software/ungoogled-chromium-windows.git D:\b
if ($LASTEXITCODE) { throw 'could not download the base project' }
Copy-Item -Recurse serpents D:\b\serpents
python -m pip install -q httplib2==0.22.0 clang==21.1.7
if ($LASTEXITCODE) { throw 'could not install the Python packages' }

# The same Windows SDK as in the base project's own build.
$sdk = 'C:\Program Files (x86)\Windows Kits\10\Include\10.0.28000.0'
if (-not (Test-Path $sdk)) {
  $installer = "$env:TEMP\winsdksetup.exe"
  Invoke-WebRequest -Uri 'https://download.microsoft.com/download/38ab8f6d-3676-4860-ae84-3361308b9d7f/KIT_BUNDLE_WINDOWSSDK_MEDIACREATION/winsdksetup.exe' -OutFile $installer
  $features = '/features OptionId.DesktopCPPx64 OptionId.DesktopCPPx86 OptionId.DesktopCPPArm64 OptionId.WindowsDesktopDebuggers OptionId.UWPCPP OptionId.SigningTools /q /norestart /ceip off'
  $process = Start-Process -FilePath $installer -ArgumentList $features -PassThru -Wait
  if ($process.ExitCode -ne 0 -or -not (Test-Path $sdk)) { throw "the Windows SDK could not be installed ($($process.ExitCode))" }
}
# Changed source files get the date this run started on, which is the same on all
# machines. Otherwise the last machine would compile everything once more.
$started = gh api "repos/$env:GITHUB_REPOSITORY/actions/runs/$env:GITHUB_RUN_ID" --jq .created_at
if ($LASTEXITCODE) { throw 'could not ask when this run started' }
"SERPENTS_TIME=$([DateTimeOffset]::Parse($started).ToUnixTimeSeconds())" >> $env:GITHUB_ENV
Get-PSDrive C, D | Format-Table Name, Used, Free
# Checking hundreds of thousands of small files for viruses takes longer than making them.
Add-MpPreference -ExclusionPath D:\b, D:\a -ErrorAction Continue
Get-MpPreference | Format-List DisableRealtimeMonitoring, ExclusionPath
