// CAN-Control Bluetooth protocol. Pure functions, no I/O.
(function (root) {
  'use strict';
  var hx = function (n, w) { return Math.floor(n).toString(16).padStart(w, '0').toUpperCase(); };
  var ascii = function (s) { var o = ''; for (var i = 0; i < s.length; i++) o += hx(s.charCodeAt(i) & 255, 2); return o; };
  // Values are sent as value x 100 in a big-endian 32-bit integer.
  var v32 = function (n) { return (Math.round(100 * n) >>> 0).toString(16).padStart(8, '0').toUpperCase(); };
  var bytes = function (h) { var a = new Uint8Array(h.length >> 1); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };

  var STATE = {0:'Waiting for battery',1:'Charging',2:'Charging, second stage',3:'Charging complete',4:'Charger off',5:'Precharging',40:'Timer waiting',43:'Complete, charger off',44:'Output over-temperature',45:'Input over-temperature',50:'Stopped',51:'Charging error',54:'Waiting for set voltage',55:'Ready',56:'Charging',57:'Charging complete',58:'Over-temperature shutdown',59:'Insulation test',60:'Voltage simulation error'};
  // Fault bits for the ICR (Increase) module: [byte, mask, text]. Byte order confirmed on a real charger: byte 1 holds
  // module off (1) and constant current (4), byte 0 holds set to off (4). Those three are status, not faults.
  var ICR = [[1,64,'Output over-voltage'],[1,32,'Input under-voltage'],[1,16,'Input over-voltage'],[1,8,'Fan fault'],[1,2,'Module fault'],[0,2,'Over-temperature'],[0,1,'Over-current']];

  function telemetry(d, off) {
    var dv = new DataView(d.buffer, d.byteOffset, d.byteLength), p = off;
    var f = function () { var x = dv.getFloat32(p, true); p += 4; return isFinite(x) ? x : null; }; // null: not a valid reading, which is not the same as 0
    var t = { state: d[1], online: d[3], timer: d[10] | (d[11] << 8) };
    ['outV','outA','outW','outT','inV','inA','inW','inT','ah','wh','ahTotal','whTotal','time','timeTotal','offIn','soc'].forEach(function (k) { t[k] = f(); });
    t.alarmBytes = [d[23], d[24]];
    return t;
  }

  function settings(d, at) {
    var dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    var f = function (o) { return r2(dv.getFloat32(at + o, true)); };
    var s = { loggedIn: d[1] !== 0, power: d[2], can: d[4], softStart: d[15], slowDrop: d[17], preset: d[31], authorised: d[35], lock: d[36], presets: [] };
    for (var i = 0; i < 4; i++) s.presets.push([f(i * 8), f(i * 8 + 4)]);
    s.stage2V = f(32); s.stage2A = f(36); s.sysW = f(40); s.limitW = f(44);
    s.minA = f(64); s.maxA = f(68); s.minV = f(72); s.maxV = f(76);
    s.offDelay = f(104); s.offA = f(108);
    return s;
  }

  // Returns {type, ...} or null when the frame is not one we use.
  function parse(hex) {
    var h = hex.toUpperCase(), d = bytes(h), t = h.substr(0, 2);
    var i32 = function (o) { return ((d[o] << 24) | (d[o+1] << 16) | (d[o+2] << 8) | d[o+3]) / 100; };
    if (h.length < 4) return null;
    if (t === 'EE' || t === 'FE') {
      if (d.length < 10) return null;
      return { type: 'hello', kind: t, id: h.substr(2, 12), can: d[7], fw: ((d[8] << 8) | d[9]) / 100 };
    }
    if (t === 'A0') return { type: 'login', ok: d[1] === 1 };
    if (t === 'FA' && d.length >= 25) { // short, fast update
      var q = new DataView(d.buffer, d.byteOffset, d.byteLength), g = function (o) { var x = q.getFloat32(o, true); return isFinite(x) ? x : null; };
      return { type: 'tele', data: { outV: g(1), outA: g(5), outW: g(9), inV: g(13), inA: g(17), inW: g(21) } };
    }
    if (t === 'FB' && d.length >= 95) return { type: 'tele', data: telemetry(d, 31) };
    if (t === 'FD' && d.length >= 104) return { type: 'tele', data: telemetry(d, 40) };
    if (t === 'FF' && d.length >= 163) return { type: 'settings', full: true, data: settings(d, 51) };
    if (t === 'FC' && d.length >= 168) return { type: 'settings', full: true, data: settings(d, 56) };
    if (d.length < 20) return null;
    switch (t) {
      case '01': return { type: 'tele', data: { outV: i32(1), outA: i32(5), outW: i32(9), outT: i32(13), state: d[17], online: d[19] } };
      case '02': return { type: 'tele', data: { inV: i32(1), inA: i32(5), inW: i32(9), inT: i32(13) } };
      case '03': return { type: 'tele', data: { ah: i32(1), wh: i32(5), ahTotal: i32(9), whTotal: i32(13) } };
      case '04': return { type: 'tele', data: { time: i32(1), timeTotal: i32(5), offIn: i32(9), soc: i32(13), timer: d[17] | (d[18] << 8) } };
      case '10': return { type: 'settings', data: { p1: [i32(1), i32(5)], p2: [i32(9), i32(13)], preset: d[17], power: d[18] } };
      case '11': return { type: 'settings', data: { p3: [i32(1), i32(5)], p4: [i32(9), i32(13)] } };
      case '12': return { type: 'settings', data: { stage2V: i32(1), stage2A: i32(5), sysW: i32(9), limitW: i32(13) } };
      case '14': return { type: 'settings', data: { minA: i32(1), maxA: i32(5), minV: i32(9), maxV: i32(13) } };
      case '15': return { type: 'settings', data: { softStart: d[17], slowDrop: d[19] } };
      case '16': return { type: 'settings', data: { offDelay: i32(9), offA: i32(13) } };
    }
    return null;
  }

  var cmd = {
    hello: function () { return ['A0EE', 'EE']; },
    login: function (kind, pw) { return [(kind === 'EE' ? 'A0' : 'FF') + ascii(pw)]; },
    refresh: function () { return ['FF']; },
    preset: function (k, v, a) { return ['A80' + k + v32(v) + v32(a), k <= 2 ? 'FF10' : 'FF11', 'FF']; },
    power: function (on) { return ['A6' + (on ? '01' : '00'), 'FF10']; },
    limitW: function (w) { return ['F84D' + v32(w), 'FF']; },
    slowDrop: function (on) { return ['F972' + (on ? '01' : '00'), 'FF15']; },
    softStart: function (s) { return ['F961' + hx(s, 2), 'FF15']; },
    offDelay: function (m) { return ['F859' + v32(m), 'FF16']; },
    offA: function (a) { return ['F8F0' + v32(a), 'FF16']; }
  };

  // The limits the charger reports must make sense before they are used to check anything.
  function limitsOk(s) { return [s.minV, s.maxV, s.minA, s.maxA].every(function (x) { return typeof x === 'number' && isFinite(x) && x >= 0; }) && s.minV < s.maxV && s.minA < s.maxA; }
  // Exact comparison in hundredths, the unit in which values are sent.
  function eq(a, b) { return a != null && b != null && isFinite(a) && isFinite(b) && Math.round(a * 100) === Math.round(b * 100); }
  // Every voltage/current change passes through here. Returns an error text or ''.
  function checkVA(v, a, s, cap) {
    if (!isFinite(v) || !isFinite(a)) return 'Enter a number for both values.';
    if (!s || !limitsOk(s)) return 'The charger limits are not loaded yet. Try again in a moment.';
    if (!(cap > 0)) return 'Set your own voltage limit under Settings first.';
    if (v > cap + 1e-6) return 'Above your own limit of ' + cap + ' V. You can change it under Settings.';
    if (!(v >= s.minV && v <= s.maxV)) return 'The charger accepts ' + s.minV + ' to ' + s.maxV + ' V.';
    if (!(a >= s.minA && a <= s.maxA)) return 'The charger accepts ' + s.minA + ' to ' + s.maxA + ' A.';
    return '';
  }
  function alarms(b) { return ICR.filter(function (r) { return b && (b[r[0]] & r[1]); }).map(function (r) { return r[2]; }); }

  root.Proto = { parse: parse, cmd: cmd, checkVA: checkVA, limitsOk: limitsOk, eq: eq, alarms: alarms, STATE: STATE, v32: v32, bytes: bytes };
  if (typeof module !== 'undefined') module.exports = root.Proto;
})(typeof window !== 'undefined' ? window : globalThis);
