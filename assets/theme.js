'use strict';
// Colours: the phone's Material You palette when available, otherwise a scheme made from one accent colour.
var Theme = (function () {
  var ACC = [['Blue', '9FC5FF', '2A5EA8'], ['Teal', '7FDBCA', '006B5E'], ['Green', 'A6D88A', '3B6A1F'], ['Lime', 'D5E37A', '5B6300'], ['Amber', 'FFC870', '7D5700'], ['Orange', 'FFB68F', '9A4515'], ['Red', 'FFB3AE', 'AA2E2A'], ['Pink', 'FFAFD3', '9A2F67'], ['Purple', 'D6BBFF', '6A43A8'], ['Grey', 'C7C7CC', '55575C']];
  var g = function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  var s = { mode: g('theme', 'system'), amoled: g('amoled', '0') === '1', dyn: g('dyn', '1') === '1', acc: +g('acc', '0') || 0 }, sys = { dark: true };
  function read(j) { try { sys = JSON.parse(j) || sys; } catch (e) {} }
  function mix(a, b, t) { var o = '#'; for (var i = 0; i < 6; i += 2) { var x = parseInt(a.substr(i, 2), 16), y = parseInt(b.substr(i, 2), 16); o += Math.round(x + (y - x) * t).toString(16).padStart(2, '0'); } return o; }
  function scheme(dark) {
    var p = ACC[s.acc] ? ACC[s.acc][dark ? 1 : 2] : ACC[0][dark ? 1 : 2];
    return dark ? { pri: '#' + p, onp: mix(p, '000000', .75), sec: mix(p, '2A2B30', .75), ons: mix(p, 'FFFFFF', .7), bg: mix('111318', p, .015), c1: mix('1B1D22', p, .025), c2: mix('26282D', p, .03), c3: mix('34363C', p, .04), on: '#E4E2E8', onv: '#C5C6D0', out: '#8F909A', line: '#45464F', err: '#FFB4AB', errc: '#7A1D18', onerrc: '#FFDAD6', inv: '#E4E2E8', oninv: '#2F3036' }
      : { pri: '#' + p, onp: '#FFFFFF', sec: mix(p, 'FFFFFF', .82), ons: mix(p, '000000', .6), bg: mix('FAF9FD', p, .01), c1: mix('EFEFF5', p, .03), c2: mix('E8E8EF', p, .04), c3: mix('DCDDE5', p, .05), on: '#1A1B20', onv: '#44464F', out: '#74777F', line: '#C4C6D0', err: '#BA1A1A', errc: '#FFDAD6', onerrc: '#5E1210', inv: '#2F3036', oninv: '#F1F0F6' };
  }
  function dark() { return s.mode === 'dark' || (s.mode === 'system' && !!sys.dark); }
  function apply() {
    var d = dark(), c = scheme(d), y = s.dyn && sys[d ? 'd' : 'l'];
    if (y) for (var k in y) if (c[k] && /^#[0-9A-Fa-f]{6}$/.test(y[k])) c[k] = y[k];
    if (d && s.amoled) { c.bg = '#000000'; c.c1 = '#111114'; c.c2 = '#17171B'; c.c3 = '#232328'; }
    var r = document.documentElement.style; for (var x in c) r.setProperty('--' + x, c[x]); r.colorScheme = d ? 'dark' : 'light';
    if (window.Native && Native.bars) Native.bars(c.bg, !d);
  }
  function set(k, v) { s[k] = v; try { localStorage.setItem({ mode: 'theme', amoled: 'amoled', dyn: 'dyn', acc: 'acc' }[k], v === true ? '1' : v === false ? '0' : v); } catch (e) {} apply(); }
  if (window.Native && Native.sys) read(Native.sys());
  apply();
  return { s: s, set: set, dark: dark, ACC: ACC, hasDyn: function () { return !!sys.d; }, system: function (j) { read(j); apply(); } };
})();
