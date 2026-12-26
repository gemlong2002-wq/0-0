set -ex
P=com.theoliu.mylyrics; F=com.google.android.apps.youtube.music; mkdir -p out
shot() { adb exec-out screencap -p > out/$1.png; }
play() { adb shell am start -n $F/fake.Play "$@"; }
see() { adb shell uiautomator dump --windows /sdcard/w.xml >/dev/null 2>&1 || adb shell uiautomator dump /sdcard/w.xml; adb shell cat /sdcard/w.xml; }
tap() { see > /tmp/w.xml; python3 - "$1" <<'P' | xargs -r adb shell input tap
import re,sys
for n in re.findall(r'<node[^>]*>',open('/tmp/w.xml').read()):
  if re.search(r'text="[^"]*'+sys.argv[1],n): b=list(map(int,re.findall(r'\d+',re.search(r'bounds="([^"]*)"',n)[1])));print((b[0]+b[2])//2,(b[1]+b[3])//2);break
P
}
adb shell cmd overlay enable com.android.internal.display.cutout.emulation.tall || true; sleep 3
adb install -r app/build/outputs/apk/debug/app-debug.apk; adb install -r fake/build/outputs/apk/debug/fake-debug.apk
adb shell am start -n $P/.Main; sleep 8; shot 1-first; see | grep -q "第 1 步"
adb shell cmd notification allow_listener $P/$P.Listen; sleep 3; shot 2-second
adb shell appops set $P SYSTEM_ALERT_WINDOW allow; adb shell input keyevent HOME; sleep 1; adb shell am start -n $P/.Main; sleep 3; shot 3-ready; see | grep -q "手機裡有 1 首"
play --es t "'Test Song'" --es a Me --ei ms 0; sleep 3; shot 4-line1
play --es t "'Test Song'" --es a Me --ei ms 29500; sleep 3; shot 5-long
tap "This is a much longer"; sleep 2; shot 6-open; see | grep -q 小藍框
tap 小藍框; sleep 1; shot 7-box; tap 靈動島; sleep 9; shot 8-folded; if see | grep -q 小藍框; then exit 1; fi
adb shell wm size 2208x1840; sleep 3; shot 9-inner; adb shell wm size reset; sleep 2
adb shell cmd overlay disable com.android.internal.display.cutout.emulation.tall; sleep 3; shot 10-nolens
play --es t "'Other Song'" --es a Me; sleep 3; shot 11-none
play --es t "'Test Song'" --es a Me --ei ms 5000; adb shell input keyevent HOME; sleep 3; shot 12-home
adb shell dumpsys window windows | grep -A3 "我的歌詞" | head; adb shell dumpsys window windows | grep -q "我的歌詞"
adb shell am force-stop $F; sleep 3; if adb shell dumpsys window windows | grep -q "Window{.*我的歌詞"; then exit 1; fi
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; adb shell am start -n $P/.Main; sleep 4; shot 13-update; tap 更新到; sleep 9; shot 14-ask
see > /tmp/w.xml; grep -qE 'text="(Update|UPDATE)"' /tmp/w.xml && tap "(Update|UPDATE)\""; sleep 12; adb shell dumpsys package $P | grep versionCode=99
adb shell am start -n $P/.Main; sleep 6; shot 15-after; see | tee out/after.xml | grep -q "手機裡有 1 首"; if grep -q 缺少設定檔 out/after.xml; then exit 1; fi; if grep -q "第 1 步" out/after.xml; then exit 1; fi
adb logcat -d | grep -A15 "FATAL EXCEPTION" | tee out/crash.txt; [ ! -s out/crash.txt ]
echo PASS > out/result.txt
