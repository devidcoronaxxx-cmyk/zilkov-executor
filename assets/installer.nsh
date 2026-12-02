; NSIS custom script for Zilkov Executor
!macro customInstall
    ; Set installation directory to Program Files\Zilkov Executor
    StrCpy $INSTDIR "$PROGRAMFILES64\Zilkov Executor"
!macroend

!macro preInit
    ; Request admin privileges - must be at global scope, not in function
    ; This is handled by requestedExecutionLevel in package.json
!macroend

!macro customUninstall
    ; Clean up any leftover files
    Delete "$APPDATA\Zilkov Executor\*"
    RMDir "$APPDATA\Zilkov Executor"
!macroend