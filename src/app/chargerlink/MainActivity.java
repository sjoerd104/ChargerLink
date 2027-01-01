package app.chargerlink;

import android.app.Activity;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.drawable.ColorDrawable;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import java.util.*;
import org.json.JSONObject;

/** WebView screen plus a small Bluetooth LE bridge. Has no internet permission. */
public class MainActivity extends Activity {
  static final String[] PERMS = {"android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"};
  static UUID u(String s) { return UUID.fromString("0000" + s + "-0000-1000-8000-00805f9b34fb"); }
  static final UUID SERVICE = u("fff0"), NOTIFY = u("fff1"), WRITE = u("fff2"), CCCD = u("2902");

  final Handler ui = new Handler(Looper.getMainLooper());
  final ArrayDeque<byte[]> queue = new ArrayDeque<byte[]>();
  WebView web; BluetoothAdapter adapter; BluetoothLeScanner scanner; BluetoothGatt gatt; BluetoothGattCharacteristic tx;
  boolean busy, scanning, ready, discovering;
  int lookups, offTries;
  byte[] sending;
  static final byte[] OFF = {(byte) 0xA6, 0};

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    // The last used background, so the app opens in its own colour instead of flashing.
    SharedPreferences sp = getSharedPreferences("ui", MODE_PRIVATE); int bg = sp.getInt("bg", Color.rgb(17, 19, 24));
    BluetoothManager m = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
    adapter = m == null ? null : m.getAdapter();
    web = new WebView(this); web.setVerticalScrollBarEnabled(false); paint(bg, sp.getBoolean("light", false));
    web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true); web.getSettings().setAllowFileAccess(false); web.getSettings().setAllowContentAccess(false);
    web.getSettings().setTextZoom(100);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return true; }
    });
    web.addJavascriptInterface(new Bridge(), "Native");
    setContentView(web);
    web.loadUrl("file:///android_asset/index.html");
  }
  void paint(int bg, boolean light) {
    getWindow().setStatusBarColor(bg); getWindow().setNavigationBarColor(bg); getWindow().setBackgroundDrawable(new ColorDrawable(bg)); web.setBackgroundColor(bg);
    web.setSystemUiVisibility(light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* light navigation bar */ : 0);
  }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); emit("theme", palette(), ""); }
  /** The phone's Material You colours (Android 14 and later) and whether dark mode is on. */
  static final String[][] ROLES = {{"pri", "primary"}, {"onp", "on_primary"}, {"sec", "secondary_container"}, {"ons", "on_secondary_container"}, {"bg", "surface"}, {"c1", "surface_container"}, {"c2", "surface_container_high"}, {"c3", "surface_container_highest"}, {"on", "on_surface"}, {"onv", "on_surface_variant"}, {"out", "outline"}, {"line", "outline_variant"}, {"err", "error"}, {"errc", "error_container"}, {"onerrc", "on_error_container"}};
  String palette() {
    JSONObject o = new JSONObject();
    try {
      Resources r = getResources(); o.put("dark", (r.getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
      for (String m : new String[]{"dark", "light"}) {
        JSONObject c = new JSONObject();
        for (String[] x : ROLES) {
          int id = r.getIdentifier("system_" + x[1] + "_" + m, "color", "android");
          if (id == 0) { c = null; break; }
          c.put(x[0], String.format("#%06X", r.getColor(id, null) & 0xFFFFFF));
        }
        if (c != null) o.put(m.substring(0, 1), c);
      }
    } catch (Exception e) { }
    return o.toString();
  }
  @Override public void onBackPressed() {
    web.evaluateJavascript("window.onBack?window.onBack():false", new ValueCallback<String>() {
      @Override public void onReceiveValue(String r) { if (!"true".equals(r)) moveTaskToBack(true); }
    });
  }
  @Override protected void onStop() { super.onStop(); stopScan(); }
  @Override protected void onDestroy() { stopScan(); close(); ui.removeCallbacksAndMessages(null); setContentView(new View(this)); web.destroy(); web = null; super.onDestroy(); }
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { emit("perm", allowed() ? "ok" : "denied", ""); }

  boolean allowed() { for (String p : PERMS) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false; return true; }
  void emit(final String type, final String a, final String b) {
    ui.post(new Runnable() { public void run() {
      if (web != null) web.evaluateJavascript("window.onNative&&onNative(" + JSONObject.quote(type) + "," + JSONObject.quote(a) + "," + JSONObject.quote(b) + ")", null);
    }});
  }
  boolean usable() {
    if (!allowed()) { requestPermissions(PERMS, 1); return false; }
    if (adapter == null || !adapter.isEnabled()) { emit("error", "Bluetooth is off. Turn it on and try again.", ""); return false; }
    return true;
  }

  final ScanCallback scanCb = new ScanCallback() {
    @Override public void onScanResult(int t, ScanResult r) {
      ScanRecord rec = r.getScanRecord(); String n = rec == null ? null : rec.getDeviceName();
      if (n == null) try { n = r.getDevice().getName(); } catch (SecurityException e) { }
      if (n != null && n.length() > 0) emit("found", r.getDevice().getAddress() + "|" + r.getRssi(), n);
    }
    @Override public void onScanFailed(int c) { scanning = false; emit("error", "Scan failed (code " + c + "). Wait a few seconds and try again.", ""); emit("scan", "off", ""); }
  };
  final Runnable scanEnd = new Runnable() { public void run() { stopScan(); } };
  void stopScan() {
    ui.removeCallbacks(scanEnd);
    if (scanning) { scanning = false; try { scanner.stopScan(scanCb); } catch (RuntimeException e) { } emit("scan", "off", ""); }
  }

  void close() {
    ui.removeCallbacks(connectTimeout); ui.removeCallbacks(writeTimeout); ui.removeCallbacks(pump); ui.removeCallbacks(lookup);
    queue.clear(); sending = null; offTries = 0; busy = false; lookups = 0; ready = false; discovering = false; tx = null;
    BluetoothGatt g = gatt; gatt = null;
    if (g != null) { try { g.disconnect(); } catch (RuntimeException e) { } try { g.close(); } catch (RuntimeException e) { } }
  }
  void lost(String why) { if (gatt == null) return; close(); emit("state", "disconnected", why); }
  final Runnable connectTimeout = new Runnable() { public void run() { if (!ready) lost("No answer from the charger. Is it on, and is WeChat closed?"); } };
  final Runnable writeTimeout = new Runnable() { public void run() { lost("The charger stopped responding."); } };

  /** Asks for the list of services. A first attempt can fail or come back incomplete, so it is tried up to 4 times. */
  final Runnable lookup = new Runnable() { public void run() {
    if (gatt == null || ready || discovering) return;
    lookups++; discovering = true;
    boolean ok; try { ok = gatt.discoverServices(); } catch (RuntimeException e) { ok = false; }
    if (!ok) { discovering = false; retryLookup("Could not read the Bluetooth services."); }
  }};
  void retryLookup(String why) {
    if (lookups >= 4) { lost(why); return; }
    emit("note", "service lookup " + lookups + " failed, retrying", "");
    // Clears Android's cached service list. Hidden method, so a failure here is harmless.
    try { BluetoothGatt.class.getMethod("refresh").invoke(gatt); } catch (Exception e) { }
    ui.removeCallbacks(lookup); ui.postDelayed(lookup, 700);
  }

  final BluetoothGattCallback cb = new BluetoothGattCallback() {
    void on(final BluetoothGatt g, final Runnable r) { ui.post(new Runnable() { public void run() { if (g != gatt) return; try { r.run(); } catch (RuntimeException e) { lost("Bluetooth stopped working."); } } }); }
    @Override public void onConnectionStateChange(final BluetoothGatt g, final int st, final int s) { on(g, new Runnable() { public void run() {
      if (s == BluetoothProfile.STATE_CONNECTED && st == BluetoothGatt.GATT_SUCCESS) {
        // The settings message is about 240 bytes, so a large MTU is needed.
        // Some phones never report the MTU result, so the lookup also starts by itself.
        ui.removeCallbacks(lookup); ui.postDelayed(lookup, g.requestMtu(265) ? 2000 : 300);
      } else if (s == BluetoothProfile.STATE_DISCONNECTED || st != BluetoothGatt.GATT_SUCCESS) lost("Connection lost (code " + st + ").");
    }}); }
    @Override public void onMtuChanged(final BluetoothGatt g, final int mtu, final int st) { on(g, new Runnable() { public void run() { 
      emit("mtu", "" + mtu, "status " + st); if (lookups == 0) { ui.removeCallbacks(lookup); ui.postDelayed(lookup, 200); } }}); }
    @Override public void onServicesDiscovered(final BluetoothGatt g, final int st) { on(g, new Runnable() { public void run() {
      if (!discovering) return; discovering = false;
      BluetoothGattService s = st == BluetoothGatt.GATT_SUCCESS ? g.getService(SERVICE) : null;
      BluetoothGattCharacteristic rx = s == null ? null : s.getCharacteristic(NOTIFY); tx = s == null ? null : s.getCharacteristic(WRITE);
      if (rx == null || tx == null) {
        StringBuilder l = new StringBuilder(); boolean other = false;
        for (BluetoothGattService x : g.getServices()) { String id = x.getUuid().toString().substring(4, 8); l.append(id).append(' '); if (!id.equals("1800") && !id.equals("1801")) other = true; }
        emit("note", "services: " + l + "(status " + st + ")", "");
        // Only call it the wrong device when the lookup itself worked and returned other services.
        retryLookup(st == BluetoothGatt.GATT_SUCCESS && other ? "This device is not a CAN-Control charger." : "Could not read the charger's Bluetooth services. Try again.");
        return;
      }
      int p = tx.getProperties();
      tx.setWriteType((p & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
      if (!g.setCharacteristicNotification(rx, true)) { lost("Could not turn on live data."); return; }
      BluetoothGattDescriptor d = rx.getDescriptor(CCCD);
      if (d == null) { up(); return; }
      d.setValue((rx.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
      if (!g.writeDescriptor(d)) lost("Could not turn on live data.");
    }}); }
    @Override public void onDescriptorWrite(final BluetoothGatt g, BluetoothGattDescriptor d, final int st) { on(g, new Runnable() { public void run() { if (st == BluetoothGatt.GATT_SUCCESS) up(); else lost("Could not turn on live data (code " + st + ")."); }}); }
    @Override public void onCharacteristicChanged(final BluetoothGatt g, BluetoothGattCharacteristic c) {
      byte[] v = c.getValue(); if (v == null) return;
      StringBuilder s = new StringBuilder(v.length * 2); for (byte x : v) s.append(String.format("%02X", x & 255));
      final String hex = s.toString(); on(g, new Runnable() { public void run() { emit("rx", hex, ""); }});
    }
    @Override public void onCharacteristicWrite(final BluetoothGatt g, BluetoothGattCharacteristic c, final int st) { on(g, new Runnable() { public void run() {
      ui.removeCallbacks(writeTimeout); busy = false;
      if (st != BluetoothGatt.GATT_SUCCESS) failed("The charger refused a message (code " + st + ")."); else if (isOff(sending)) offTries = 0;
      ui.removeCallbacks(pump); ui.postDelayed(pump, 100);
    }}); }
  };
  void up() { ready = true; ui.removeCallbacks(connectTimeout); emit("state", "connected", ""); }
  final Runnable pump = new Runnable() { public void run() {
    if (busy || !ready || gatt == null || tx == null || queue.isEmpty()) return;
    sending = queue.poll();
    try { tx.setValue(sending); busy = gatt.writeCharacteristic(tx); } catch (RuntimeException e) { busy = false; }
    if (busy) ui.postDelayed(writeTimeout, 4000);
    else { failed("The message was not sent."); ui.removeCallbacks(pump); ui.postDelayed(pump, 200); }
  }};
  static boolean isOff(byte[] v) { return Arrays.equals(v, OFF); }
  /** Drops everything that still waits, except output off: that one is tried again. */
  void failed(String why) {
    boolean off = isOff(sending); for (byte[] v : queue) off |= isOff(v);
    queue.clear(); if (off && ++offTries <= 5) queueOff(); emit("sendfail", why, "");
  }
  void queueOff() { queue.add(OFF); queue.add(new byte[]{(byte) 0xFF, 0x10}); queue.add(new byte[]{(byte) 0xFF}); }

  final class Bridge {
    @JavascriptInterface public String sys() { return palette(); }
    @JavascriptInterface public void bars(final String hex, final boolean light) { ui.post(new Runnable() { public void run() {
      if (web == null) return;
      int c; try { c = Color.parseColor(hex); } catch (RuntimeException e) { return; }
      paint(c, light); getSharedPreferences("ui", MODE_PRIVATE).edit().putInt("bg", c).putBoolean("light", light).apply();
    }}); }
    /** Opens the project page in the browser. Only this app's own page is allowed. */
    @JavascriptInterface public void open(final String url) { ui.post(new Runnable() { public void run() {
      if (!"https://github.com/sjoerd104/ChargerLink".equals(url)) return;
      try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))); } catch (RuntimeException e) { }
    }}); }
    @JavascriptInterface public void haptic(final String k) { ui.post(new Runnable() { public void run() {
      if (web != null) web.performHapticFeedback("ok".equals(k) ? 16 : "no".equals(k) ? 17 : 4); // confirm, reject, clock tick
    }}); }
    @JavascriptInterface public void scan() { ui.post(new Runnable() { public void run() {
      if (scanning || !usable()) return;
      scanner = adapter.getBluetoothLeScanner(); if (scanner == null) return;
      scanning = true; emit("scan", "on", "");
      try { scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanCb); }
      catch (RuntimeException e) { scanning = false; emit("scan", "off", ""); emit("error", "Could not search. Is Bluetooth on?", ""); return; }
      ui.postDelayed(scanEnd, 15000);
    }}); }
    @JavascriptInterface public void connect(final String addr) { ui.post(new Runnable() { public void run() {
      if (!usable()) { emit("state", "disconnected", ""); return; }
      stopScan(); close();
      try { gatt = adapter.getRemoteDevice(addr).connectGatt(MainActivity.this, false, cb, BluetoothDevice.TRANSPORT_LE); }
      catch (RuntimeException e) { emit("state", "disconnected", "Could not connect."); return; }
      if (gatt == null) { emit("state", "disconnected", "Could not connect."); return; }
      ui.postDelayed(connectTimeout, 20000);
    }}); }
    @JavascriptInterface public void disconnect() { ui.post(new Runnable() { public void run() { close(); emit("state", "disconnected", ""); }}); }
    @JavascriptInterface public void send(final String hex) { ui.post(new Runnable() { public void run() {
      if (!ready || hex == null || hex.length() < 2 || hex.length() % 2 != 0) return;
      byte[] v = new byte[hex.length() / 2]; for (int i = 0; i < v.length; i++) v[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
      queue.add(v); ui.removeCallbacks(pump); ui.postDelayed(pump, 100);
    }}); }
    /** Output off: replaces everything that still waits. */
    @JavascriptInterface public void stop() { ui.post(new Runnable() { public void run() {
      if (!ready) return; queue.clear(); offTries = 0; queueOff(); ui.removeCallbacks(pump); ui.post(pump);
    }}); }
    @JavascriptInterface public void share(final String text) { ui.post(new Runnable() { public void run() {
      Intent i = new Intent(Intent.ACTION_SEND); i.setType("text/plain"); i.putExtra(Intent.EXTRA_TEXT, text);
      startActivity(Intent.createChooser(i, "Share log"));
    }}); }
    @JavascriptInterface public void keepOn(final boolean on) { ui.post(new Runnable() { public void run() {
      if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }}); }
  }
}
