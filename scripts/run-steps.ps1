param([string]$Steps, [string]$Name, [string]$Content = "")
# Runs the app with a step file; writes test_screenshots\v2\run-<Name>.log
$root = Split-Path $PSScriptRoot
$env:ICTL_DRIVER = Join-Path $root 'scripts\drive-steps.js'
$env:ICTL_STEPS = (Resolve-Path $Steps).Path
$env:ICTL_LOG = Join-Path $root "test_screenshots\v2\run-$Name.log"
if ($Content) { $env:ICTL_CONTENT = $Content }
Remove-Item $env:ICTL_LOG -ErrorAction SilentlyContinue
& node (Join-Path $root 'node_modules\electron\cli.js') $root 2>&1 | Out-Null
Get-Content $env:ICTL_LOG | Where-Object { $_ -notmatch 'Security|Policy|electronjs|^\s*$|This (warning|renderer)|once the|this app|For more|^\s+(Policy|this)' }
