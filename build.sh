#!/usr/bin/env bash
# Builds and signs the APK without Gradle. Result: out/ChargerLink-v<version>.apk
set -e
cd "$(dirname "$0")"; rm -rf out; mkdir -p out/cls
J=/usr/lib/android-sdk/platforms/android-23/android.jar
javac -nowarn -source 8 -target 8 -bootclasspath $J -classpath $J -d out/cls src/app/chargerlink/*.java 2>&1 | grep -v "warning\|JAVA_TOOL\|^Note" || true
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls 2>&1 | grep -v JAVA_TOOL || true
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J -F out/a.apk
python3 - <<'P'
# The old aapt does not know usesPermissionFlags (API 31). maxSdkVersion="65536" is a stand-in:
# swap its resource id, so Android reads it as usesPermissionFlags="neverForLocation" (0x10000).
import zipfile,struct
zi=zipfile.ZipFile('out/a.apk');zo=zipfile.ZipFile('out/b.apk','w')
for e in zi.infolist():
    b=zi.read(e)
    if e.filename=='AndroidManifest.xml':
        o=struct.pack('<I',0x01010271);assert b.count(o)==1;b=b.replace(o,struct.pack('<I',0x01010644))
        old='maxSdkVersion'.encode('utf-16le');assert b.count(old)==1
    c=zipfile.ZIP_STORED if e.filename.endswith(('.arsc','.png')) else zipfile.ZIP_DEFLATED
    zo.writestr(zipfile.ZipInfo(e.filename,(2026,12,31,0,0,0)),b,c)
zo.write('out/classes.dex','classes.dex',zipfile.ZIP_DEFLATED);zo.close()
P
zipalign -f 4 out/b.apk out/c.apk
[ -f key.jks ] || keytool -genkeypair -keystore key.jks -storepass android -alias k -keyalg RSA -keysize 2048 -validity 10000 -dname CN=ChargerLink 2>/dev/null
apksigner sign --ks key.jks --ks-pass pass:android --min-sdk-version 31 --out out/ChargerLink.apk out/c.apk 2>&1 | grep -v JAVA_TOOL || true
apksigner verify -v --min-sdk-version 31 out/ChargerLink.apk 2>&1 | grep -v JAVA_TOOL | head -6
aapt dump permissions out/ChargerLink.apk; V=$(grep -o 'versionName="[^"]*' AndroidManifest.xml | cut -d'"' -f2)
grep -q "VER = '$V'" assets/app.js || { echo "VERSION MISMATCH"; exit 1; }
grep -q 'versionCode="5"' AndroidManifest.xml || { echo "versionCode MUST STAY 5"; exit 1; }
cp out/ChargerLink.apk out/ChargerLink-v$V.apk; ls -la out/ChargerLink-v$V.apk; unzip -l out/ChargerLink.apk
