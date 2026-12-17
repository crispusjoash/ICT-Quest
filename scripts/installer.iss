; ICT Quest universal installer: Windows 7 SP1 - 11, 32-bit and 64-bit.
; Needs dist\universal (run: node scripts/package-universal.js) and src\assets\icon.ico.
; Build: ISCC.exe scripts\installer.iss   ->  release\ICT-Quest-Setup.exe
; The 32-bit build installs on 32-bit Windows, the 64-bit build on 64-bit Windows. Course content is shared.

#define AppName "ICT Quest v1"
#define AppVersion "0.3.0"

[Setup]
AppId={{B1D7C2F4-6A1E-4C3B-9E57-1C7A0F5D2A91}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=ICT Quest
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputDir=..\release
OutputBaseFilename=ICT-Quest-v1-Windows-x86-x64-Setup
SetupIconFile=..\src\assets\icon.ico
UninstallDisplayIcon={app}\icon.ico
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
; Windows 7 SP1 or later
MinVersion=6.1sp1
ArchitecturesInstallIn64BitMode=x64
; no admin rights needed: installs per user unless the user chooses "all users"
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\dist\universal\content\*"; DestDir: "{app}\content"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "..\dist\universal\x64\*"; DestDir: "{app}\x64"; Flags: recursesubdirs createallsubdirs ignoreversion; Check: Is64BitInstallMode
Source: "..\dist\universal\ia32\*"; DestDir: "{app}\ia32"; Flags: recursesubdirs createallsubdirs ignoreversion; Check: not Is64BitInstallMode
Source: "..\src\assets\icon.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\universal\README.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\x64\ICT Quest.exe"; IconFilename: "{app}\icon.ico"; Check: Is64BitInstallMode
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\ia32\ICT Quest.exe"; IconFilename: "{app}\icon.ico"; Check: not Is64BitInstallMode
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\x64\ICT Quest.exe"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon; Check: Is64BitInstallMode
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\ia32\ICT Quest.exe"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon; Check: not Is64BitInstallMode

[Run]
Filename: "{app}\x64\ICT Quest.exe"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent; Check: Is64BitInstallMode
Filename: "{app}\ia32\ICT Quest.exe"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent; Check: not Is64BitInstallMode
