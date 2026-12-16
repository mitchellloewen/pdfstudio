; Per-user application registration so Prairie PDF shows up in Windows
; Settings > Default apps and in the "Open with" picker (Windows 10/11).
; electron-builder's fileAssociations writes the .pdf ProgID wiring, but not
; RegisteredApplications/Capabilities — without those the app is invisible in
; the default-apps UI.
;
; The app was called PDF Studio up to 2.4.1. The .exe name ("PDF Studio.exe")
; and the ProgID (PDFStudio.pdf) deliberately keep the old name: Windows'
; per-user default (UserChoice) points at the ProgID, so keeping it means an
; update never resets anyone's default PDF app. Only the names people see say
; Prairie PDF.

; Point a shortcut's icon at resources\prairie-pdf.ico. Windows caches icons by
; path + index, and for "PDF Studio.exe,0" the cache still holds the Electron
; atom that PDF Studio <= 2.4.1 had, so pins kept the atom after 2.5.0 until
; the icon cache was cleared and Explorer restarted. A path Windows has never
; seen has nothing cached. Runs after electron-builder made/kept the shortcuts.
!macro PrairieRepointLnk LNK
  ${If} ${FileExists} "${LNK}"
    CreateShortCut "${LNK}" "$INSTDIR\PDF Studio.exe" "" "$INSTDIR\resources\prairie-pdf.ico" 0 "" "" "Prairie PDF"
    WinShell::SetLnkAUMI "${LNK}" "${APP_ID}"
    ClearErrors
  ${EndIf}
!macroend

!macro customInstall
  WriteRegStr HKCU "Software\Classes\PDFStudio.pdf" "" "PDF Document"
  WriteRegStr HKCU "Software\Classes\PDFStudio.pdf" "FriendlyTypeName" "PDF Document"
  WriteRegStr HKCU "Software\Classes\PDFStudio.pdf\DefaultIcon" "" "$INSTDIR\PDF Studio.exe,0"
  WriteRegStr HKCU "Software\Classes\PDFStudio.pdf\shell\open\command" "" '"$INSTDIR\PDF Studio.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Applications\PDF Studio.exe" "FriendlyAppName" "Prairie PDF"
  WriteRegStr HKCU "Software\Classes\Applications\PDF Studio.exe\DefaultIcon" "" "$INSTDIR\PDF Studio.exe,0"
  WriteRegStr HKCU "Software\Classes\Applications\PDF Studio.exe\shell\open\command" "" '"$INSTDIR\PDF Studio.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\PDF Studio.exe\SupportedTypes" ".pdf" ""

  ; pre-rename registration (the old uninstaller normally removes it first)
  DeleteRegKey HKCU "Software\PDF Studio"
  DeleteRegValue HKCU "Software\RegisteredApplications" "PDF Studio"

  WriteRegStr HKCU "Software\Prairie PDF\Capabilities" "ApplicationName" "Prairie PDF"
  WriteRegStr HKCU "Software\Prairie PDF\Capabilities" "ApplicationDescription" "Local PDF reader, editor, form-filler, signer and takeoff tool."
  WriteRegStr HKCU "Software\Prairie PDF\Capabilities\FileAssociations" ".pdf" "PDFStudio.pdf"
  WriteRegStr HKCU "Software\RegisteredApplications" "Prairie PDF" "Software\Prairie PDF\Capabilities"

  !insertmacro PrairieRepointLnk "$SMPROGRAMS\Prairie PDF.lnk"
  !insertmacro PrairieRepointLnk "$DESKTOP\Prairie PDF.lnk"
  !insertmacro PrairieRepointLnk "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Prairie PDF.lnk"
  !insertmacro PrairieRepointLnk "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\PDF Studio.lnk"

  ; SHCNE_ASSOCCHANGED — refresh the shell's association cache
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\PDFStudio.pdf"
  DeleteRegKey HKCU "Software\Classes\Applications\PDF Studio.exe"
  DeleteRegKey HKCU "Software\Prairie PDF"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Prairie PDF"
  DeleteRegKey HKCU "Software\PDF Studio"
  DeleteRegValue HKCU "Software\RegisteredApplications" "PDF Studio"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
