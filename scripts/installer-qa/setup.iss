[Setup]
AppId=org.threedstudio.desktop.local
AppName=3D Studio
AppVersion=0.7.7
DefaultDirName={localappdata}\Programs\3D Studio
DefaultGroupName=3D Studio
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=3D-Studio-0.7.7-Windows-x64-unsigned-setup
Compression=zip

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\3D Studio"; Filename: "{app}\3D Studio.exe"
