; Tauri installs to %LOCALAPPDATA%\OlivePace by default. That folder holds the
; publisher's signing key and backups, so the app goes to Programs instead.
!macro USE_PROGRAMS_FOLDER NAME
  ${If} $INSTDIR == "$LOCALAPPDATA\${NAME}"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${NAME}"
  ${EndIf}
!macroend

; The welcome page takes this define, so the folder page already shows the right place.
!define MUI_PAGE_CUSTOMFUNCTION_SHOW UseProgramsFolder
Function UseProgramsFolder
  !insertmacro USE_PROGRAMS_FOLDER "OlivePace"
FunctionEnd

; Silent and passive installs show no welcome page. A folder typed by hand lands here too.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro USE_PROGRAMS_FOLDER "${PRODUCTNAME}"
  SetOutPath $INSTDIR

  ; A verified update starts while the app is still closing. The app passes its process.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/OLIVEPACEPID=" $1
  ${IfNot} ${Errors}
    ; The Electron version does not pass /UPDATE, which leaves the shortcuts alone.
    StrCpy $UpdateMode 1
    System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r1) p.r2'
    ${If} $2 P<> 0
      System::Call 'kernel32::WaitForSingleObject(p r2, i 30000) i.r3'
      System::Call 'kernel32::CloseHandle(p r2)'
      ${If} $3 <> 0
        SetErrorLevel 2
        Abort
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Versions up to 0.2.3 were built with Electron. Installing over one leaves its files behind.
; Only names that it installed are removed. Accounts and settings are stored elsewhere.
!macro NSIS_HOOK_POSTINSTALL
  ${If} ${FileExists} "$INSTDIR\resources\app.asar"
    Delete "$INSTDIR\resources\app.asar"
    RMDir "$INSTDIR\resources"
    Delete "$INSTDIR\locales\*.pak"
    RMDir "$INSTDIR\locales"
    Delete "$INSTDIR\LICENSE.electron.txt"
    Delete "$INSTDIR\LICENSES.chromium.html"
    Delete "$INSTDIR\chrome_100_percent.pak"
    Delete "$INSTDIR\chrome_200_percent.pak"
    Delete "$INSTDIR\resources.pak"
    Delete "$INSTDIR\d3dcompiler_47.dll"
    Delete "$INSTDIR\dxcompiler.dll"
    Delete "$INSTDIR\dxil.dll"
    Delete "$INSTDIR\electron_wer.dll"
    Delete "$INSTDIR\ffmpeg.dll"
    Delete "$INSTDIR\libEGL.dll"
    Delete "$INSTDIR\libGLESv2.dll"
    Delete "$INSTDIR\vk_swiftshader.dll"
    Delete "$INSTDIR\vk_swiftshader_icd.json"
    Delete "$INSTDIR\vulkan-1.dll"
    Delete "$INSTDIR\icudtl.dat"
    Delete "$INSTDIR\snapshot_blob.bin"
    Delete "$INSTDIR\v8_context_snapshot.bin"
    Delete "$INSTDIR\Uninstall OlivePace.exe"
  ${EndIf}
!macroend
