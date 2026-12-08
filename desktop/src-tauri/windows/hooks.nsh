; Desktop shortcut. The Start menu entry is created by Tauri's NSIS template.
!macro NSIS_HOOK_POSTINSTALL
  CreateShortcut "$DESKTOP\Field Helper.lnk" "$INSTDIR\field-helper.exe"
!macroend
