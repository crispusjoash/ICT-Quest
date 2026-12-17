# Full, deterministic rebuild of the purple/logo-free course tree from the untouched originals in app\courses.
# Generated trees are the only deletion targets; both must resolve inside this repository.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot))
Set-Location $root

function Assert-GeneratedTarget([string]$relative, [string]$label) {
    $full = [IO.Path]::GetFullPath((Join-Path $root $relative))
    $prefix = $root.TrimEnd('\') + '\'
    if (-not $full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to remove ${label}: $full is outside $root"
    }
    if ($full.TrimEnd('\') -eq $root.TrimEnd('\')) {
        throw "Refusing to remove ${label}: path resolves to the repository root"
    }
    if (Test-Path -LiteralPath $full) {
        $item = Get-Item -LiteralPath $full -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Refusing to remove ${label}: $full is a reparse point/junction"
        }
        $real = [IO.Path]::GetFullPath($item.FullName)
        if (-not $real.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to remove ${label}: $full resolves outside $root"
        }
    }
    return $full
}

$src = Join-Path $root 'app\courses'
if (-not (Test-Path -LiteralPath $src)) { throw "Original source tree missing: $src" }
$srcItem = Get-Item -LiteralPath $src -Force
if ($srcItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "Original source tree is a reparse point; refusing to build: $src"
}

$branded = Assert-GeneratedTarget 'app\courses-branded' 'courses-branded'
$content = Assert-GeneratedTarget 'app\content' 'content'
if ($branded -eq $src -or $content -eq $src -or $branded -eq $content) {
    throw 'Refusing to build: source and generated paths overlap'
}

Remove-Item -LiteralPath $branded -Recurse -Force -ErrorAction SilentlyContinue
python scripts\patch-brand.py            # 1. menu background: pink UI -> purple, Fusion logo area -> white
if ($LASTEXITCODE -ne 0) { throw 'patch-brand.py failed' }
python scripts\brand-images.py           # 2. logo bitmaps removed; pink bitmap pixels -> purple
if ($LASTEXITCODE -ne 0) { throw 'brand-images.py failed' }
python scripts\brand-all.py              # 3. pink vector fills/gradients/lines/text -> purple
if ($LASTEXITCODE -ne 0) { throw 'brand-all.py failed' }
node scripts\build-content.js            # 4. app\content = originals + branded overlays
if ($LASTEXITCODE -ne 0) { throw 'build-content.js failed' }

if (-not (Test-Path -LiteralPath (Join-Path $src 'mainMenu.swf'))) {
    throw 'Original source was unexpectedly modified or removed: app\courses\mainMenu.swf'
}
if (-not (Test-Path -LiteralPath (Join-Path $content 'index.swf'))) {
    throw 'Generated content is incomplete: app\content\index.swf'
}
Write-Host 'Brand/content build complete: app\content'

python (Join-Path $PSScriptRoot 'generate-app-icon.py')
