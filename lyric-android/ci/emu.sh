set -ex
P=com.theoliu.mylyrics; F=com.google.android.apps.youtube.music; mkdir -p out
shot() { adb exec-out screencap -p > out/$1.png; }
play() { adb shell am start -n $F/fake.Play "$@"; }
see() { adb shell uiautomator dump --windows /sdcard/w.xml >/dev/null 2>&1 || adb shell uiautomator dump /sdcard/w.xml; adb shell cat /sdcard/w.xml; }
adb install -r app/build/outputs/apk/debug/app-debug.apk; adb install -r fake/build/outputs/apk/debug/fake-debug.apk
adb shell am start -n $P/.Main; sleep 8; shot 1-first; see | grep -q "第 1 步"
adb shell cmd notification allow_listener $P/$P.Listen; sleep 3; shot 2-second
adb shell appops set $P SYSTEM_ALERT_WINDOW allow; adb shell input keyevent HOME; sleep 1; adb shell am start -n $P/.Main; sleep 3; shot 3-ready; see | grep -q "手機裡有 1 首"
play --es t "'Test Song'" --es a Me --ei ms 0; sleep 3; shot 4-line1
play --es t "'Test Song'" --es a Me --ei ms 29500; sleep 3; shot 5-long
play --es t "'Other Song'" --es a Me; sleep 3; shot 6-none
play --es t "'Test Song'" --es a Me --ei ms 5000; adb shell input keyevent HOME; sleep 3; shot 7-home
adb shell dumpsys window windows | grep -A3 "我的歌詞" | head; adb shell dumpsys window windows | grep -q "我的歌詞"
adb shell am force-stop $F; sleep 3; ! adb shell dumpsys window windows | grep -q "Window{.*我的歌詞"
adb logcat -d | grep -A15 "FATAL EXCEPTION" | tee out/crash.txt; [ ! -s out/crash.txt ]
echo PASS > out/result.txt
