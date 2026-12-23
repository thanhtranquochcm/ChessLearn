Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

Name "Tempo Chess 2"
OutFile "dist\Tempo-Chess-${VERSION}-win-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Tempo Chess 2"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
VIProductVersion "${NUMERIC_VERSION}"
VIAddVersionKey "ProductName" "Tempo Chess 2"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "Tempo Chess 2 Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Tempo Chess contributors"
!define MUI_ICON "..\desktop\assets\tempo.ico"
!define MUI_UNICON "..\desktop\assets\tempo.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\tempo.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TempoChess2"
Var TestMode
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Tempo Chess 2 requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/TEMPO_TEST" $1
  ${IfNot} ${Errors}
    StrCpy $TestMode "1"
  ${EndIf}
FunctionEnd

Section "Tempo Chess 2"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  IfFileExists "$INSTDIR\tempo.exe" 0 copy
  IfFileExists "$INSTDIR\Uninstall-Tempo2.exe" +3 0
    MessageBox MB_ICONSTOP "This folder belongs to another application." /SD IDOK
    Abort
  ClearErrors
  FileOpen $0 "$INSTDIR\tempo.exe" a
  IfErrors locked
  FileClose $0
  Goto copy
  locked:
    MessageBox MB_ICONSTOP "Close Tempo Chess 2 and try again." /SD IDOK
    Abort
  copy:
  SetOverwrite on
  File /r "dist\app\*"
  WriteUninstaller "$INSTDIR\Uninstall-Tempo2.exe"
  ${If} $TestMode == "1"
    WriteINIStr "$INSTDIR\install-test.ini" "Test" "Mode" "1"
    CreateShortCut "$INSTDIR\Tempo Chess 2.lnk" "$INSTDIR\tempo.exe"
  ${Else}
    CreateShortCut "$SMPROGRAMS\Tempo Chess 2.lnk" "$INSTDIR\tempo.exe"
    WriteRegStr HKCU "${KEY}" "DisplayName" "Tempo Chess 2"
    WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\tempo.exe"
    WriteRegStr HKCU "${KEY}" "UninstallString" '$\"$INSTDIR\Uninstall-Tempo2.exe$\"'
    WriteRegStr HKCU "${KEY}" "QuietUninstallString" '$\"$INSTDIR\Uninstall-Tempo2.exe$\" /S'
    WriteRegDWORD HKCU "${KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${EndIf}
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ClearErrors
  Delete "$INSTDIR\tempo.exe"
  IfErrors 0 +3
    MessageBox MB_ICONSTOP "Close Tempo Chess 2 and try again." /SD IDOK
    Abort
  ReadINIStr $TestMode "$INSTDIR\install-test.ini" "Test" "Mode"
  ${If} $TestMode == "1"
    Delete "$INSTDIR\Tempo Chess 2.lnk"
    Delete "$INSTDIR\install-test.ini"
  ${Else}
    Delete "$SMPROGRAMS\Tempo Chess 2.lnk"
    DeleteRegKey HKCU "${KEY}"
  ${EndIf}
  ; Delete only files shipped by this package. Learner data is stored elsewhere.
  !include "dist\remove-files.nsh"
  Delete "$INSTDIR\Uninstall-Tempo2.exe"
  RMDir "$INSTDIR"
SectionEnd
