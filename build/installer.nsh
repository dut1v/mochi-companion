; Mochi uninstaller: asks before deleting the user's data (default: keep), then reminds that Ollama stays.
; Nothing is asked when the uninstall is part of an update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete Mochi's memory, settings and downloaded parts?$\r$\n$\r$\nУдалить память, настройки и скачанные части Mochi?" /SD IDNO IDNO mochi_keep_data
      RMDir /r "$APPDATA\neko-companion"
      RMDir /r "$LOCALAPPDATA\Mochi"
    mochi_keep_data:
    MessageBox MB_OK|MB_ICONINFORMATION "Ollama is a separate program: remove it in Windows Settings → Apps if you no longer need it.$\r$\n$\r$\nOllama — отдельная программа: удалите её в Параметрах Windows → Приложения, если она больше не нужна." /SD IDOK
  ${endIf}
!macroend
