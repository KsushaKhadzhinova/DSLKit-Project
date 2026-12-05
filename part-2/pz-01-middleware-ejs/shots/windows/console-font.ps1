# Dot-sourced in a console window before a capture: a large Consolas font (readable in print) and the window size.
param([int]$Cols = 90, [int]$Rows = 30, [int]$Size = 20)
Add-Type @"
using System;using System.Runtime.InteropServices;
public class ConFont{
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]public struct Info{public int cb;public int index;public short x;public short y;public int family;public int weight;
[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)]public string face;}
[DllImport("kernel32.dll")]public static extern IntPtr GetStdHandle(int n);
[DllImport("kernel32.dll",CharSet=CharSet.Unicode)]public static extern bool SetCurrentConsoleFontEx(IntPtr h,bool max,ref Info i);}
"@
$info = New-Object ConFont+Info
$info.cb = [Runtime.InteropServices.Marshal]::SizeOf($info); $info.y = $Size; $info.family = 54; $info.weight = 400; $info.face = 'Consolas'
[ConFont]::SetCurrentConsoleFontEx([ConFont]::GetStdHandle(-11), $false, [ref]$info) | Out-Null
cmd /c "mode con cols=$Cols lines=$Rows" | Out-Null
$raw = $Host.UI.RawUI
$raw.BufferSize = New-Object System.Management.Automation.Host.Size $Cols, 3000
