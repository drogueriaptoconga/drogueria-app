Option Explicit

Dim fso, shell, scriptDir, batPath, command, exitCode
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
batPath = fso.BuildPath(scriptDir, "sync-supabase-puerto-millo.bat")

If Not fso.FileExists(batPath) Then
    WScript.Quit 1
End If

command = "cmd.exe /c """ & batPath & """"
exitCode = shell.Run(command, 0, True)
WScript.Quit exitCode
