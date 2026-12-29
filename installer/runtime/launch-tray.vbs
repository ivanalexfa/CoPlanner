' Lanzador silencioso de la bandeja del sistema de CoPlanner (sin ventana CMD).
Option Explicit

Dim shell, fso, runtimeDir, trayScript, args, i, arg, cmd
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

runtimeDir = fso.GetParentFolderName(WScript.ScriptFullName)
trayScript = fso.BuildPath(runtimeDir, "tray.ps1")

args = ""
For i = 0 To WScript.Arguments.Count - 1
  arg = WScript.Arguments(i)
  If InStr(arg, " ") > 0 Then
    args = args & " """ & arg & """"
  Else
    args = args & " " & arg
  End If
Next

cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & trayScript & """" & args
shell.Run cmd, 0, False
