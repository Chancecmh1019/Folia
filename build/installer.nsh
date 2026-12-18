LangString foliaInstallerInsideInstDir 1033 "The installer is inside the installation folder:$\r$\n$INSTDIR$\r$\n$\r$\nMove the installer to another location, such as Desktop or Downloads, then run it again."
LangString foliaInstallerInsideInstDir 1041 "インストーラーがインストール先フォルダー内にあります：$\r$\n$INSTDIR$\r$\n$\r$\nデスクトップやダウンロードフォルダーなど、別の場所に移動してから、もう一度実行してください。"
LangString foliaInstallerInsideInstDir 1042 "설치 프로그램이 설치 폴더 안에 있습니다:$\r$\n$INSTDIR$\r$\n$\r$\n설치 프로그램을 바탕 화면이나 다운로드 폴더 등 다른 위치로 옮긴 후 다시 실행해 주세요."
LangString foliaInstallerInsideInstDir 1028 "安裝程式位於安裝資料夾內：$\r$\n$INSTDIR$\r$\n$\r$\n請先將安裝程式移到其他位置（例如桌面或下載資料夾），再重新執行。"

!ifndef BUILD_UNINSTALLER
  ; electron-builder's running-app check treats every process whose path
  ; starts with $INSTDIR as the app, so an installer placed inside the
  ; installation folder finds itself and hangs while trying to close it.
  ; Defining customCheckAppRunning skips the template's own include of
  ; getProcessInfo.nsh and its pid variable, so bring them in here.
  !include "getProcessInfo.nsh"
  Var pid

  !macro customCheckAppRunning
    StrLen $R0 "$INSTDIR\"
    StrCpy $R1 "$EXEDIR\" $R0
    ${if} $R1 == "$INSTDIR\"
      MessageBox MB_OK|MB_ICONSTOP "$(foliaInstallerInsideInstDir)" /SD IDOK
      Quit
    ${endif}

    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  !macroend
!endif

!macro customInstall
  ; Chromium's sandboxed child processes run with a restricted token. When the
  ; folder's DACL holds any AppContainer package SID (S-1-15-2-*, usually
  ; inherited from a parent folder where other software left it), Windows
  ; checks that token as if it were an AppContainer: only ALL APPLICATION
  ; PACKAGES (S-1-15-2-1) or ALL RESTRICTED APPLICATION PACKAGES can grant
  ; access. Without such an entry the children cannot read icudtl.dat in their
  ; own folder and the GPU process crash-loops with exit code -2147483645
  ; (electron/electron#51761). Program Files has both entries already; per-user
  ; and custom folders do not, so grant read and execute to both here.
  ;
  ; The app writes crash reports and native dumps to "logs" in this folder when
  ; it is writable (electron/debug/crashLog.cjs), and no sandboxed process reads
  ; them. Create it, stop it inheriting and take the two entries off it, so the
  ; grant does not make them readable to every AppContainer app. The removal
  ; is a separate call because icacls applies /remove before /inheritance:d
  ; when given both, and it is needed because a reinstall or update keeps the
  ; folder and its earlier grant, which a new "logs" then starts out with.
  ;
  ; "$INSTDIR\." keeps the closing quote from being escaped when a silent
  ; install passes /D= with a trailing backslash. The results are thrown away:
  ; a failure must not fail the installation. Nothing to undo on uninstall, the
  ; folder is removed.
  Push $0
  CreateDirectory "$INSTDIR\logs"
  nsExec::Exec /TIMEOUT=60000 '"$SYSDIR\icacls.exe" "$INSTDIR\logs" /inheritance:d'
  Pop $0
  nsExec::Exec /TIMEOUT=60000 '"$SYSDIR\icacls.exe" "$INSTDIR\logs" /remove:g *S-1-15-2-1 *S-1-15-2-2'
  Pop $0
  nsExec::Exec /TIMEOUT=60000 '"$SYSDIR\icacls.exe" "$INSTDIR\." /grant *S-1-15-2-1:(OI)(CI)(RX) *S-1-15-2-2:(OI)(CI)(RX)'
  Pop $0
  Pop $0
!macroend

; Neither distribution should delete a profile via inherited uninstall aliases.
; Application data is deliberately retained when removing this installation.
