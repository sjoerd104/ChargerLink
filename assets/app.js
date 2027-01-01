'use strict';
var VER = '1.9';
var $ = function (id) { return document.getElementById(id); }, C = Proto.cmd;
var store = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } };
function clock() { return performance.now(); } // not affected by changes to the phone's clock
var S = { conn: 'off', addr: '', name: '', hello: null, logged: false, tele: {}, set: {}, devs: {}, wanted: false, tries: 0, last: 0, pend: null, quiet: 0, wait: 0, asked: false, ps: null, busy: '', sync: false, parts: {} }, tab = 0, eq = Proto.eq;
var unlocked = false, cap = Math.floor(parseFloat(store.get('cap', '88.2')) * 100 + 1e-6) / 100; if (!(cap >= 20 && cap <= 100)) cap = 88.2;
var log = [], head = [], teleLog = 0, teleKey = '';
var CAN = /^CAN_/i;

function note(dir, h) {
  // Passwords and WiFi details stay out of the log.
  if (dir === 'rx' && h.substr(0, 2) === 'FE') h = h.substr(0, 20) + '...(hidden)';
  if (dir === 'rx' && /^2[0-4]/.test(h)) h = h.substr(0, 2) + '...(hidden)';
  // Live data arrives constantly: log it every 30 s, or at once when the state or fault bytes change. Fast updates are skipped.
  if (dir === 'rx' && /^(FA|0[1-4])/.test(h)) return;
  if (dir === 'rx' && /^F[BD]/.test(h)) { var key = h.substr(2, 2) + h.substr(6, 2) + h.substr(46, 16); if (key === teleKey && Date.now() - teleLog < 30000) return; teleKey = key; teleLog = Date.now(); }
  var line = new Date().toTimeString().substr(0, 8) + ' ' + dir + ' ' + h;
  if (head.length < 40) head.push(line); else { log.push(line); if (log.length > 150) log.shift(); }
}
function send(list, secret) { list.forEach(function (h) { note('tx', secret ? h.substr(0, 2) + '...(password)' : h); Native.send(h); }); }
function buzz(k) { if (Native.haptic) Native.haptic(k); }
var tt; function toast(t, bad) { $('toast').textContent = t; $('toast').classList.add('on'); buzz(bad ? 'no' : 'ok'); clearTimeout(tt); tt = setTimeout(function () { $('toast').classList.remove('on'); }, 3600); }
function txt(e, t) { if (e.textContent !== t) e.textContent = t; }
function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
function icon(id) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + id); s.appendChild(u); return s; }
// Only the digits that change slide in. The text itself is always the exact reading, never a value in between.
function roll(e, t) {
  if (e._t === t) return;
  var old = e._t || '', now = Date.now(), quick = now - (e._at || 0) < 220, up = parseFloat(t) >= parseFloat(old); e._t = t; e._at = now;
  if (old.length !== t.length || e.children.length !== t.length) { e.textContent = ''; for (var i = 0; i < t.length; i++) e.appendChild(el('span', '', t[i])); return; }
  for (var j = 0; j < t.length; j++) if (t[j] !== old[j]) { e.children[j].textContent = t[j]; if (!quick && e.children[j].animate) e.children[j].animate([{ transform: 'translateY(' + (up ? 40 : -40) + '%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.05,.7,.1,1)' }); }
}
function num(s) { s = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : NaN; }
// The charger works in hundredths. More decimals are refused instead of rounded, so what you see is what is sent.
function num2(s) { return /[.,]\d{3,}\s*$/.test(String(s)) ? NaN : num(s); }
var DEC = 'Enter a number with at most 2 decimals.';
function n(x, d) { return x == null || !isFinite(x) ? '–' : x.toFixed(d == null ? 2 : d); }
function hms(s) { s = Math.max(0, Math.floor(s || 0)); return [s / 3600, s % 3600 / 60, s % 60].map(function (x) { return String(Math.floor(x)).padStart(2, '0'); }).join(':'); }

// One dialog for every question. fields: [{label,value,type}], ok(values) returns an error text or nothing.
function ask(o) {
  clearTimeout(bye); $('dlg').classList.remove('bye'); $('df').classList.remove('shake');
  $('dt').textContent = o.title; $('dp').textContent = o.text || ''; $('de').textContent = ''; $('df').textContent = '';
  $('dok').textContent = o.yes || 'OK';
  var ins = (o.fields || []).map(function (f) { var l = document.createElement('label'), i = document.createElement('input'); l.textContent = f.label; i.value = f.value == null ? '' : f.value; if (f.type === 'password') i.type = 'password'; else if (f.type === 'text') { i.maxLength = 20; } else i.inputMode = 'decimal'; l.appendChild(i); $('df').appendChild(l);
    if (f.steps) { var row = document.createElement('div'); row.className = 'steps'; f.steps.forEach(function (d) { var b = document.createElement('button'); b.type = 'button'; b.textContent = (d > 0 ? '+' : '−') + Math.abs(d); b.onclick = function () { var x = num(i.value); if (isFinite(x)) { i.value = String(Math.max(0, Math.round((x + d) * 100) / 100)); $('de').textContent = ''; buzz('tick'); } }; row.appendChild(b); }); $('df').appendChild(row); }
    return i; });
  $('dok').onclick = function (e) { e.preventDefault(); if (!dlgOpen()) return; /* second tap while closing */ var er = o.ok(ins.map(function (i) { return i.value; })); if (er) { $('de').textContent = er; buzz('no'); var f = $('df'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); } else closeDlg(); };
  if (!$('dlg').open) $('dlg').showModal();
}
var bye; function dlgOpen() { return $('dlg').open && !$('dlg').classList.contains('bye'); }
function closeDlg() { if (!dlgOpen()) return; $('dlg').classList.add('bye'); bye = setTimeout(function () { $('dlg').classList.remove('bye'); $('dlg').close(); }, 130); }
$('dc').onclick = closeDlg; $('dlg').addEventListener('cancel', function (e) { e.preventDefault(); closeDlg(); });
window.onBack = function () { if (dlgOpen()) { closeDlg(); return true; } if (tab && S.conn !== 'off') { go(0); return true; } return false; };

function connect(addr, name) {
  S.addr = addr; S.name = name; S.wanted = true; S.conn = 'connecting'; S.hello = null; S.logged = false; S.tele = {}; S.set = {}; S.ps = null; S.busy = ''; S.quiet = 0; S.wait = 0; S.asked = false; S.pw = null; S.sync = false; S.parts = {}; S.ext = []; S.last = clock(); unlocked = false; dropPend();
  draw(); Native.connect(addr);
}
window.onNative = function (type, a, b) {
  if (type === 'rx') return rx(a);
  if (type === 'found') { var p = a.split('|'); if (S.devs[p[0]]) { S.devs[p[0]].rssi = +p[1]; S.devs[p[0]].m.textContent = sub(p[0], +p[1]); } else addDev(p[0], b, +p[1]); return; }
  if (type === 'scan') { $('scan').textContent = a === 'on' ? 'Searching…' : 'Search again'; $('scan').disabled = a === 'on'; $('radar').className = a === 'on' ? 'radar on' : 'radar'; if (a === 'off' && !$('list').children.length) $('findmsg').textContent = 'No charger found. Check that the charger is on, WeChat is closed, and you are close to it.'; return; }
  if (type === 'perm') { if (a === 'ok') { if (S.addr && S.wanted) connect(S.addr, S.name); else Native.scan(); } else { S.wanted = false; toast('Allow "Nearby devices" in Android settings to use Bluetooth.', 1); } return; }
  if (type === 'sendfail') { // a message did not reach the charger. A pending output off is repeated by the Bluetooth part.
    note('--', a); if (S.pend && S.pend.stop) return; if (S.pend) { dropPend(); unsure(); } draw(); return toast(a + ' Nothing is confirmed, check the charger\'s screen.', 1);
  }
  if (type === 'error') { note('--', a); return toast(a, 1); }
  if (type === 'mtu') return note('--', 'mtu ' + a + ' ' + b);
  if (type === 'theme') { Theme.system(a); drawTheme(); return; }
  if (type === 'note') return note('--', a);
  if (type === 'state') {
    note('--', a + ' ' + b); closeDlg();
    if (a === 'connected') { S.conn = 'on'; S.last = clock(); Native.keepOn(true); send(C.hello()); }
    else {
      var open = S.pend; S.conn = 'off'; S.logged = false; dropPend(); Native.keepOn(false);
      if (S.wanted && S.tries < 3 && b && !/not a CAN/.test(b)) { S.tries++; S.conn = 'connecting'; setTimeout(function () { if (S.wanted && S.conn === 'connecting') connect(S.addr, S.name); }, 2000); } else { S.wanted = false; if (b) toast(b, 1); }
      if (open) toast(open.stop ? 'Connection lost. Output off was not confirmed, check the charger.' : 'Connection lost before the charger confirmed the change. Check its screen.', 1);
    }
    draw();
  }
};

function login(pw) { S.pw = pw; S.asked = false; send(C.login(S.hello.kind, pw), true); }
function askPw() { S.asked = true; if (!dlgOpen()) ask({ title: 'Bluetooth password', text: 'The charger did not accept the saved password. The factory default is 0000.', fields: [{ label: 'Password', type: 'password' }], yes: 'Log in', ok: function (v) { if (!v[0]) return 'Enter the password.'; login(v[0]); } }); }
function loggedIn() { if (!S.logged) { S.logged = true; S.asked = false; S.last = clock(); store.set('addr', S.addr); store.set('name', S.name); if (S.hello && S.pw) store.set('pw' + S.hello.id, S.pw); if (S.set.maxV == null) send(C.refresh()); } }

// Controls are turned on per charger. Chargers from before version 1.9 keep the setting of the last one used.
function loadUnlock(id) {
  var v = store.get('ok' + id, null); if (v === null) { v = store.get('unlocked', '0') === '1' && store.get('addr', '') === S.addr ? '1' : '0'; store.set('ok' + id, v); }
  unlocked = v === '1';
}
function rx(h) {
  if (S.conn !== 'on') return; // left over from the previous connection
  note('rx', h);
  var m; try { m = Proto.parse(h); } catch (e) { note('--', 'parse error ' + e.message); return; }
  if (!m) return; S.quiet = 0;
  if (m.type === 'hello') { var first = !S.hello; S.hello = m; if (first) { loadUnlock(m.id); syncPresets(); if (!S.logged) login(store.get('pw' + m.id, '0000')); } }
  else if (m.type === 'login') { if (m.ok) loggedIn(); else if (S.pw && !S.logged) askPw(); }
  else if (m.type === 'tele') { Object.assign(S.tele, m.data); if (m.data.outV != null) { S.last = clock(); battery(S.tele); if (S.logged && S.sync) S.tries = 0; } }
  else if (m.type === 'settings') {
    var d = m.data, got = S.pend ? S.pend.got : {}; if (!S.set.presets) S.set.presets = [];
    if (m.full) { S.sync = true; Object.assign(got, d); Object.assign(S.set, d); if (S.hello) { if (d.loggedIn) loggedIn(); else if (!S.logged && S.pw && !S.asked) { askPw(); } } }
    else {
      S.parts[h.substr(0, 2)] = 1; if (S.parts['10'] && S.parts['11'] && Proto.limitsOk(S.set)) S.sync = true;
      if (!got.presets) got.presets = []; ['p1', 'p2', 'p3', 'p4'].forEach(function (k, i) { if (d[k]) S.set.presets[i] = got.presets[i] = d[k]; delete d[k]; }); Object.assign(got, d); Object.assign(S.set, d);
    }
    syncPresets();
    // Only values that arrived after the change was sent can confirm it, never values remembered from before.
    if (S.pend && S.pend.test(got)) { toast(S.pend.done); dropPend(); }
  }
  draw();
}

function dropPend() { if (S.pend) clearTimeout(S.pend.t); S.pend = null; S.busy = ''; }
// The charger's settings are unknown until they have been read again.
function unsure() { S.sync = false; S.parts = {}; if (S.conn === 'on' && S.logged) send(C.refresh()); }
function stale() { return S.conn === 'on' && clock() - S.last > 8000; }
// One gate for every change. Returns why a change is not possible now, or ''. Output off does not pass here: that is always allowed.
function gate() {
  if (S.conn !== 'on' || !S.logged || !S.hello) return 'Not connected.';
  if (stale()) return 'No new data from the charger.';
  if (!unlocked) return 'Turn on controls first.';
  if (S.pend) return 'One moment, the last change is not confirmed yet.';
  if (!S.sync || !S.ps || !live() || !Proto.limitsOk(S.set)) return 'Reading the charger\'s settings. Try again in a moment.';
  return '';
}
function guard() { var e = gate(); if (e) toast(e, 1); return !e; }
// Send a change, then only report success once the charger reports the new value back. One change at a time.
function change(list, test, done) {
  var e = gate(); if (e) { S.busy = ''; return e; }
  var p = S.pend = { done: done, test: test, got: {} }; send(list); draw();
  p.t = setTimeout(function () {
    if (S.pend !== p) return; send(C.refresh()); // ask once more for the current settings before giving up
    p.t = setTimeout(function () { if (S.pend === p) { dropPend(); unsure(); draw(); toast('Not confirmed by the charger. Check its screen.', 1); } }, 3000);
  }, 2500);
  return '';
}
// Output off: goes before anything that still waits, also while another change is open or the data is old.
function stopOutput() {
  if (S.conn !== 'on' || !S.logged) return toast('Not connected. Turn the charger off by hand.', 1);
  dropPend(); S.sync = false; S.parts = {}; closeDlg();
  var p = S.pend = { stop: true, done: 'Output is off.', test: function (q) { return q.power === 0; }, got: {} };
  function off() { C.power(false).concat(C.refresh()).forEach(function (h) { note('tx', h); }); Native.stop(); }
  off(); draw();
  p.t = setTimeout(function () {
    if (S.pend !== p) return; off();
    p.t = setTimeout(function () { if (S.pend === p) { dropPend(); unsure(); draw(); toast('Output off was not confirmed. Check the charger, or switch it off by hand.', 1); } }, 3000);
  }, 2500);
}
var near = function (a, b) { return a != null && Math.abs(a - b) < 0.011; };
function isOn() { return S.tele.state === 1 || S.tele.state === 2 || S.tele.state === 5 || S.tele.state === 56; }

// The charger stores every change in one of its 4 slots. The real presets are therefore kept on the phone, so a live
// change does not overwrite them. saved: [V, A, name]; seen: what the charger last reported; sent: what this app last sent.
// same() allows 0.01 V of rounding between the charger's long and short messages. Confirming a change uses eq(), which does not.
function same(a, b) { return !!a && !!b && near(a[0], b[0]) && near(a[1], b[1]); }
function savePs() { store.set('ps' + S.hello.id, JSON.stringify(S.ps)); }
function syncPresets() {
  if (!S.hello || !S.set.presets) return;
  if (!S.ps) { try { S.ps = JSON.parse(store.get('ps' + S.hello.id, 'null')); } catch (e) {} if (!S.ps || !S.ps.saved || !S.ps.seen || !S.ps.sent) S.ps = { saved: [], seen: [], sent: [] }; }
  var c = false;
  for (var i = 0; i < 4; i++) {
    var d = S.set.presets[i]; if (!d) continue;
    if (!S.ps.saved[i]) { S.ps.saved[i] = [d[0], d[1], '']; c = true; }
    else if (S.ps.seen[i] && !same(d, S.ps.seen[i]) && !same(d, S.ps.sent[i])) { // changed on the charger or in WeChat? Believe it only when it is still there a moment later.
      var x = S.ext[i]; if (!x || !same(x.v, d)) { S.ext[i] = { v: [d[0], d[1]], at: clock() }; setTimeout(function () { if (S.conn === 'on' && S.logged) send(C.refresh()); }, 1500); continue; }
      if (clock() - x.at < 1200) continue;
      S.ps.saved[i] = [d[0], d[1], S.ps.saved[i][2]]; c = true;
    }
    S.ext[i] = null;
    if (!same(d, S.ps.seen[i])) { S.ps.seen[i] = [d[0], d[1]]; c = true; }
  }
  if (c) savePs();
}
function sendVA(k, v, a) {
  var e = gate() || Proto.checkVA(v, a, S.set, cap); if (e) return e;
  S.ps.sent[k - 1] = [v, a]; savePs();
  return change(C.preset(k, v, a), function (q) { var x = q.presets && q.presets[k - 1]; return q.preset === k && !!x && eq(x[0], v) && eq(x[1], a); }, 'Set to ' + n(v) + ' V, ' + n(a) + ' A.');
}
// A dialog belongs to the settings it was opened with. Returns a check that they are still the same.
function snap() { var p = live(), k = S.set.preset, v = p[0], a = p[1]; return { k: k, v: v, a: a, changed: function () { var q = live(); return S.set.preset === k && q && eq(q[0], v) && eq(q[1], a) ? '' : 'The charger\'s settings changed meanwhile. Cancel and try again.'; } }; }
function live() { return S.set.presets && S.set.presets[S.set.preset - 1]; }
function editLive(volt) {
  if (!unlocked) return $('unlock').onclick();
  if (!guard()) return;
  var c = snap(), s = S.set, lo = volt ? s.minV : s.minA, hi = volt ? Math.min(s.maxV, cap) : s.maxA;
  ask({ title: volt ? 'Charging voltage' : 'Charging current', yes: 'Set',
    text: (isOn() ? 'Charging now at ' + n(S.tele.outV) + ' V, ' + n(S.tele.outA) + ' A. ' : '') + 'Range: ' + d1(lo) + ' to ' + d1(hi) + (volt ? ' V. The current stays ' + d1(c.a) + ' A.' : ' A. The voltage stays ' + d1(c.v) + ' V.') + ' Your presets stay the same.',
    fields: [{ label: volt ? 'Voltage (V)' : 'Current (A)', value: c[volt ? 'v' : 'a'], steps: volt ? [-1, -0.1, 0.1, 1] : [-1, -0.5, 0.5, 1] }],
    ok: function (x) { var y = num2(x[0]); if (!isFinite(y)) return DEC; return gate() || c.changed() || (volt ? sendVA(c.k, y, c.a) : sendVA(c.k, c.v, y)); } });
}
$('bV').onclick = function () { editLive(true); }; $('bA').onclick = function () { editLive(false); };
function pname(k) { var p = S.ps.saved[k - 1]; return p[2] || 'preset ' + k; }
function usePreset(k) {
  if (!guard()) return;
  var p = S.ps && S.ps.saved[k - 1]; if (!p) return;
  var e = Proto.checkVA(p[0], p[1], S.set, cap); if (e) return toast(e, 1);
  ask({ title: 'Use ' + pname(k) + '?', yes: 'Use', text: n(p[0]) + ' V, ' + n(p[1]) + ' A. The voltage must match the battery that is connected.' + (isOn() ? ' It is charging now, at ' + n(S.tele.outV) + ' V.' : ''), ok: function () { return sendVA(k, p[0], p[1]); } });
}
function editPreset(k) {
  var p = S.ps && S.ps.saved[k - 1]; if (!p) return;
  ask({ title: 'Edit preset ' + k, yes: 'Save', text: 'Saved on this phone. The charger only changes when you use the preset.', fields: [{ label: 'Name (optional)', value: p[2], type: 'text' }, { label: 'Voltage (V)', value: p[0] }, { label: 'Current (A)', value: p[1] }],
    ok: function (x) { var v = num2(x[1]), a = num2(x[2]); if (!isFinite(v) || !isFinite(a)) return DEC; var e = Proto.checkVA(v, a, S.set, cap); if (e) return e; S.ps.saved[k - 1] = [v, a, x[0].trim()]; savePs(); draw(); toast('Preset ' + k + ' saved.'); } });
}
$('dsave').onclick = function () { var p = live(), k = S.set.preset; if (!p) return; S.ps.saved[k - 1] = [p[0], p[1], S.ps.saved[k - 1][2]]; savePs(); draw(); toast('Preset ' + k + ' saved.'); };
$('dback').onclick = function () { usePreset(S.set.preset); };
function outOff() { return S.set.power === 0 && !isOn(); } // while the readings say it charges, the button must turn it off
$('out').onclick = function () {
  if (!outOff()) return stopOutput();
  if (!guard()) return;
  var c = snap(), e = Proto.checkVA(c.v, c.a, S.set, cap); if (e) return toast('Set to ' + d1(c.v) + ' V, ' + d1(c.a) + ' A. ' + e, 1);
  ask({ title: 'Turn output on?', text: 'Set to ' + d1(c.v) + ' V, ' + d1(c.a) + ' A. The voltage must match the battery that is connected.', yes: 'Turn on',
    ok: function () { return gate() || c.changed() || Proto.checkVA(c.v, c.a, S.set, cap) || change(C.power(true), function (q) { return q.power === 1; }, 'Output is on.'); } });
};
function setCap(x) { cap = Math.round(x * 100) / 100; if (!store.set('cap', cap)) toast('The limit could not be saved. It only counts until the app closes.', 1); }
var CAPT = 'Enter a voltage limit from 20 to 100 V, with at most 2 decimals.';
function canUnlock() { return S.conn === 'on' && S.logged && S.hello && !stale() && Proto.limitsOk(S.set) && S.tele.outV != null; }
function setUnlock(on) { unlocked = on; store.set('ok' + S.hello.id, on ? '1' : '0'); store.set('unlocked', on ? '1' : '0'); draw(); }
$('unlock').onclick = function () {
  if (!canUnlock()) return toast('Wait until the readings of the charger are shown.', 1);
  var id = S.hello.id;
  ask({ title: 'Turn on controls?', text: 'Do this only if the voltage, current and presets here match the charger\'s screen. The app never sets more than your limit: use the full voltage of your battery.', yes: 'They match', fields: [{ label: 'Voltage limit (V)', value: cap }],
    ok: function (x) { var c = num2(x[0]); if (!(c >= 20 && c <= 100)) return CAPT; if (!canUnlock() || S.hello.id !== id) return 'The readings stopped. Cancel and try again.'; setCap(c); setUnlock(true); } });
};
$('scan').onclick = function () { S.devs = {}; $('list').textContent = ''; $('olist').textContent = ''; $('others').hidden = true; Native.scan(); };
$('others').onclick = function () { $('olist').hidden = !$('olist').hidden; $('others').textContent = $('olist').hidden ? 'Show other devices' : 'Hide other devices'; };
$('pw').onclick = askPw;
$('src').onclick = function () { if (Native.open) Native.open('https://github.com/sjoerd104/ChargerLink'); };
$('disc').onclick = function () { S.wanted = false; Native.disconnect(); };
[].forEach.call(document.querySelectorAll('.share'), function (b) { b.onclick = function () { Native.share('Charger Link ' + VER + ', firmware ' + (S.hello ? S.hello.fw : '?') + '\n' + (head.concat(log.length ? ['...'] : [], log).join('\n') || 'empty')); }; });

function askNum(title, text, val, lo, hi, go) { ask({ title: title, text: text + ' Range: ' + lo + ' to ' + hi + '.', fields: [{ label: 'Value', value: val }], yes: 'Set', ok: function (v) { var x = num2(v[0]); if (!(x >= lo && x <= hi)) return 'Enter a value from ' + lo + ' to ' + hi + ', with at most 2 decimals.'; return go(x); } }); }
// Settings. sw: a switch, its value function returns true or false. always: usable without controls.
var GROUPS = [
  ['Safety', [
    { k: 'ctl', t: 'Controls', d: 'Allow this app to change the charger', sw: 1, always: 1, v: function () { return unlocked; }, f: function () { if (unlocked) setUnlock(false); else $('unlock').onclick(); } },
    { k: 'cap', t: 'App voltage limit', always: 1, v: function () { return d1(cap) + ' V'; }, f: function () { askNum('App voltage limit', 'This app refuses to set anything higher. For a 21s Li-ion pack, full is 88.2 V.', cap, 20, 100, function (x) { setCap(x); draw(); }); } }]],
  ['Charging', [
    { k: 'limit', t: 'Charging power limit', v: function (s) { return n(s.limitW, 0) + ' W'; }, f: function (s) { askNum('Charging power limit', 'In watts.', s.limitW, 300, s.sysW || 3500, function (x) { return change(C.limitW(x), function (q) { return eq(q.limitW, x); }, 'Power limit set.'); }); } },
    { k: 'slow', t: 'Slow current drop', d: 'Lowers the current gradually near the end', sw: 1, v: function (s) { return !!s.slowDrop; }, f: function (s) { var v = s.slowDrop ? 0 : 1; S.busy = 'slow'; var e = change(C.slowDrop(v), function (q) { return q.slowDrop === v; }, 'Slow current drop is ' + (v ? 'on.' : 'off.')); if (e) toast(e, 1); } },
    { k: 'soft', t: 'Soft start', v: function (s) { return s.softStart ? s.softStart + ' s' : 'Off'; }, f: function (s) { askNum('Soft start', 'Seconds, or 0 for off. The original app uses 5 to 20.', s.softStart, 0, 20, function (x) { x = Math.round(x); return change(C.softStart(x), function (q) { return q.softStart === x; }, 'Soft start set.'); }); } }]],
  ['Auto shutdown', [
    { k: 'after', t: 'Shut down after', d: 'Counts once the current is low', v: function (s) { return s.offDelay ? n(s.offDelay, 0) + ' min' : 'Off'; }, f: function (s) { askNum('Shut down after', 'Minutes after the current gets low, or 0 for off.', s.offDelay, 0, 600, function (x) { return change(C.offDelay(x), function (q) { return eq(q.offDelay, x); }, 'Shutdown delay set.'); }); } },
    { k: 'below', t: 'Low current is below', v: function (s) { return n(s.offA) + ' A'; }, f: function (s) { askNum('Low current', 'The countdown starts below this many amps.', s.offA, 0, 10, function (x) { return change(C.offA(x), function (q) { return eq(q.offA, x); }, 'Shutdown current set.'); }); } }]]
];
var ROWS = [];
GROUPS.forEach(function (g) {
  var box = el('div', 'group'); $('sets').appendChild(el('h2', '', g[0])); $('sets').appendChild(box);
  g[1].forEach(function (r) {
    var b = r.el = el('button', 'gt ' + (r.sw ? 'sw' : 'set')); b.dataset.k = r.k;
    var l = el('span'); l.appendChild(el('span', 't', r.t)); if (r.d) l.appendChild(el('span', 'mut', r.d)); b.appendChild(l); b.appendChild(r.out = el(r.sw ? 'u' : 'em')); if (r.sw) b.setAttribute('role', 'switch');
    b.onclick = function () { if (r.always || guard()) r.f(S.set); }; box.appendChild(b); ROWS.push(r);
  });
});
var PRE = [1, 2, 3, 4].map(function (k) {
  var d = el('div', 'gt pre'), u = el('button', 'use'), ix = el('span', 'ix'), t = el('span'), e = el('button', 'ed'), o = { box: d, use: u, ed: e, name: el('em'), v: el('b'), a: el('span', 'mut') };
  ix.appendChild(el('i', '', k)); ix.appendChild(icon('check')); t.appendChild(o.name); t.appendChild(o.v); t.appendChild(o.a); u.appendChild(ix); u.appendChild(t); e.appendChild(icon('edit')); e.setAttribute('aria-label', 'Edit preset ' + k); d.appendChild(u); d.appendChild(e); $('presets').appendChild(d);
  var c = o.chip = el('button'); c.appendChild(icon('check')); c.appendChild(o.ct = el('span')); $('chips').appendChild(c);
  u.onclick = c.onclick = function () { if (S.set.preset === k && !$('diff').classList.contains('open')) return toast(pname(k).replace(/^p/, 'P') + ' is already active.'); usePreset(k); };
  e.onclick = function () { editPreset(k); };
  return o;
});
// Tabs. A tap fades the new page in. A swipe moves the strip of pages with the finger and snaps over on release.
var strip = $('live'), drag = null;
function slide(px, ms) { strip.style.transition = ms ? 'transform ' + ms + 'ms var(--dec)' : 'none'; strip.style.transform = 'translateX(calc(' + -100 * tab + '% + ' + px + 'px))'; }
function setTab(i) { if (i === tab) return; tab = i; drawBar(); buzz('tick'); }
function go(i) {
  var p = $('p' + i); if (i === tab) return p.scrollTo({ top: 0, behavior: 'smooth' });
  drag = null; setTab(i); slide(0); p.classList.remove('in', 'first'); void p.offsetWidth; p.classList.add('in');
}
strip.addEventListener('pointerdown', function (e) {
  if (!e.isPrimary || e.pointerType === 'mouse') return;
  if ($('chips').contains(e.target) && $('chips').style.touchAction === 'auto') return; // this row scrolls sideways itself
  var w = strip.clientWidth, off = strip.getBoundingClientRect().left + tab * w, moving = Math.abs(off) > 1;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: off, off: off, on: moving, px: e.clientX, t: e.timeStamp, v: 0 };
  if (moving) slide(off); // caught while still snapping
});
strip.addEventListener('pointermove', function (e) {
  var d = drag; if (!d || e.pointerId !== d.id) return; var dx = e.clientX - d.x, dt = e.timeStamp - d.t;
  if (!d.on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return; d.on = true; d.x = e.clientX; dx = 0; $('p' + tab).classList.remove('in', 'first'); strip.setPointerCapture(d.id); }
  if (dt > 0) { d.v = 0.3 * d.v + 0.7 * (e.clientX - d.px) / dt; d.px = e.clientX; d.t = e.timeStamp; }
  d.off = d.from + dx; if (tab === 0 && d.off > 0 || tab === 2 && d.off < 0) d.off *= 0.25; slide(d.off);
});
function drop(e) {
  var d = drag; if (!d || e.pointerId !== d.id) return; drag = null; if (!d.on) return;
  var w = strip.clientWidth, v = e.type === 'pointerup' && e.timeStamp - d.t < 80 ? d.v : 0, side = (d.off || v) < 0 ? 1 : -1, to = tab + side; // a short flick can end before the page has moved
  var over = e.type === 'pointerup' && to >= 0 && to <= 2 && (Math.abs(v) > 0.25 ? v * side < 0 : Math.abs(d.off) > w * 0.4), left = over ? w - Math.abs(d.off) : Math.abs(d.off);
  if (over) setTab(to); slide(0, Math.round(Math.max(130, Math.min(230, 1.6 * left / Math.max(Math.abs(v), 1)))));
}
strip.addEventListener('pointerup', drop); strip.addEventListener('pointercancel', drop);
// Swiping on the preset chips changes page too, unless there are more chips than fit.
function fitChips() { var c = $('chips'); c.style.touchAction = c.scrollWidth > c.clientWidth ? 'auto' : 'pan-y'; }
window.addEventListener('resize', fitChips);
function drawBar() { $('live').dataset.tab = tab; [0, 1, 2].forEach(function (i) { $('p' + i).inert = i !== tab; }); [].forEach.call($('bar').children, function (b, i) { b.className = i === tab ? 'on' : ''; b.setAttribute('aria-current', i === tab ? 'page' : 'false'); }); }
[].forEach.call($('bar').children, function (b, i) { b.setAttribute('aria-label', b.textContent); b.onclick = function () { go(i); }; });
// Appearance
function sw(e, on) { e.setAttribute('aria-checked', on ? 'true' : 'false'); }
function drawTheme() {
  var T = Theme.s, o = ['system', 'light', 'dark'].indexOf(T.mode); $('theme').children[0].style.transform = 'translateX(' + o * 100 + '%)';
  [].forEach.call($('theme').querySelectorAll('button'), function (b) { b.className = b.dataset.v === T.mode ? 'on' : ''; });
  sw($('amoled'), T.amoled); $('amoled').disabled = !Theme.dark(); $('dyn').hidden = !Theme.hasDyn(); sw($('dyn'), T.dyn); $('accf').classList.toggle('open', !T.dyn || !Theme.hasDyn());
  [].forEach.call($('accs').children, function (b, i) { b.className = i === T.acc ? 'on' : ''; b.style.background = '#' + Theme.ACC[i][Theme.dark() ? 1 : 2]; });
}
[].forEach.call($('theme').querySelectorAll('button'), function (b) { b.onclick = function () { Theme.set('mode', b.dataset.v); drawTheme(); buzz('tick'); }; });
$('amoled').onclick = function () { Theme.set('amoled', !Theme.s.amoled); drawTheme(); buzz('tick'); };
$('dyn').onclick = function () { Theme.set('dyn', !Theme.s.dyn); drawTheme(); buzz('tick'); };
Theme.ACC.forEach(function (a, i) { var b = el('button'); b.setAttribute('aria-label', a[0]); b.onclick = function () { Theme.set('acc', i); drawTheme(); buzz('tick'); }; $('accs').appendChild(b); });
// Third entry: when to show the row. Some modules do not report mains current, so mains power would always read 0.
var metered = function (t) { return t.inW > 0; };
var VALS = [
  ['Power', function (t) { return modOff() && t.outA > 0 ? '–' : n(t.outW, 0) + ' W'; }],
  ['Mains', function (t) { return n(t.inV, 0) + ' V'; }],
  ['Energy', function (t) { return n(t.wh, 1) + ' Wh'; }],
  ['Charge', function (t) { return n(t.ah) + ' Ah'; }],
  ['Time', function (t) { return t.time == null ? '–' : hms(t.time); }],
  ['Temperature', function (t) { return n(t.inT == null ? t.outT : Math.max(t.inT, t.outT || t.inT), 1) + ' °C'; }],
  ['Mains power', function (t) { return n(t.inW, 0) + ' W'; }, metered],
  ['Efficiency', function (t) { return t.outW > 0 && t.outW < t.inW ? n(100 * t.outW / t.inW, 1) + '%' : '–'; }, metered]
];
VALS.forEach(function (v) { v.row = el('div', 'ir'); v.row.appendChild(el('span', '', v[0])); v.row.appendChild(v.el = el('span')); $('vals').appendChild(v.row); });

function sub(a, rssi) { return a.slice(-5) + ' · ' + rssi + ' dBm'; } // the end of the address tells chargers with the same name apart
// Rows keep their place while scanning, so a tap always lands on the device it was aimed at.
function addDev(a, name, rssi) {
  var b = document.createElement('button'), t = document.createElement('span'), m = document.createElement('span'), can = CAN.test(name);
  b.className = 'gt dev'; t.textContent = name; m.className = 'mut'; m.textContent = sub(a, rssi); b.appendChild(t); b.appendChild(m);
  b.onclick = function () { S.tries = 0; connect(a, name); };
  S.devs[a] = { name: name, rssi: rssi, m: m }; $(can ? 'list' : 'olist').appendChild(b); if (!can) $('others').hidden = false;
}
function modOff() { return S.hello && S.hello.can === 2 ? !!(S.tele.alarmBytes && (S.tele.alarmBytes[1] & 1)) || S.tele.state === 4 || S.tele.state === 43 : S.tele.state === 4 || S.tele.state === 43; }
function about(rows) { var b = $('info'); rows.forEach(function (r, i) { var e = b.children[i]; if (!e) { e = el('div', 'ir'); e.appendChild(el('span', '', r[0])); e.appendChild(el('span')); b.appendChild(e); } txt(e.children[1], r[1]); }); }
// With the output off, a voltage that stays put comes from a battery. Without one it drops, as the charger's capacitors
// empty. Called for every new reading, so one old reading is never taken for a steady voltage.
function battery(t) {
  if (!modOff() || !(t.outV > 10)) { t.ref = null; t.bat = false; return; }
  if (t.ref == null || Math.abs(t.outV - t.ref) > 0.3) { t.ref = t.outV; t.since = clock(); t.hits = 0; t.bat = false; }
  else if (++t.hits >= 3 && clock() - t.since > 3000) { t.bat = true; t.ref = t.outV; t.since = clock(); t.hits = 0; }
}
var chipKey = '';
function d1(x) { return n(x, near(x * 10, Math.round(x * 10)) ? 1 : 2); }
function lab(e, t) { if (e.getAttribute('aria-label') !== t) e.setAttribute('aria-label', t); }
function draw() {
  var on = S.conn !== 'off', t = S.tele, s = S.set, old = S.logged && stale();
  if ($('live').hidden === on || $('find').hidden !== on) { // switching between the search screen and the charger
    $('find').hidden = on; $('live').hidden = !on;
    if (on) { drag = null; tab = 0; drawBar(); slide(0); [0, 1, 2].forEach(function (i) { $('p' + i).scrollTop = 0; }); }
    var pg = on ? $('p' + tab) : $('find'); pg.classList.remove('in', 'first'); void pg.offsetWidth; pg.classList.add('first'); window.scrollTo(0, 0);
  }
  $('bar').className = on ? '' : 'off'; if (!on) return;
  txt($('state'), S.conn === 'connecting' ? 'Connecting…' : old ? 'No new data' : t.state == null ? (S.logged ? 'Waiting for data…' : S.asked ? 'Password needed' : 'Logging in…') : s.authorised === 0 ? 'Charger reports: not authorised' : t.online === 0 ? 'No contact with the power module' : t.state === 0 && modOff() ? 'Starting…' : Proto.STATE[t.state] || 'State ' + t.state);
  $('live').className = old || S.conn !== 'on' ? 'dim' : S.pend ? 'pend' : '';
  // Voltage is always shown: a connected battery keeps the output live, also with the module off. Current can lag about a
  // second behind when the module switches off, so a current that cannot flow is not shown.
  var bat = t.bat && !old, idle = modOff() && t.outA > 0; roll($('outV'), n(t.outV)); roll($('outA'), idle ? '–' : n(t.outA));
  var p = s.presets && s.presets[s.preset - 1]; txt($('setV'), p ? 'Set to ' + d1(p[0]) + ' V' : ''); txt($('setA'), p ? 'Set to ' + d1(p[1]) + ' A' : '');
  lab($('bV'), 'Voltage ' + n(t.outV) + ' volt. ' + $('setV').textContent + '. Change'); lab($('bA'), 'Current ' + (idle ? '' : n(t.outA) + ' ampere') + '. ' + $('setA').textContent + '. Change');
  var known = t.soc != null, q = known ? Math.max(0, Math.min(100, t.soc)) : 0; $('soc').style.strokeDasharray = q + ' 100'; $('soc').style.opacity = q > 0 ? 1 : 0; txt($('pct'), known ? n(q, 0) + '%' : '–');
  var rc = isOn() && !old && S.conn === 'on' ? 'ring charging' : 'ring'; if ($('ring').className !== rc) $('ring').className = rc;
  txt($('soct'), bat ? 'Battery connected' : p && t.outV != null && isOn() ? (p[0] - t.outV > 0.15 ? n(p[0] - t.outV, 1) + ' V below the set voltage' : t.outV - p[0] > 0.3 ? n(t.outV - p[0], 1) + ' V above the set voltage' : 'Set voltage reached, the current now drops') : S.name || '');
  txt($('labV'), bat ? 'Battery voltage' : 'Voltage');
  VALS.forEach(function (v) { txt(v.el, v[1](t)); v.row.hidden = !!v[2] && !v[2](t); });
  var al = S.hello && S.hello.can === 2 ? Proto.alarms(t.alarmBytes) : [], ak = al.join('|');
  if (($('alarms')._k || '') !== ak) { $('alarms')._k = ak; $('alarms').textContent = ''; al.forEach(function (a) { $('alarms').appendChild(el('span', 'alarm', a)); }); if (ak) buzz('no'); }
  $('pw').hidden = !(S.conn === 'on' && !S.logged && S.asked);
  var ok = S.conn === 'on' && S.logged && !old && Proto.limitsOk(s), ctl = ok && unlocked;
  $('locked').classList.toggle('open', !!S.hello && !unlocked); $('unlock').disabled = !canUnlock();
  var isOff = outOff(); txt($('out').children[1], isOff ? 'Turn output on' : 'Turn output off'); $('out').className = isOff ? 'btn' : 'btn stop'; $('out').disabled = isOff ? !ctl : !(S.conn === 'on' && S.logged);
  $('bV').disabled = $('bA').disabled = !ok;
  var sv = S.ps && S.ps.saved;
  PRE.forEach(function (o, i) {
    var x = sv && sv[i], sel = s.preset === i + 1, dis = !ctl || !x; txt(o.name, x ? x[2] : ''); txt(o.v, x ? n(x[0]) + ' V' : '–'); txt(o.a, x ? n(x[1]) + ' A' : ''); txt(o.ct, x ? x[2] || d1(x[0]) + ' V' : '–');
    o.box.className = 'gt pre' + (sel ? ' sel' : ''); o.chip.className = sel ? 'sel' : ''; o.use.disabled = o.ed.disabled = o.chip.disabled = dis;
  });
  var ck = PRE.map(function (o) { return o.ct.textContent; }).join('|') + s.preset; if (chipKey !== ck) { chipKey = ck; fitChips(); setTimeout(fitChips, 350); }
  var sp = sv && sv[s.preset - 1], df = ctl && !S.pend && sp && p && !same(sp, p); if (!S.pend) $('diff').classList.toggle('open', !!df);
  if (df) txt($('difft'), (sp[2] || 'Preset ' + s.preset) + ' is ' + d1(sp[0]) + ' V, ' + d1(sp[1]) + ' A');
  ROWS.forEach(function (r) { r.el.disabled = !r.always && !ctl; if (r.sw) { sw(r.el, r.v(s)); r.el.classList.toggle('busy', S.busy === r.k && !!S.pend); } else txt(r.out, r.v(s)); });
  about([['App version', VER], ['Charger', S.name], ['Firmware', S.hello ? S.hello.fw.toFixed(2) : '–'], ['Charger ID', S.hello ? S.hello.id : '–'], ['Voltage range', s.maxV != null ? s.minV + ' to ' + s.maxV + ' V' : '–'], ['Total energy', t.whTotal != null ? n(t.whTotal / 1000, 2) + ' kWh' : '–'], ['Total time', t.timeTotal != null ? Math.floor(t.timeTotal / 3600) + ' hours' : '–']]);
}
// Watchdog, every 2 s: repeat an unanswered login step, then refresh, then reconnect when the charger goes silent.
setInterval(function () {
  if (S.conn === 'on') {
    S.quiet++;
    if (!S.logged && !S.asked && ++S.wait % 2 === 0) { if (!S.hello) send(C.hello()); else login(S.pw || '0000'); }
    if (S.logged && (S.quiet === 5 || (!S.sync && !S.pend && ++S.wait % 2 === 0))) send(C.refresh());
    if (S.quiet >= 10 && !S.asked) { note('--', 'silent, reconnecting'); S.tries++; if (S.tries > 3) { S.wanted = false; toast('The charger does not respond.', 1); Native.disconnect(); } else connect(S.addr, S.name); }
  }
  draw();
}, 2000);
drawTheme(); drawBar();
(function () { var a = store.get('addr', ''); if (a) { S.tries = 2; connect(a, store.get('name', 'Charger')); } else { $('live').hidden = false; draw(); } })();
