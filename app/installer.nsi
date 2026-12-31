; The Windows installer. app/build.js passes VERSION, SOURCE (the folder to pack), FILES (what the uninstaller removes), SIDE (a picture) and OUT.
; It installs for one user, so it never asks for an administrator, and it leaves sounds and settings alone.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include WinVer.nsh
!include x64.nsh

!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AudioForge"
!define EXE "AudioForge.exe"
!define UNEXE "Uninstall AudioForge.exe"

Name "AudioForge"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\AudioForge"
InstallDirRegKey HKCU "Software\AudioForge" "Folder"
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ManifestDPIAware true
ManifestSupportedOS all
BrandingText "AudioForge ${VERSION}"
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "AudioForge"
VIAddVersionKey "FileDescription" "AudioForge Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" ""

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDE}"
!define MUI_ABORTWARNING
!define MUI_DIRECTORYPAGE_TEXT_TOP "AudioForge makes and edits sound effects for games, by hand or with Claude. Choose where the program goes. Your sounds are kept in your Documents folder."
!define MUI_FINISHPAGE_TITLE "AudioForge is installed"
!define MUI_FINISHPAGE_TEXT "When it opens, press Claude at the top right to let Claude make sounds in it."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open AudioForge now"
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes AudioForge from this PC, and MOSS, the AI model for sounds, if it was set up. Your sounds and settings stay. The AudioForge extension in the Claude app can be removed there, under Settings, Extensions."
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Var WantLink ; whether a shortcut on the desktop is wanted

; Asks a running AudioForge to close, which saves what is open. Claude's tools run as the same program without a window, so what is left after that is stopped.
!macro CLOSE un
Function ${un}CloseApp
  nsExec::Exec 'taskkill /IM ${EXE}'
  Pop $0
  StrCpy $1 0
  ${While} $1 < 12
    nsExec::ExecToStack 'cmd /d /c tasklist /NH /FI "IMAGENAME eq ${EXE}" | find /I "${EXE}"'
    Pop $0
    Pop $2
    ${If} $0 != 0
      Return
    ${EndIf}
    Sleep 250
    IntOp $1 $1 + 1
  ${EndWhile}
  nsExec::Exec 'taskkill /F /IM ${EXE}'
  Pop $0
  Sleep 500
FunctionEnd
!macroend
!insertmacro CLOSE ""
!insertmacro CLOSE "un."

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "AudioForge needs Windows 10 or 11, 64 bit." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section
  Call CloseApp
  StrCpy $WantLink 1

  ; An earlier version goes first, so none of its files stay behind.
  ReadRegStr $R0 HKCU "Software\AudioForge" "Folder"
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\${UNEXE}"
    ${IfNot} ${FileExists} "$DESKTOP\AudioForge.lnk"
      StrCpy $WantLink 0 ; the person took it off the desktop
    ${EndIf}
    InitPluginsDir
    CopyFiles /SILENT "$R0\${UNEXE}" "$PLUGINSDIR\old.exe"
    ExecWait '"$PLUGINSDIR\old.exe" /S /UPDATE _?=$R0'
  ${EndIf}

  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*"
  WriteUninstaller "$INSTDIR\${UNEXE}"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "Some files could not be written to $INSTDIR. Close AudioForge and Claude, then run this again." /SD IDOK
    Abort
  ${EndIf}

  CreateShortcut "$SMPROGRAMS\AudioForge.lnk" "$INSTDIR\${EXE}"
  ${If} $WantLink = 1
    CreateShortcut "$DESKTOP\AudioForge.lnk" "$INSTDIR\${EXE}"
  ${EndIf}

  WriteRegStr HKCU "Software\AudioForge" "Folder" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayName" "AudioForge"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "AudioForge"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\${UNEXE}"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\${UNEXE}" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $0
SectionEnd

Section "Uninstall"
  ${GetParameters} $R1
  ClearErrors
  ${GetOptions} $R1 "/UPDATE" $R2
  ${If} ${Errors}
    StrCpy $R3 0 ; it goes for good
  ${Else}
    StrCpy $R3 1 ; it makes room for a newer version, which keeps the shortcuts and MOSS
  ${EndIf}
  Call un.CloseApp
  ${If} $R3 = 0 ; after the app has closed, so nothing holds the files of MOSS
    System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
    nsExec::Exec '"$INSTDIR\${EXE}" "$INSTDIR\resources\app\app\forget.js"'
    Pop $0
  ${EndIf}

  !include "${FILES}"
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    MessageBox MB_OK|MB_ICONEXCLAMATION "AudioForge is still in use, so it could not be removed. Close it and Claude, then try again." /SD IDOK
    Abort
  ${EndIf}
  Delete "$INSTDIR\${UNEXE}"
  RMDir "$INSTDIR"

  ${If} $R3 = 0
    Delete "$SMPROGRAMS\AudioForge.lnk"
    Delete "$DESKTOP\AudioForge.lnk"
    DeleteRegKey HKCU "${KEY}"
    DeleteRegKey HKCU "Software\AudioForge"
  ${EndIf}
SectionEnd
