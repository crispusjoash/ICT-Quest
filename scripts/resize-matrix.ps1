param([string[]]$Modes = @('full', '1400x900', '800x560'))
# Runs tests/resize-next.json with the window in each mode; shots in test_screenshots\rs-<mode>, log rs-<mode>.log
$root = Split-Path $PSScriptRoot
foreach ($m in $Modes) {
  $env:ICTL_MODE = $m
  $env:ICTL_DRIVER = Join-Path $root 'scripts\drive-resize.js'
  $env:ICTL_STEPS = Join-Path $root 'tests\resize-next.json'
  $env:ICTL_SHOTS = Join-Path $root "test_screenshots\rs-$m"
  $env:ICTL_LOG = Join-Path $root "test_screenshots\rs-$m.log"
  Remove-Item $env:ICTL_LOG -ErrorAction SilentlyContinue
  & node (Join-Path $root 'node_modules\electron\cli.js') $root 2>&1 | Out-Null
  "== $m"
  Get-Content $env:ICTL_LOG | Where-Object { $_ -match 'mode |click|ERROR' } | ForEach-Object { $_.Substring(25) }
}
