# Full, deterministic rebuild of the branded content from the untouched originals in app\courses.
$root = Split-Path $PSScriptRoot
Set-Location $root
Remove-Item -Recurse -Force app\courses-branded -ErrorAction SilentlyContinue
python scripts\patch-brand.py            # 1. menu background banner / baked logo (mainMenu.swf)
python scripts\brand-images.py           # 2. Fusion logo bitmaps -> ICT Learning; pink bitmaps -> amber
python scripts\brand-all.py              # 3. pink vector fills / gradients / text colours -> palette
node scripts\build-content.js            # 4. app\content = originals + branded overlays
