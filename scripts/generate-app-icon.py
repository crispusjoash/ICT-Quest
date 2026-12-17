from pathlib import Path
from logo_design import emblem
r=Path(__file__).resolve().parents[1]
im=emblem(512)
for folder in [r/'branding',r/'src/assets']:
 folder.mkdir(exist_ok=True);im.save(folder/'icon.png');im.save(folder/'icon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
im.resize((256,256)).save(r/'src/assets/emblem.png')
print('Generated the original ICT Quest compass design in blue')
