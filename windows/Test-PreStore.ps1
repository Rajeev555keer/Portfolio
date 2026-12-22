# Integration test for the installed app, only on disposable hosted Windows runners
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Run this test on a fresh GitHub-hosted Windows image.' }
$package = Join-Path $PSScriptRoot 'PreStore-Windows-x64.zip'
$expectedZip = '228a4d103b05caafe86a817cf3bfa747a169652571361133f164a6dc2d450e29'
if ((Get-FileHash $package).Hash -ne $expectedZip) { throw 'Incorrect package' }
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
