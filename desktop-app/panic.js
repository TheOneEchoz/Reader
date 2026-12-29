// The panic button: a key pressed twice quickly takes the app off the screen, silent and covered, and another window shows in its place.
const { spawn } = require('child_process'), path = require('path');
const KEYS = /^(Escape|F([1-4]|[6-9]|10|12)|Insert|Pause|ScrollLock)$/, TWICE = 500;
/* Is another window showing on the screen the app was on? Windows brings the next one forward by itself, but not one that is minimized: then the last used of
   those is opened, and if there is none (or it opened on another screen), the web page that was chosen in the settings, or a File Explorer window at "This PC",
   which lists no files (also when the page did not come up on this screen: the browser is open on another one). It reads no names. */
const OTHER = `$ErrorActionPreference='SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$A=[Windows.Automation.AutomationElement]; $W=[Windows.Automation.WindowPattern]::Pattern; $T=[Windows.Automation.TransformPattern]::Pattern
$S=New-Object Windows.Rect X0,Y0,WW,HH
function All { foreach($e in $A::RootElement.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)){ $p=$null; if($e.Current.ProcessId -ne OWN -and $e.TryGetCurrentPattern($W,[ref]$p) -and $p.Current.CanMinimize){ [pscustomobject]@{e=$e;p=$p;min=($p.Current.WindowVisualState -eq 'Minimized')} } } }
function Shows($e) { $r=$e.Current.BoundingRectangle; if($r.IsEmpty){ return $false }; $r.Intersect($S); (-not $r.IsEmpty) -and $r.Width -gt 200 -and $r.Height -gt 150 }
$l=@(All)
if(@($l | Where-Object { -not $_.min -and (Shows $_.e) }).Count){ 'open'; exit }
$m=@($l | Where-Object { $_.min })[0]
if($m){ $m.p.SetWindowVisualState('Normal'); Start-Sleep -Milliseconds 350; if(Shows $m.e){ $m.e.SetFocus(); 'restored'; exit } }
function Wait-New($old,$ms) { $c=[Diagnostics.Stopwatch]::StartNew(); while($c.ElapsedMilliseconds -lt $ms){ Start-Sleep -Milliseconds 100; $n=@(All | Where-Object { $old -notcontains $_.e.Current.NativeWindowHandle })[0]; if($n){ break } }
 if($n -and -not (Shows $n.e)){ $t=$null; $max=$n.p.Current.WindowVisualState -eq 'Maximized'; if($max){ $n.p.SetWindowVisualState('Normal') }; if($n.e.TryGetCurrentPattern($T,[ref]$t) -and $t.Current.CanMove){ $t.Move($S.X+$S.Width*0.15,$S.Y+$S.Height*0.12) }; if($max){ $n.p.SetWindowVisualState('Maximized') } }
 $n }
function Handles { @(All | ForEach-Object { $_.e.Current.NativeWindowHandle }) }
if($env:TKB_PAGE){ $old=Handles; Start-Process $env:TKB_PAGE; $n=Wait-New $old 4000; if($n){ 'page'; exit } }
$old=Handles; Start-Process explorer.exe 'shell:MyComputerFolder'; $n=Wait-New $old 3000
'explorer'`;
/* a web address and nothing else (it is handed to Windows to open) */
const webPage = v => { try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.href.length < 2000 ? u.href : ''; } catch (e) { return ''; } };
function otherWindow(r, page) {
  const n = v => String(Math.round(v)), code = OTHER.replace('X0,Y0,WW,HH', [r.x, r.y, r.width, r.height].map(n).join(',')).replace('OWN', String(process.pid));
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try { const p = spawn(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { windowsHide: true, detached: false, stdio: 'ignore', env: { ...process.env, TKB_PAGE: page || '' } }); p.on('error', () => { }); p.unref(); } catch (e) { }
}
/* cover: { page(w, ms), hold(on), again(w) } from main.js, which keeps the taskbar's picture of the window private */
module.exports = ({ app, ipcMain, screen, cover, show = otherWindow }) => {
  let set = { on: false, key: 'Escape', close: false, page: '' }, last = 0, now = null; // now: { w, close, heard, reopen } while it happens
  ipcMain.handle('panic:set', (e, v) => { set = { on: !!(v && v.on), key: v && KEYS.test(v.key) ? v.key : 'Escape', close: !!(v && v.close), page: webPage(v && v.page) }; last = 0; });
  ipcMain.on('panic:heard', () => { if (now) now.heard = true; });
  ipcMain.on('panic:done', () => end());
  function end() { // the page has saved everything (or is there again, locked)
    if (!now) return; const { w, close, reopen } = now;
    if (close) { if (reopen) app.relaunch(); return app.quit(); }
    now = null; cover.hold(false); if (w.isDestroyed()) return; w.webContents.setBackgroundThrottling(true); w.webContents.setAudioMuted(false);
  }
  async function go(w) {
    const me = now = { w, close: set.close, heard: false, reopen: false }, wc = w.webContents, d = screen.getDisplayMatching(w.getBounds()).bounds;
    cover.hold(true); wc.setAudioMuted(true);
    const since = await cover.page(w, 200); if (w.isDestroyed()) return;
    wc.setBackgroundThrottling(false); // (out of sight, a game would stand still and could not save itself)
    if (me.close) { w.setOpacity(0); w.setSkipTaskbar(true); w.hide(); } else w.minimize();
    show(process.platform === 'win32' ? screen.dipToScreenRect(null, d) : d, set.page);
    if (!me.close && !since) await cover.again(w).catch(() => { }); // too busy to draw the cover in time: the taskbar's picture is made again
    if (w.isDestroyed()) return; wc.send('panic', me.close);
    setTimeout(() => { if (now === me && !me.heard && !w.isDestroyed()) { if (me.close) end(); else wc.reload(); } }, 3000); // the page does not answer: it is locked all the same
  }
  return {
    watch(w) { w.webContents.on('dom-ready', () => { if (now && now.w === w) end(); }); },
    /* every key that is pressed, also in a game. True: it was the second press */
    key(w, i) {
      if (i.isAutoRepeat) return false;
      const t = Date.now(), hit = set.on && !now && !i.control && !i.alt && !i.shift && !i.meta && (i.key === set.key || i.code === set.key);
      if (hit && t - last < TWICE) { last = 0; go(w); return true; }
      last = hit ? t : 0; return false;
    },
    closing() { if (!now || !now.close) return false; now.reopen = true; return true; }, // opened again while it is still saving out of sight
  };
};
