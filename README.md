# Charger Link

[![Latest release](https://img.shields.io/github/v/release/sjoerd104/ChargerLink?label=release)](https://github.com/sjoerd104/ChargerLink/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/sjoerd104/ChargerLink/total)](https://github.com/sjoerd104/ChargerLink/releases)
[![Android 12+](https://img.shields.io/badge/Android-12%2B-3DDC84?logo=android&logoColor=white)](#requirements)
[![License: GPL-3.0](https://img.shields.io/github/license/sjoerd104/ChargerLink)](LICENSE)

![Charger Link](docs/images/banner.jpg)

An Android app for the adjustable Bluetooth lithium battery chargers from AliExpress that normally only work
with the "CAN-Control" WeChat mini program, like the **Increase TR72-3500** (20-100 V, 1-40 A, 3500 W).

[The listing I bought mine from](https://www.aliexpress.com/item/1005009668086020.html) says there is no standalone app. Now there is: no WeChat, no account, just Bluetooth.

## Features
- **Live readings**: voltage, current, power, energy, charge, time, temperature and faults
- **Voltage and current**: change them while charging; every change is checked against what the charger reports back
- **Presets**: four, with your own names
- **Output** on and off
- **Settings**: power limit, slow current drop, soft start, auto shutdown
- **Safety**: starts as view only for every charger, and has its own voltage limit that it never goes above
- Connects by itself to the last charger
- Light / dark / AMOLED, Material You or accent colours

No account, no ads, no trackers. The app has no internet permission.

![Screens: search, charge, change voltage, presets, light theme, settings, appearance](docs/images/gallery.png)

Left out on purpose, because a mistake there can do damage: calibration, the power module protocol and
firmware updates. Use the original app for those.

## Safety
**A wrong voltage can overcharge a battery and start a fire.** Always check the voltage on the charger's
own screen, use a battery with a working BMS, and don't leave it charging unattended. The voltage limit
starts at 88.2 V (a full 21s Li-ion pack): set it to match your own battery. This app comes without any
warranty.

## Is this my charger?
It probably is if:
- the settings go through a WeChat mini program called **CAN-Control**
- its Bluetooth name starts with `CAN_`, for example `CAN_100V40A`
- it is a flat metal box (about 305 x 125 x 40 mm) with two fans and a small colour screen on the front

Mine is [this one on AliExpress](https://www.aliexpress.com/item/1005009668086020.html). They are sold under long
names such as "20V - 100V 1A - 40A Lithium ion Lifepo4 Battery Charger Bluetooth Current Voltage Adjustable 48V
60V 67.2V 72V 84V 3500W" or "INCREASE TR72-3500 Lithium Battery Charger Adjustable Current Voltage 20-100V 40A
with Bluetooth".

| Charger | Module | Firmware | Works |
|---|---|---|---|
| Increase TR72-3500, 20-100 V, 1-40 A, 3500 W | ICR | 5.50 | Yes |
| Other versions, such as 40-120 V 30 A | | | Not tested |

Sellers can use other electronics under the same name, so check the first two points before you buy one for
this app. Does yours work, or not? Please open an [issue](../../issues/new).

## Requirements
- Android 12 or newer, no root needed
- Only the "Nearby devices" permission

## Download
Get the latest APK from [Releases](../../releases), or add it to
[Obtainium](https://github.com/ImranR98/Obtainium) in one tap to get updates:

[![Add to Obtainium](https://img.shields.io/badge/Obtainium-Add%20Charger%20Link-6750A4)](https://apps.obtainium.imranr.dev/redirect.html?r=obtainium%3A%2F%2Fadd%2Fhttps%3A%2F%2Fgithub.com%2Fsjoerd104%2FChargerLink)

You can install any version over any other, so going back to an older one works too.

Release APKs are signed with this certificate (SHA-256), so you can check that an APK is the real one:
```
17:E7:5B:99:5F:CE:90:86:08:61:45:B1:58:E9:33:E5:82:6F:7F:5B:5B:4B:36:AA:A3:82:CD:B6:12:60:4A:8B
```

## First use
1. Close WeChat, so both apps don't control the charger at once.
2. Tap **Search for charger** and pick the one that starts with `CAN_`.
3. If the readings match the charger's own screen, tap **Turn on controls**.

The Bluetooth password is `0000` from the factory.

## Reporting a problem
Open an [issue](../../issues/new) with your phone, your charger, what you did and what happened. A log helps:
Settings > Share log. It leaves out passwords, but it does contain your charger's ID.

## How it works
The charger's control board uses Bluetooth LE service `FFF0`: write to `FFF2`, notifications on `FFF1`.
All messages are plain bytes; [`assets/protocol.js`](assets/protocol.js) has the ones this app uses. The
screens are a local web page in a WebView, with a small Java part for Bluetooth.

## Building
On Debian or Ubuntu:
```
sudo apt install default-jdk aapt apksigner zipalign dalvik-exchange libandroid-23-java python3
./build.sh
```
The APK ends up in `out/`. Without a `key.jks`, the script makes a new key, so your own build can't be
installed over a release.

## Not affiliated
This is an unofficial app, made to work with a charger I own. It isn't connected to the makers of
CAN-Control, the chargers or WeChat, and shares no code with their app.

## License
GPL-3.0-or-later. See [LICENSE](LICENSE).
