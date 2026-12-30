// Windows Hello, for the page's “Fingerprint or face”. Windows keeps a key that only signs after a finger, a face or the PIN; the same words always get
// the same signature, so its hash is a secret that nobody gets without that check. Windows' own PowerShell talks to it (as with KeePassXC: KeyCredentialManager).
// The page only gets the hash, never the signature. The name and the words come in through the environment: nothing of them is ever part of a command.
const { execFile } = require('child_process'), crypto = require('crypto'), path = require('path');
const PS = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Security.Credentials.KeyCredentialManager,Windows.Security.Credentials,ContentType=WindowsRuntime]
[void][Windows.Security.Cryptography.CryptographicBuffer,Windows.Security.Cryptography,ContentType=WindowsRuntime]
$gen = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$op = @($gen | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$act = @($gen | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
$front = {}
function Wait-Op($o, $t) { $k = $op.MakeGenericMethod($t).Invoke($null, @($o)); while (-not $k.Wait(150)) { & $front }; $k.Result }
$M = [Windows.Security.Credentials.KeyCredentialManager]; $R = [Windows.Security.Credentials.KeyCredentialRetrievalResult]; $n = $env:TKB_NAME
if ($env:TKB_OP -eq 'can') { if (Wait-Op ($M::IsSupportedAsync()) ([bool])) { 'yes' } else { 'no' }; exit }
if ($env:TKB_OP -eq 'drop') { $k = $act.Invoke($null, @($M::DeleteAsync($n))); [void]$k.Wait(8000); 'ok'; exit }
Add-Type -Namespace Tkb -Name Win -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern System.IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr x);'
# (the question of a program without a window can open behind the others: brought to the front, once)
$script:done = $false
$front = { if (-not $script:done) { $w = [Tkb.Win]::FindWindow('Credential Dialog Xaml Host', [NullString]::Value); if ($w -ne [IntPtr]::Zero) { $script:done = $true; if ([Tkb.Win]::GetForegroundWindow() -ne $w) { [Tkb.Win]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Tkb.Win]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [void][Tkb.Win]::SetForegroundWindow($w) } } } }
if ($env:TKB_OP -eq 'make') { $c = Wait-Op ($M::RequestCreateAsync($n, [Windows.Security.Credentials.KeyCredentialCreationOption]::ReplaceExisting)) $R } else { $c = Wait-Op ($M::OpenAsync($n)) $R }
if ("$($c.Status)" -ne 'Success') { 'status ' + $c.Status; exit }
$script:done = $false
$s = Wait-Op ($c.Credential.RequestSignAsync([Windows.Security.Cryptography.CryptographicBuffer]::DecodeFromBase64String($env:TKB_WORDS))) ([Windows.Security.Credentials.KeyCredentialOperationResult])
if ("$($s.Status)" -ne 'Success') { 'status ' + $s.Status; exit }
'sig ' + [Windows.Security.Cryptography.CryptographicBuffer]::EncodeToBase64String($s.Result)
`;
const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const run = (op, name, words) => new Promise((ok, bad) => execFile(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')],
  { windowsHide: true, timeout: op === 'can' || op === 'drop' ? 20000 : 150000, env: { ...process.env, TKB_OP: op, TKB_NAME: name || '', TKB_WORDS: words || '' } }, (e, out) => e ? bad(e) : ok(String(out).trim())));
async function hello(op, name, words) {
  if (process.platform !== 'win32' || !['can', 'make', 'ask', 'drop'].includes(op)) return null;
  if (op !== 'can' && !/^tankobon-[A-Za-z0-9]{8,40}$/.test(name)) return null;
  if ((op === 'make' || op === 'ask') && !/^[A-Za-z0-9+/]{43}=$/.test(words)) return null;
  const out = await run(op, name, words).catch(() => ''); if (op === 'can') return out === 'yes'; if (op === 'drop') return out === 'ok';
  if (out.startsWith('sig ')) return { sig: crypto.createHash('sha256').update(Buffer.from(out.slice(4), 'base64')).digest('base64') };
  return { why: /UserCanceled|UserPrefersPassword/.test(out) ? 'cancelled' : /NotFound/.test(out) ? 'gone' : 'failed' };
}
module.exports = ({ ipcMain }) => ipcMain.handle('hello', (e, op, name, words) => hello(op, name, words));
module.exports.hello = hello;
