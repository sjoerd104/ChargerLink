'use strict';
var $ = function (id) { return document.getElementById(id); }, C = Proto.cmd;
var store = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
var S = { conn: 'off', addr: '', name: '', hello: null, logged: false, tele: {}, set: {}, devs: {}, wanted: false, tries: 0, last: 0, rx: 0, pend: null };
var unlocked = store.get('unlocked', '0') === '1', cap = parseFloat(store.get('cap', '88.2')) || 88.2, log = [];

function note(dir, h) {
  // Passwords and WiFi details stay out of the log.
  if (dir === 'rx' && h.substr(0, 2) === 'FE') h = h.substr(0, 20) + '...(hidden)';
  if (dir === 'rx' && /^2[0-4]/.test(h)) h = h.substr(0, 2) + '...(hidden)';
  log.push(new Date().toTimeString().substr(0, 8) + ' ' + dir + ' ' + h); if (log.length > 600) log.splice(0, 100);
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
  var ins = (o.fields || []).map(function (f) { var l = document.createElement('label'), i = document.createElement('input'); l.textContent = f.label; i.value = f.value == null ? '' : f.value; if (f.type === 'password') i.type = 'password'; else i.inputMode = 'decimal'; l.appendChild(i); $('df').appendChild(l); return i; });
  $('dok').onclick = function (e) { e.preventDefault(); var er = o.ok(ins.map(function (i) { return i.value; })); if (er) $('de').textContent = er; else if (!o.chain) $('dlg').close(); };
  if (!$('dlg').open) $('dlg').showModal();
}
$('dc').onclick = function () { $('dlg').close(); };
window.onBack = function () { if ($('dlg').open) { $('dlg').close(); return true; } return false; };

function connect(addr, name) {
  S.addr = addr; S.name = name; S.wanted = true; S.conn = 'connecting'; S.hello = null; S.logged = false; S.tele = {}; S.set = {}; S.rx = 0; S.pend = null;
  store.set('addr', addr); store.set('name', name); draw(); Native.connect(addr);
}
window.onNative = function (type, a, b) {
  if (type === 'rx') return rx(a);
  if (type === 'found') { var p = a.split('|'); S.devs[p[0]] = { name: b, rssi: +p[1] }; return drawList(); }
  if (type === 'scan') { $('scan').textContent = a === 'on' ? 'Searching…' : 'Search again'; $('scan').disabled = a === 'on'; if (a === 'off' && !Object.keys(S.devs).length) $('findmsg').textContent = 'Nothing found. Check that the charger is on, WeChat is closed, and you are close to it.'; return; }
  if (type === 'perm') { if (a === 'ok') { if (S.addr && S.wanted) connect(S.addr, S.name); else Native.scan(); } else { S.wanted = false; toast('Allow "Nearby devices" in Android settings to use Bluetooth.'); } return; }
  if (type === 'error') { note('--', a); return toast(a); }
  if (type === 'mtu') return note('--', 'mtu ' + a);
  if (type === 'state') {
    note('--', a + ' ' + b); $('dlg').open && $('dlg').close();
    if (a === 'connected') { S.conn = 'on'; S.tries = 0; S.last = Date.now(); Native.keepOn(true); send(C.hello()); }
    else {
      S.conn = 'off'; S.logged = false; S.pend = null; Native.keepOn(false); if (b) toast(b);
      if (S.wanted && S.tries < 3 && b && !/not a CAN/.test(b)) { S.tries++; S.conn = 'connecting'; setTimeout(function () { if (S.wanted && S.conn === 'connecting') connect(S.addr, S.name); }, 2000); } else S.wanted = false;
    }
    draw();
  }
};

function login(pw) { S.pw = pw; send(C.login(S.hello.kind, pw), true); }
function askPw() { ask({ title: 'Bluetooth password', text: 'The charger did not accept the saved password. The factory default is 0000.', fields: [{ label: 'Password', type: 'password' }], yes: 'Log in', ok: function (v) { if (!v[0]) return 'Enter the password.'; login(v[0]); } }); }
function loggedIn() { if (!S.logged) { S.logged = true; store.set('pw' + S.hello.id, S.pw); if (S.set.maxV == null) send(C.refresh()); } }

function rx(h) {
  note('rx', h); S.last = Date.now(); S.rx++;
  var m; try { m = Proto.parse(h); } catch (e) { note('--', 'parse error ' + e.message); return; }
  if (!m) return;
  if (m.type === 'hello') { var first = !S.hello; S.hello = m; if (first && !S.logged) login(store.get('pw' + m.id, '0000')); }
  else if (m.type === 'login') { if (m.ok) loggedIn(); else askPw(); }
  else if (m.type === 'tele') Object.assign(S.tele, m.data);
  else if (m.type === 'settings') {
    var d = m.data; if (!S.set.presets) S.set.presets = [];
    if (m.full) { Object.assign(S.set, d); if (S.hello) { if (d.loggedIn) loggedIn(); else if (!S.logged && !$('dlg').open) askPw(); } }
    else ['p1', 'p2', 'p3', 'p4'].forEach(function (k, i) { if (d[k]) S.set.presets[i] = d[k]; delete d[k]; }), Object.assign(S.set, d);
    if (S.pend && S.pend.test(S.set)) { toast(S.pend.done); clearTimeout(S.pend.t); S.pend = null; }
  }
  draw();
}

// Send a change, then only report success once the charger reports the new value back.
function change(list, test, done) {
  if (S.conn !== 'on' || !S.logged) return toast('Not connected.');
  if (S.pend) clearTimeout(S.pend.t);
  var p = S.pend = { done: done, test: test }; send(list);
  p.t = setTimeout(function () { if (S.pend === p) { S.pend = null; send(C.refresh()); toast('Not confirmed by the charger. Check its screen.'); } }, 4000);
}
var near = function (a, b) { return a != null && Math.abs(a - b) < 0.011; };
function isOn() { return S.tele.state === 1 || S.tele.state === 2 || S.tele.state === 5; }

function applyVA(k, v, a) {
  var e = Proto.checkVA(v, a, S.set, cap); if (e) return e;
  ask({ title: 'Set ' + n(v) + ' V, ' + n(a) + ' A?', chain: false, yes: 'Set', text: 'This becomes the active preset. The voltage must match the battery that is connected.' + (isOn() ? ' It is charging now, at ' + n(S.tele.outV) + ' V.' : ''),
    ok: function () { var er = Proto.checkVA(v, a, S.set, cap); if (er) return er; change(C.preset(k, v, a), function (s) { var p = s.presets[k - 1]; return s.preset === k && p && near(p[0], v) && near(p[1], a); }, 'Set to ' + n(v) + ' V, ' + n(a) + ' A.'); } });
}
$('edit').onclick = function () {
  var k = S.set.preset, p = S.set.presets && S.set.presets[k - 1]; if (!p) return toast('Settings are not loaded yet.');
  ask({ title: 'Preset ' + k, chain: true, yes: 'Next', fields: [{ label: 'Voltage (V)', value: p[0] }, { label: 'Current (A)', value: p[1] }], ok: function (v) { return applyVA(k, num(v[0]), num(v[1])); } });
};
$('off').onclick = function () { change(C.power(false), function (s) { return s.power === 0; }, 'Output is off.'); };
$('on').onclick = function () { ask({ title: 'Turn output on?', text: 'Active preset: ' + $('setV').textContent + ', ' + $('setA').textContent + '.', yes: 'Turn on', ok: function () { change(C.power(true), function (s) { return s.power === 1; }, 'Output is on.'); } }); };
$('unlock').onclick = function () { ask({ title: 'Turn on controls?', text: 'Do this only if the voltage, current and presets here match the charger\'s screen.', yes: 'They match', ok: function () { unlocked = true; store.set('unlocked', '1'); draw(); } }); };
$('scan').onclick = function () { S.devs = {}; drawList(); Native.scan(); };
$('disc').onclick = function () { S.wanted = false; Native.disconnect(); };
$('share').onclick = function () { Native.share('Charger Link 1.0, firmware ' + (S.hello ? S.hello.fw : '?') + '\n' + (log.join('\n') || 'empty')); };

function askNum(title, text, val, lo, hi, go) { ask({ title: title, text: text + ' Range: ' + lo + ' to ' + hi + '.', fields: [{ label: 'Value', value: val }], yes: 'Set', ok: function (v) { var x = num(v[0]); if (!(x >= lo && x <= hi)) return 'Enter a value from ' + lo + ' to ' + hi + '.'; go(x); } }); }
var ROWS = [
  ['My voltage limit', function () { return n(cap, 1) + ' V'; }, function () { askNum('My voltage limit', 'This app refuses to set anything higher. For a 21s Li-ion pack, full is 88.2 V.', cap, 20, 100, function (x) { cap = x; store.set('cap', x); draw(); }); }],
  ['Charging power limit', function (s) { return n(s.limitW, 0) + ' W'; }, function (s) { askNum('Charging power limit', 'In watts.', s.limitW, 300, s.sysW || 3500, function (x) { change(C.limitW(x), function (q) { return near(q.limitW, x); }, 'Power limit set.'); }); }],
  ['Slow current drop', function (s) { return s.slowDrop ? 'On' : 'Off'; }, function (s) { var v = s.slowDrop ? 0 : 1; change(C.slowDrop(v), function (q) { return q.slowDrop === v; }, 'Slow current drop is ' + (v ? 'on.' : 'off.')); }],
  ['Soft start', function (s) { return s.softStart ? s.softStart + ' s' : 'Off'; }, function (s) { askNum('Soft start', 'Seconds, or 0 for off. The original app uses 5 to 20.', s.softStart, 0, 20, function (x) { x = Math.round(x); change(C.softStart(x), function (q) { return q.softStart === x; }, 'Soft start set.'); }); }],
  ['Shutdown delay', function (s) { return s.offDelay ? n(s.offDelay, 0) + ' min' : 'Off'; }, function (s) { askNum('Shutdown delay', 'Minutes before the charger shuts down once the current is low, or 0 for off.', s.offDelay, 0, 600, function (x) { change(C.offDelay(x), function (q) { return near(q.offDelay, x); }, 'Shutdown delay set.'); }); }],
  ['Shutdown current', function (s) { return n(s.offA) + ' A'; }, function (s) { askNum('Shutdown current', 'In amps.', s.offA, 0, 10, function (x) { change(C.offA(x), function (q) { return near(q.offA, x); }, 'Shutdown current set.'); }); }]
];
ROWS.forEach(function (r) { var b = document.createElement('button'), s = document.createElement('span'), e = document.createElement('em'); b.className = 'set'; s.textContent = r[0]; b.appendChild(s); b.appendChild(e); b.onclick = function () { r[2](S.set); }; r.el = e; r.btn = b; $('sets').appendChild(b); });
[1, 2, 3, 4].forEach(function (k) { var b = document.createElement('button'), v = document.createElement('b'), a = document.createElement('span'); a.className = 'mut'; b.appendChild(v); b.appendChild(a); b.onclick = function () { var p = S.set.presets[k - 1]; if (S.set.preset === k) return $('edit').onclick(); var e = applyVA(k, p[0], p[1]); if (e) toast(e); }; $('presets').appendChild(b); });
var VALS = [['Power', function (t) { return n(t.outW, 0) + ' W'; }], ['Mains', function (t) { return n(t.inV, 0) + ' V'; }], ['Charged', function (t) { return n(t.wh, 1) + ' Wh'; }], ['Mains power', function (t) { return n(t.inW, 0) + ' W'; }], ['Capacity', function (t) { return n(t.ah) + ' Ah'; }], ['Efficiency', function (t) { return t.inW > 20 && t.outW > 0 && t.outW < t.inW ? n(100 * t.outW / t.inW, 1) + '%' : '–'; }], ['Time', function (t) { return t.time == null ? '–' : hms(t.time); }], ['Temperature', function (t) { return n(Math.max(t.outT == null ? -99 : t.outT, t.inT == null ? -99 : t.inT) > -99 ? Math.max(t.outT || 0, t.inT || 0) : null, 1) + ' °C'; }]];
VALS.forEach(function (v) { var d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = v[0]; d.appendChild(a); d.appendChild(b); v.el = b; $('vals').appendChild(d); });

function drawList() {
  var l = $('list'); l.textContent = '';
  Object.keys(S.devs).sort(function (a, b) { return S.devs[b].rssi - S.devs[a].rssi; }).forEach(function (a) { var b = document.createElement('button'), s = document.createElement('span'), m = document.createElement('span'); b.className = 'dev'; s.textContent = S.devs[a].name; m.className = 'mut'; m.textContent = S.devs[a].rssi + ' dBm'; b.appendChild(s); b.appendChild(m); b.onclick = function () { S.tries = 0; connect(a, S.devs[a].name); }; l.appendChild(b); });
}
function draw() {
  var on = S.conn !== 'off', t = S.tele, s = S.set, stale = S.conn === 'on' && Date.now() - S.last > 8000;
  $('find').hidden = on; $('live').hidden = !on; $('disc').hidden = !on; $('title').textContent = on ? S.name : 'Charger Link'; if (!on) return;
  $('state').textContent = S.conn === 'connecting' ? 'Connecting…' : stale ? 'No new data' : t.state == null ? (S.logged ? 'Waiting for data…' : 'Logging in…') : s.authorised === 0 ? 'Charger reports: not authorised' : t.online === 0 ? 'No contact with the power module' : Proto.STATE[t.state] || 'State ' + t.state;
  $('live').style.opacity = stale || S.conn !== 'on' ? .5 : 1;
  $('outV').textContent = n(t.outV); $('outA').textContent = n(t.outA);
  var p = s.presets && s.presets[s.preset - 1]; $('setV').textContent = p ? 'Set ' + n(p[0]) + ' V' : ''; $('setA').textContent = p ? 'Set ' + n(p[1]) + ' A' : '';
  var q = Math.max(0, Math.min(100, t.soc || 0)); $('soc').style.width = q + '%'; $('soct').textContent = t.soc == null ? '' : n(q, 0) + '%, estimated by the charger from voltage';
  VALS.forEach(function (v) { v.el.textContent = v[1](t); });
  $('alarms').textContent = ''; if (S.hello && S.hello.can === 2) Proto.alarms(t.alarmBytes).forEach(function (a) { if (!a.fault && a.text === 'Constant current') return; var d = document.createElement('div'); d.className = 'alarm' + (a.fault ? ' f' : ''); d.textContent = a.text; $('alarms').appendChild(d); });
  var ok = S.conn === 'on' && S.logged && !stale, ctl = ok && unlocked && s.maxV != null;
  $('off').disabled = !ok; $('on').disabled = !ctl || s.power === 1; $('off').hidden = s.power === 0; $('locked').hidden = unlocked; $('unlock').disabled = !(ok && s.maxV != null && t.outV != null); $('edit').disabled = !ctl;
  [].forEach.call($('presets').children, function (b, i) { var x = s.presets && s.presets[i]; b.children[0].textContent = x ? n(x[0]) + ' V' : '–'; b.children[1].textContent = x ? n(x[1]) + ' A' : ''; b.className = s.preset === i + 1 ? 'sel' : ''; b.disabled = !ctl || !x; });
  ROWS.forEach(function (r, i) { r.el.textContent = r[1](s); r.btn.disabled = i > 0 && !ctl; });
  $('info').textContent = S.hello ? 'Firmware ' + S.hello.fw.toFixed(2) + ', ID ' + S.hello.id + (s.maxV != null ? ', range ' + s.minV + ' to ' + s.maxV + ' V' : '') : '';
}
setInterval(draw, 2000);
(function () { var a = store.get('addr', ''); if (a) { S.tries = 2; connect(a, store.get('name', 'Charger')); } else draw(); })();
