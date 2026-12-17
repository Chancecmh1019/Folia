; Keep the private installation directory distinct and stable across upgrades.
; PRODUCT_FILENAME still controls the public executable name (Folia.exe).
!undef APP_FILENAME
!define APP_FILENAME "Folia Player"

LangString foliaInstallerInsideInstDir 1033 "The installer is inside the installation folder. Move the installer to another folder, then run it again."
LangString foliaInstallerInsideInstDir 1028 "安裝程式位於安裝資料夾內：$\r$\n$INSTDIR$\r$\n$\r$\n請先將安裝程式移到其他位置（例如桌面或下載資料夾），再重新執行。"

LangString foliaInstallerCloseLocal 1033 "Close Folia in this installation folder and try again. The installer cannot verify that those files are no longer in use."
LangString foliaInstallerCloseLocal 1028 "請關閉此安裝資料夾中的 Folia，然後重試。安裝程式無法確認這些檔案已停止使用。"

; With Folia.exe in both editions, the library's image-name fallback is unsafe.
; Never terminate a process here. If necessary, stop before modifying this installation.
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    StrLen $R0 "$INSTDIR\"
    StrCpy $R1 "$EXEDIR\" $R0
    ${if} $R1 == "$INSTDIR\"
      MessageBox MB_OK|MB_ICONSTOP "$(foliaInstallerInsideInstDir)" /SD IDOK
      SetErrorLevel 2
      Quit
    ${endif}
  !endif

  ${if} ${FileExists} "$INSTDIR\Folia.exe"
  ${orIf} ${FileExists} "$INSTDIR\Folia Player.exe"
    System::Call 'kernel32::SetEnvironmentVariableW(w "FOLIA_INSTALL_CHECK_DIR", w "$INSTDIR") i.r0'
    ${if} $0 == 1
      ; Pass the directory as data, not as executable PowerShell source. CIM can
      ; read a 64-bit process path from NSIS; Get-Process.Path can be empty.
      nsExec::Exec /TIMEOUT=15000 `"$PowerShellPath" -NoProfile -NonInteractive -Command "$$root=[IO.Path]::GetFullPath($$env:FOLIA_INSTALL_CHECK_DIR); $$targets=@((Join-Path $$root 'Folia.exe'),(Join-Path $$root 'Folia Player.exe')); try { $$processes=Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { $$_.Name -in @('Folia.exe','Folia Player.exe') }; foreach ($$p in $$processes) { if (!$$p.ExecutablePath) { exit 3 }; if ($$targets -contains $$p.ExecutablePath) { exit 2 } }; exit 0 } catch { exit 3 }"`
      Pop $R0
      System::Call 'kernel32::SetEnvironmentVariableW(w "FOLIA_INSTALL_CHECK_DIR", p 0)'
    ${else}
      StrCpy $R0 2
    ${endif}
    ${if} $R0 != 0
      MessageBox MB_OK|MB_ICONSTOP "$(foliaInstallerCloseLocal)" /SD IDOK
      SetErrorLevel 2
      Quit
    ${endif}
  ${endif}
!macroend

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
