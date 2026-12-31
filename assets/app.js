'use strict';
var $ = function (id) { return document.getElementById(id); }, C = Proto.cmd;
var store = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
var S = { conn: 'off', addr: '', name: '', hello: null, logged: false, tele: {}, set: {}, devs: {}, wanted: false, tries: 0, last: 0, pend: null, quiet: 0, wait: 0, asked: false, edit: false, ps: null };
var unlocked = store.get('unlocked', '0') === '1', cap = parseFloat(store.get('cap', '88.2')) || 88.2, log = [], head = [], teleLog = 0, teleKey = '';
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
var tt; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(function () { $('toast').hidden = true; }, 4000); }
function num(s) { s = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : NaN; }
function n(x, d) { return x == null || !isFinite(x) ? '–' : x.toFixed(d == null ? 2 : d); }
function hms(s) { s = Math.max(0, Math.floor(s || 0)); return [s / 3600, s % 3600 / 60, s % 60].map(function (x) { return String(Math.floor(x)).padStart(2, '0'); }).join(':'); }

// One dialog for every question. fields: [{label,value,type}], ok(values) returns an error text or nothing.
function ask(o) {
  $('dt').textContent = o.title; $('dp').textContent = o.text || ''; $('de').textContent = ''; $('df').textContent = '';
  $('dok').textContent = o.yes || 'OK';
  var ins = (o.fields || []).map(function (f) { var l = document.createElement('label'), i = document.createElement('input'); l.textContent = f.label; i.value = f.value == null ? '' : f.value; if (f.type === 'password') i.type = 'password'; else if (f.type === 'text') { i.maxLength = 20; } else i.inputMode = 'decimal'; l.appendChild(i); $('df').appendChild(l);
    if (f.steps) { var row = document.createElement('div'); row.className = 'steps'; f.steps.forEach(function (d) { var b = document.createElement('button'); b.type = 'button'; b.textContent = (d > 0 ? '+' : '−') + Math.abs(d); b.onclick = function () { var x = num(i.value); if (isFinite(x)) { i.value = String(Math.max(0, Math.round((x + d) * 100) / 100)); $('de').textContent = ''; } }; row.appendChild(b); }); $('df').appendChild(row); }
    return i; });
  $('dok').onclick = function (e) { e.preventDefault(); var er = o.ok(ins.map(function (i) { return i.value; })); if (er) $('de').textContent = er; else if (!o.chain) $('dlg').close(); };
  if (!$('dlg').open) $('dlg').showModal();
}
$('dc').onclick = function () { $('dlg').close(); };
window.onBack = function () { if ($('dlg').open) { $('dlg').close(); return true; } return false; };

function connect(addr, name) {
  S.addr = addr; S.name = name; S.wanted = true; S.conn = 'connecting'; S.hello = null; S.logged = false; S.tele = {}; S.set = {}; S.ps = null; S.edit = false; S.quiet = 0; S.wait = 0; S.asked = false; S.pw = null; if (S.pend) clearTimeout(S.pend.t); S.pend = null;
  draw(); Native.connect(addr);
}
window.onNative = function (type, a, b) {
  if (type === 'rx') return rx(a);
  if (type === 'found') { var p = a.split('|'); if (S.devs[p[0]]) { S.devs[p[0]].rssi = +p[1]; S.devs[p[0]].m.textContent = p[1] + ' dBm'; } else addDev(p[0], b, +p[1]); return; }
  if (type === 'scan') { $('scan').textContent = a === 'on' ? 'Searching…' : 'Search again'; $('scan').disabled = a === 'on'; if (a === 'off' && !$('list').children.length) $('findmsg').textContent = 'No charger found. Check that the charger is on, WeChat is closed, and you are close to it.'; return; }
  if (type === 'perm') { if (a === 'ok') { if (S.addr && S.wanted) connect(S.addr, S.name); else Native.scan(); } else { S.wanted = false; toast('Allow "Nearby devices" in Android settings to use Bluetooth.'); } return; }
  if (type === 'error') { note('--', a); return toast(a); }
  if (type === 'mtu') return note('--', 'mtu ' + a + ' ' + b);
  if (type === 'note') return note('--', a);
  if (type === 'state') {
    note('--', a + ' ' + b); $('dlg').open && $('dlg').close();
    if (a === 'connected') { S.conn = 'on'; S.last = Date.now(); Native.keepOn(true); send(C.hello()); }
    else {
      S.conn = 'off'; S.logged = false; if (S.pend) clearTimeout(S.pend.t); S.pend = null; Native.keepOn(false);
      if (S.wanted && S.tries < 3 && b && !/not a CAN/.test(b)) { S.tries++; S.conn = 'connecting'; setTimeout(function () { if (S.wanted && S.conn === 'connecting') connect(S.addr, S.name); }, 2000); } else { S.wanted = false; if (b) toast(b); }
    }
    draw();
  }
};

function login(pw) { S.pw = pw; S.asked = false; send(C.login(S.hello.kind, pw), true); }
function askPw() { S.asked = true; if (!$('dlg').open) ask({ title: 'Bluetooth password', text: 'The charger did not accept the saved password. The factory default is 0000.', fields: [{ label: 'Password', type: 'password' }], yes: 'Log in', ok: function (v) { if (!v[0]) return 'Enter the password.'; login(v[0]); } }); }
function loggedIn() { if (!S.logged) { S.logged = true; S.asked = false; S.tries = 0; store.set('addr', S.addr); store.set('name', S.name); if (S.hello && S.pw) store.set('pw' + S.hello.id, S.pw); if (S.set.maxV == null) send(C.refresh()); } }

function rx(h) {
  note('rx', h); S.last = Date.now(); S.quiet = 0;
  var m; try { m = Proto.parse(h); } catch (e) { note('--', 'parse error ' + e.message); return; }
  if (!m) return;
  if (m.type === 'hello') { var first = !S.hello; S.hello = m; if (first && !S.logged) login(store.get('pw' + m.id, '0000')); }
  else if (m.type === 'login') { if (m.ok) loggedIn(); else if (S.pw && !S.logged) askPw(); }
  else if (m.type === 'tele') Object.assign(S.tele, m.data);
  else if (m.type === 'settings') {
    var d = m.data; if (!S.set.presets) S.set.presets = [];
    if (m.full) { Object.assign(S.set, d); if (S.hello) { if (d.loggedIn) loggedIn(); else if (!S.logged && S.pw && !S.asked) { askPw(); } } }
    else ['p1', 'p2', 'p3', 'p4'].forEach(function (k, i) { if (d[k]) S.set.presets[i] = d[k]; delete d[k]; }), Object.assign(S.set, d);
    syncPresets();
    if (S.pend && S.pend.test(S.set)) { toast(S.pend.done); clearTimeout(S.pend.t); S.pend = null; }
  }
  draw();
}

// Send a change, then only report success once the charger reports the new value back.
function change(list, test, done) {
  if (S.conn !== 'on' || !S.logged) return toast('Not connected.');
  if (S.pend) clearTimeout(S.pend.t);
  var p = S.pend = { done: done, test: test }; send(list);
  p.t = setTimeout(function () {
    if (S.pend !== p) return; send(C.refresh()); // ask once more for the current settings before giving up
    p.t = setTimeout(function () { if (S.pend === p) { S.pend = null; toast('Not confirmed by the charger. Check its screen.'); } }, 3000);
  }, 2500);
}
var near = function (a, b) { return a != null && Math.abs(a - b) < 0.011; };
function isOn() { return S.tele.state === 1 || S.tele.state === 2 || S.tele.state === 5; }

// The charger stores every change in one of its 4 slots. The real presets are therefore kept on the phone, so a live
// change does not overwrite them. saved: [V, A, name]; seen: what the charger last reported; sent: what this app last sent.
function same(a, b) { return !!a && !!b && near(a[0], b[0]) && near(a[1], b[1]); }
function savePs() { store.set('ps' + S.hello.id, JSON.stringify(S.ps)); }
function syncPresets() {
  if (!S.hello || !S.set.presets) return;
  if (!S.ps) { try { S.ps = JSON.parse(store.get('ps' + S.hello.id, 'null')); } catch (e) {} if (!S.ps || !S.ps.saved || !S.ps.seen || !S.ps.sent) S.ps = { saved: [], seen: [], sent: [] }; }
  var c = false;
  for (var i = 0; i < 4; i++) {
    var d = S.set.presets[i]; if (!d) continue;
    if (!S.ps.saved[i]) { S.ps.saved[i] = [d[0], d[1], '']; c = true; }
    else if (S.ps.seen[i] && !same(d, S.ps.seen[i]) && !same(d, S.ps.sent[i])) { S.ps.saved[i] = [d[0], d[1], S.ps.saved[i][2]]; c = true; } // changed on the charger or in WeChat
    if (!same(d, S.ps.seen[i])) { S.ps.seen[i] = [d[0], d[1]]; c = true; }
  }
  if (c) savePs();
}
function sendVA(k, v, a) {
  var e = Proto.checkVA(v, a, S.set, cap); if (e) return e;
  S.ps.sent[k - 1] = [v, a]; savePs();
  change(C.preset(k, v, a), function (s) { return s.preset === k && same(s.presets[k - 1], [v, a]); }, 'Set to ' + n(v) + ' V, ' + n(a) + ' A.');
}
function live() { return S.set.presets && S.set.presets[S.set.preset - 1]; }
function editLive(volt) {
  if (!unlocked) return $('unlock').onclick();
  var p = live(); if (!p) return toast('Settings are not loaded yet.');
  var s = S.set, lo = volt ? s.minV : s.minA, hi = volt ? Math.min(s.maxV, cap) : s.maxA;
  ask({ title: volt ? 'Charging voltage' : 'Charging current', yes: 'Set',
    text: (isOn() ? 'Charging now at ' + n(S.tele.outV) + ' V, ' + n(S.tele.outA) + ' A. ' : '') + 'Range: ' + n(lo, 1) + ' to ' + n(hi, 1) + (volt ? ' V.' : ' A.') + ' Your presets stay the same.',
    fields: [{ label: volt ? 'Voltage (V)' : 'Current (A)', value: p[volt ? 0 : 1], steps: volt ? [-1, -0.1, 0.1, 1] : [-1, -0.5, 0.5, 1] }],
    ok: function (x) { var y = num(x[0]), c = live(); return volt ? sendVA(S.set.preset, y, c[1]) : sendVA(S.set.preset, c[0], y); } });
}
$('bV').onclick = function () { editLive(true); }; $('bA').onclick = function () { editLive(false); };
function pname(k) { var p = S.ps.saved[k - 1]; return p[2] || 'preset ' + k; }
function usePreset(k) {
  var p = S.ps && S.ps.saved[k - 1]; if (!p) return;
  var e = Proto.checkVA(p[0], p[1], S.set, cap); if (e) return toast(e);
  ask({ title: 'Use ' + pname(k) + '?', yes: 'Use', text: n(p[0]) + ' V, ' + n(p[1]) + ' A. The voltage must match the battery that is connected.' + (isOn() ? ' It is charging now, at ' + n(S.tele.outV) + ' V.' : ''), ok: function () { return sendVA(k, p[0], p[1]); } });
}
function editPreset(k) {
  var p = S.ps && S.ps.saved[k - 1]; if (!p) return;
  ask({ title: 'Edit preset ' + k, yes: 'Save', text: 'Saved on this phone. The charger only changes when you use the preset.', fields: [{ label: 'Name (optional)', value: p[2], type: 'text' }, { label: 'Voltage (V)', value: p[0] }, { label: 'Current (A)', value: p[1] }],
    ok: function (x) { var v = num(x[1]), a = num(x[2]), e = Proto.checkVA(v, a, S.set, cap); if (e) return e; S.ps.saved[k - 1] = [v, a, x[0].trim()]; savePs(); draw(); toast('Preset ' + k + ' saved.'); } });
}
$('edit').onclick = function () { S.edit = !S.edit; draw(); };
$('dsave').onclick = function () { var p = live(), k = S.set.preset; if (!p) return; S.ps.saved[k - 1] = [p[0], p[1], S.ps.saved[k - 1][2]]; savePs(); draw(); toast('Preset ' + k + ' saved.'); };
$('dback').onclick = function () { usePreset(S.set.preset); };
$('out').onclick = function () {
  if (S.set.power !== 0) return change(C.power(false), function (s) { return s.power === 0; }, 'Output is off.');
  ask({ title: 'Turn output on?', text: $('setV').textContent + ', ' + $('setA').textContent + '. The voltage must match the battery that is connected.', yes: 'Turn on', ok: function () { change(C.power(true), function (s) { return s.power === 1; }, 'Output is on.'); } });
};
$('unlock').onclick = function () { ask({ title: 'Turn on controls?', text: 'Do this only if the voltage, current and presets here match the charger\'s screen.', yes: 'They match', ok: function () { unlocked = true; store.set('unlocked', '1'); draw(); } }); };
$('scan').onclick = function () { S.devs = {}; $('list').textContent = ''; $('olist').textContent = ''; $('others').hidden = true; Native.scan(); };
$('others').onclick = function () { $('olist').hidden = !$('olist').hidden; $('others').textContent = $('olist').hidden ? 'Show other devices' : 'Hide other devices'; };
$('pw').onclick = askPw;
$('disc').onclick = function () { S.wanted = false; Native.disconnect(); };
$('share').onclick = function () { Native.share('Charger Link 1.4, firmware ' + (S.hello ? S.hello.fw : '?') + '\n' + (head.concat(log.length ? ['...'] : [], log).join('\n') || 'empty')); };

function askNum(title, text, val, lo, hi, go) { ask({ title: title, text: text + ' Range: ' + lo + ' to ' + hi + '.', fields: [{ label: 'Value', value: val }], yes: 'Set', ok: function (v) { var x = num(v[0]); if (!(x >= lo && x <= hi)) return 'Enter a value from ' + lo + ' to ' + hi + '.'; go(x); } }); }
var ROWS = [
  ['App voltage limit', function () { return n(cap, 1) + ' V'; }, function () { askNum('App voltage limit', 'This app refuses to set anything higher. For a 21s Li-ion pack, full is 88.2 V.', cap, 20, 100, function (x) { cap = x; store.set('cap', x); draw(); }); }],
  ['Charging power limit', function (s) { return n(s.limitW, 0) + ' W'; }, function (s) { askNum('Charging power limit', 'In watts.', s.limitW, 300, s.sysW || 3500, function (x) { change(C.limitW(x), function (q) { return near(q.limitW, x); }, 'Power limit set.'); }); }],
  ['Slow current drop', function (s) { return s.slowDrop ? 'On' : 'Off'; }, function (s) { var v = s.slowDrop ? 0 : 1; change(C.slowDrop(v), function (q) { return q.slowDrop === v; }, 'Slow current drop is ' + (v ? 'on.' : 'off.')); }],
  ['Soft start', function (s) { return s.softStart ? s.softStart + ' s' : 'Off'; }, function (s) { askNum('Soft start', 'Seconds, or 0 for off. The original app uses 5 to 20.', s.softStart, 0, 20, function (x) { x = Math.round(x); change(C.softStart(x), function (q) { return q.softStart === x; }, 'Soft start set.'); }); }],
  ['Auto shutdown after', function (s) { return s.offDelay ? n(s.offDelay, 0) + ' min' : 'Off'; }, function (s) { askNum('Shutdown delay', 'Minutes before the charger shuts down once the current is low, or 0 for off.', s.offDelay, 0, 600, function (x) { change(C.offDelay(x), function (q) { return near(q.offDelay, x); }, 'Shutdown delay set.'); }); }],
  ['Auto shutdown below', function (s) { return n(s.offA) + ' A'; }, function (s) { askNum('Shutdown current', 'In amps.', s.offA, 0, 10, function (x) { change(C.offA(x), function (q) { return near(q.offA, x); }, 'Shutdown current set.'); }); }]
];
ROWS.forEach(function (r) { var b = document.createElement('button'), s = document.createElement('span'), e = document.createElement('em'); b.className = 'set'; s.textContent = r[0]; b.appendChild(s); b.appendChild(e); b.onclick = function () { r[2](S.set); }; r.el = e; r.btn = b; $('sets').appendChild(b); });
[1, 2, 3, 4].forEach(function (k) { var b = document.createElement('button'), m = document.createElement('em'), v = document.createElement('b'), a = document.createElement('span'); a.className = 'mut'; b.appendChild(m); b.appendChild(v); b.appendChild(a); b.onclick = function () { if (S.edit) editPreset(k); else usePreset(k); }; $('presets').appendChild(b); });
// Third entry: when to show the row. Some modules do not report mains current, so mains power would always read 0.
var metered = function (t) { return t.inW > 0; };
var VALS = [
  ['Power', function (t) { return modOff() ? '–' : n(t.outW, 0) + ' W'; }],
  ['Mains', function (t) { return n(t.inV, 0) + ' V'; }],
  ['Energy', function (t) { return n(t.wh, 1) + ' Wh'; }],
  ['Charge', function (t) { return n(t.ah) + ' Ah'; }],
  ['Time', function (t) { return t.time == null ? '–' : hms(t.time); }],
  ['Temperature', function (t) { return n(t.inT == null ? t.outT : Math.max(t.inT, t.outT || t.inT), 1) + ' °C'; }],
  ['Mains power', function (t) { return n(t.inW, 0) + ' W'; }, metered],
  ['Efficiency', function (t) { return t.outW > 0 && t.outW < t.inW ? n(100 * t.outW / t.inW, 1) + '%' : '–'; }, metered]
];
VALS.forEach(function (v) { var d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = v[0]; d.appendChild(a); d.appendChild(b); v.el = b; v.row = d; $('vals').appendChild(d); });

// Rows keep their place while scanning, so a tap always lands on the device it was aimed at.
function addDev(a, name, rssi) {
  var b = document.createElement('button'), t = document.createElement('span'), m = document.createElement('span'), can = CAN.test(name);
  b.className = 'dev'; t.textContent = name; m.className = 'mut'; m.textContent = rssi + ' dBm'; b.appendChild(t); b.appendChild(m);
  b.onclick = function () { S.tries = 0; connect(a, name); };
  S.devs[a] = { name: name, rssi: rssi, m: m }; $(can ? 'list' : 'olist').appendChild(b); if (!can) $('others').hidden = false;
}
function modOff() { return S.hello && S.hello.can === 2 ? !!(S.tele.alarmBytes && (S.tele.alarmBytes[1] & 1)) || S.tele.state === 4 || S.tele.state === 43 : S.tele.state === 4 || S.tele.state === 43; }
function draw() {
  var on = S.conn !== 'off', t = S.tele, s = S.set, stale = S.conn === 'on' && Date.now() - S.last > 8000;
  $('find').hidden = on; $('live').hidden = !on; $('disc').hidden = !on; $('title').textContent = on ? S.name : 'Charger Link'; if (!on) return;
  $('state').textContent = S.conn === 'connecting' ? 'Connecting…' : stale ? 'No new data' : t.state == null ? (S.logged ? 'Waiting for data…' : S.asked ? 'Password needed' : 'Logging in…') : s.authorised === 0 ? 'Charger reports: not authorised' : t.online === 0 ? 'No contact with the power module' : t.state === 0 && modOff() ? 'Starting…' : Proto.STATE[t.state] || 'State ' + t.state;
  $('live').style.opacity = stale || S.conn !== 'on' ? .5 : 1;
  // With the module off, the charger keeps repeating its last readings, so they are not shown as live values.
  var idle = modOff(); $('outV').textContent = idle ? '–' : n(t.outV); $('outA').textContent = idle ? '–' : n(t.outA);
  var p = s.presets && s.presets[s.preset - 1]; $('setV').textContent = p ? 'Set ' + n(p[0], 1 + (near(p[0] * 10, Math.round(p[0] * 10)) ? 0 : 1)) + ' V' : ''; $('setA').textContent = p ? 'Set ' + n(p[1], 1 + (near(p[1] * 10, Math.round(p[1] * 10)) ? 0 : 1)) + ' A' : '';
  var q = Math.max(0, Math.min(100, t.soc || 0)); $('soc').style.width = q + '%'; $('soct').textContent = t.soc == null ? '' : n(q, 0) + '% (100% = set voltage reached)';
  VALS.forEach(function (v) { v.el.textContent = v[1](t); v.row.hidden = !!v[2] && !v[2](t); });
  $('alarms').textContent = ''; if (S.hello && S.hello.can === 2) Proto.alarms(t.alarmBytes).forEach(function (a) { var d = document.createElement('div'); d.className = 'alarm'; d.textContent = a; $('alarms').appendChild(d); });
  $('pw').hidden = !(S.conn === 'on' && !S.logged && S.asked);
  var ok = S.conn === 'on' && S.logged && !stale, ctl = ok && unlocked && s.maxV != null;
  $('locked').hidden = unlocked; $('unlock').disabled = !(ok && s.maxV != null && t.outV != null);
  var isOff = s.power === 0; $('out').textContent = isOff ? 'Turn output on' : 'Turn output off'; $('out').className = isOff ? 'wide' : 'wide stop'; $('out').disabled = isOff ? !ctl : !(S.conn === 'on' && S.logged);
  $('bV').disabled = $('bA').disabled = !(ok && s.maxV != null);
  $('edit').textContent = S.edit ? 'Done' : 'Edit'; $('edit').disabled = !ctl; if (!ctl) S.edit = false;
  $('phint').textContent = S.edit ? 'Tap a preset to change its name or values.' : 'Tap a preset to use it.';
  var sv = S.ps && S.ps.saved;
  [].forEach.call($('presets').children, function (b, i) { var x = sv && sv[i]; b.children[0].textContent = x ? x[2] : ''; b.children[1].textContent = x ? n(x[0]) + ' V' : '–'; b.children[2].textContent = x ? n(x[1]) + ' A' : ''; b.className = (s.preset === i + 1 ? 'sel' : '') + (S.edit ? ' edit' : ''); b.disabled = !ctl || !x; });
  var sp = sv && sv[s.preset - 1], df = ctl && !S.pend && !S.edit && sp && p && !same(sp, p); $('diff').hidden = !df;
  if (df) $('difft').textContent = 'The charger is set to ' + n(p[0]) + ' V, ' + n(p[1]) + ' A. ' + (sp[2] || 'Preset ' + s.preset) + ' is still ' + n(sp[0]) + ' V, ' + n(sp[1]) + ' A.';
  ROWS.forEach(function (r, i) { r.el.textContent = r[1](s); r.btn.disabled = i > 0 && !ctl; });
  $('info').textContent = S.hello ? 'Firmware ' + S.hello.fw.toFixed(2) + ', ID ' + S.hello.id + (t.whTotal != null ? '. In total ' + n(t.whTotal / 1000, 2) + ' kWh in ' + Math.floor(t.timeTotal / 3600) + ' hours' : '') + (s.maxV != null ? '. Range ' + s.minV + ' to ' + s.maxV + ' V' : '') : '';
}
// Watchdog, every 2 s: repeat an unanswered login step, then refresh, then reconnect when the charger goes silent.
setInterval(function () {
  if (S.conn === 'on') {
    S.quiet++;
    if (!S.logged && !S.asked && ++S.wait % 2 === 0) { if (!S.hello) send(C.hello()); else login(S.pw || '0000'); }
    if (S.logged && (S.quiet === 5 || (S.set.maxV == null && ++S.wait % 2 === 0))) send(C.refresh());
    if (S.quiet >= 10 && !S.asked) { note('--', 'silent, reconnecting'); S.tries++; if (S.tries > 3) { S.wanted = false; toast('The charger does not respond.'); Native.disconnect(); } else connect(S.addr, S.name); }
  }
  draw();
}, 2000);
(function () { var a = store.get('addr', ''); if (a) { S.tries = 2; connect(a, store.get('name', 'Charger')); } else draw(); })();
