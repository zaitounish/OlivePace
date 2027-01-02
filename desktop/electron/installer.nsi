; Build a per-user package in one compiler pass. WriteUninstaller embeds the
; uninstaller directly, so building never has to launch the generated program.
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define APP_ROOT "${PROJECT_DIR}\..\..\artifacts\desktop\win-unpacked"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OlivePace"

Name "OlivePace"
InstallDir "$LOCALAPPDATA\Programs\OlivePace"
RequestExecutionLevel user
ShowInstDetails show
ShowUninstDetails show
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro addLangs

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "OlivePace requires 64-bit Windows."
    Abort
  ${EndIf}
  ; Verified, per-user updates run on quit. Wait for the existing process
  ; to release its files. A manual installation needs no parent process.
  IfSilent 0 init_done
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/OLIVEPACEPID=" $1
  IfErrors init_done
  System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r1) p.r2 ?e'
  Pop $3
  ${If} $2 == 0
    ; ERROR_INVALID_PARAMETER is reported if the process already exited.
    StrCmp $3 87 init_done init_failed
  ${EndIf}
  System::Call 'kernel32::WaitForSingleObject(p r2, i 30000) i.r3'
  System::Call 'kernel32::CloseHandle(p r2)'
  StrCmp $3 0 init_done
  init_failed:
    SetErrorLevel 2
    Abort
  init_done:
FunctionEnd

Section "OlivePace"
  SetShellVarContext current
  IfSilent install_files 0
  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /F /T /IM OlivePace.exe'
  Pop $0
  Pop $1
  StrCmp $0 "0" 0 install_files
  Sleep 500
install_files:
  SetOutPath "$INSTDIR"
  File /r "${APP_ROOT}\*"
  WriteUninstaller "$INSTDIR\Uninstall OlivePace.exe"
  CreateShortcut "$SMPROGRAMS\OlivePace.lnk" "$INSTDIR\OlivePace.exe"
  WinShell::SetLnkAUMI "$SMPROGRAMS\OlivePace.lnk" "${APP_ID}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "OlivePace"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\OlivePace.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "OlivePace contributors"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall OlivePace.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /F /T /IM OlivePace.exe'
  Pop $0
  Pop $1
  StrCmp $0 "0" 0 uninstall_files
  Sleep 500
uninstall_files:
  WinShell::UninstAppUserModelId "${APP_ID}"
  Delete "$SMPROGRAMS\OlivePace.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.olivepace.desktop"
  ; Remove packaged files only. Never recursively delete the install directory
  ; or touch a user's local account, pending work or browser data.
  !include "${PROJECT_DIR}\..\..\artifacts\desktop\uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall OlivePace.exe"
  RMDir "$INSTDIR"
SectionEnd
