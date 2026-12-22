# Integration test for the installed app, only on disposable hosted Windows runners
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:PRESTORE_RUNNER -ne 'github-hosted') { throw 'Run this test on a fresh GitHub-hosted Windows image.' }
$package = Join-Path $PSScriptRoot 'PreStore-Windows-x64.zip'
$expectedZip = '228a4d103b05caafe86a817cf3bfa747a169652571361133f164a6dc2d450e29'
if ((Get-FileHash $package).Hash -ne $expectedZip) { throw 'Incorrect package' }
$origin = 'https://editor-rajeev-keer.vercel.app'
$downloadPage = Invoke-WebRequest -UseBasicParsing -Uri "$origin/download?app=1" -TimeoutSec 40
if (!$downloadPage.Content.Contains('href="/downloads/PreStore-Windows-x64.zip"') -or !$downloadPage.Content.Contains('href="/downloads/PreStore-v1.apk"')) { throw 'Download page is missing a platform link' }
$storefrontResponse = Invoke-WebRequest -UseBasicParsing -Uri "$origin/?app=1" -TimeoutSec 40
$portfolioResponse = Invoke-WebRequest -UseBasicParsing -Uri "$origin/" -TimeoutSec 40
$directLink = 'href="/downloads/PreStore-Windows-x64.zip" download="PreStore-Windows-x64.zip"'
if (!$storefrontResponse.Content.Contains('Get Windows app') -or !$storefrontResponse.Content.Contains($directLink)) { throw 'Direct Windows store link missing' }
foreach ($target in @('rk-win-nav','rk-win-hero')) {
    $pattern = '<a\b(?=[^>]*' + [regex]::Escape($directLink) + ')(?=[^>]*' + $target + ')[^>]*>'
    if ($portfolioResponse.Content -notmatch $pattern) { throw "Direct download link missing on website ($target)" }
}
Write-Host 'Verified the desktop header, mobile homepage and storefront ZIP links'
$livePackage = Join-Path $env:RUNNER_TEMP 'PreStore-Windows-x64.zip'
Invoke-WebRequest -UseBasicParsing -Uri "$origin/downloads/PreStore-Windows-x64.zip" -TimeoutSec 60 -OutFile $livePackage
if ((Get-FileHash $livePackage).Hash -ne $expectedZip) { throw 'Live ZIP differs from verified package' }
Write-Host "Verified public download and SHA-256 $expectedZip"
$android = Join-Path $env:RUNNER_TEMP 'PreStore-v1.apk'
Invoke-WebRequest -UseBasicParsing -Uri "$origin/downloads/PreStore-v1.apk" -TimeoutSec 60 -OutFile $android
if ((git hash-object $android) -ne 'e7484cdac8f201efaa437b22bbfa8301c52161c1') { throw 'Check the Android download against the existing public APK' }
Write-Host 'Android download matched the existing APK'
$package = $livePackage
$temp = Join-Path $env:RUNNER_TEMP 'PreStore smoke test'
Expand-Archive -LiteralPath $package -DestinationPath $temp
$file = Join-Path $temp 'PreStore.exe'
$expectedExe = '9c82c8aca1d95eafd2491d7ffac38512bc19311898d45d852d0d29a16048d084'
if ((Get-FileHash $file).Hash -ne $expectedExe) { throw 'Incorrect binary' }
if ((Get-Item $file).VersionInfo.ProductName -ne 'PreStore') { throw 'Version resource missing' }
$folder = Join-Path $env:LOCALAPPDATA 'PreStore Desktop'
$exe = Join-Path $folder 'PreStore.exe'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'PreStore'
$desk = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'PreStore.lnk'
foreach ($path in @($folder,$menu,$desk)) { if (Test-Path $path) { throw 'Test requires a clean account' } }
Write-Host 'Verified package, executable, Windows version resource and clean account'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
function Invoke-SetupButton([Diagnostics.Process] $app,[string] $label) {
    $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$app.Id)
    $button = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
    $expire = (Get-Date).AddSeconds(25)
    $labels = @()
    while ((Get-Date) -lt $expire) {
        if ($app.HasExited) { throw "Exited before $label with code $($app.ExitCode)" }
        $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$condition)
        foreach ($window in $windows) {
            $labels = @()
            foreach ($b in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,$button)) {
                $name = $b.Current.Name.Replace('&','')
                $labels += $name
                if ($name.StartsWith($label)) {
                    $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                    Write-Host "Selected $label"
                    Start-Sleep -Milliseconds 450
                    return
                }
            }
        }
        Start-Sleep -Milliseconds 400
    }
    throw "Missing button $label. Available buttons $labels"
}
function Assert-Exit([Diagnostics.Process] $app) {
    if (!$app.WaitForExit(20000) -or $app.ExitCode -ne 0) { throw "Setup failed, exit code $($app.ExitCode)" }
}
$app = Start-Process -FilePath $file -PassThru
Invoke-SetupButton $app 'Open once'
Assert-Exit $app
if (Test-Path $folder) { throw 'Open once wrote an installation' }
Write-Host 'Open once succeeded'
$app = Start-Process -FilePath $file -PassThru
Invoke-SetupButton $app 'Install and open'
Assert-Exit $app
if ((Get-FileHash $exe).Hash -ne $expectedExe) { throw 'Installed copy differs' }
$shell = New-Object -ComObject WScript.Shell
$links = @{'PreStore'='--home';'PreStore AI Studio'='--studio';'PreStore SmartMatch'='--smartmatch';'PreStore Library'='--library'}
foreach ($key in $links.Keys) {
    $link = $shell.CreateShortcut((Join-Path $menu "$key.lnk"))
    if ($link.TargetPath -ne $exe -or $link.Arguments -ne $links[$key]) { throw "Broken shortcut $key" }
}
if ($shell.CreateShortcut($desk).TargetPath -ne $exe) { throw 'Desktop shortcut missing' }
Write-Host 'Installed file and five Windows shell links verified'
foreach ($arg in $links.Values) {
    $client = Start-Process -FilePath $exe -ArgumentList $arg -PassThru
    Assert-Exit $client
    Write-Host "Launched $arg"
}
$app = Start-Process -FilePath $file -PassThru
Invoke-SetupButton $app 'Remove PreStore'
Invoke-SetupButton $app 'Yes'
Invoke-SetupButton $app 'OK'
Assert-Exit $app
foreach ($path in @($folder,$menu,$desk)) { if (Test-Path $path) { throw 'Uninstall left files behind' } }
Write-Host 'Windows installation and uninstall passed'
