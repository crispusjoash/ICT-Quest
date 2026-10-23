param([string]$Steps, [string]$Name, [int]$N = 5, [string]$Content = "")
# Re-runs a step file N times; later shots of each run are renamed <name>_runK_<shot>.png and classified.
$root = Split-Path $PSScriptRoot
for ($k = 1; $k -le $N; $k++) {
  $log = & (Join-Path $root 'scripts\run-steps.ps1') -Steps $Steps -Name "$Name$k" -Content $Content
  $errs = $log | Select-String 'console\[[23]\]|404|BLOCKED|GONE|UNRESPONSIVE' | Where-Object { $_ -notmatch 'Security|AudioBufferSourceNode|Connecting nodes' }
  "run $k : $(@($errs).Count) error lines"; $errs | select -first 5
}
