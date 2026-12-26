set -ex
BAD=; bad() { BAD="$BAD $1"; echo "BAD $1"; }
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
cover() { adb shell settings put global lyric_lens 603,31,645,73; adb shell wm size 1248x1972; adb shell wm density 420; sleep 4; }
inner() { adb shell settings put global lyric_lens 1440,20,1482,62; adb shell wm size 1920x1450; adb shell wm density 314; sleep 4; }
tall() { adb shell settings put global lyric_lens null; adb shell wm size 1848x2448; adb shell wm density 400; sleep 4; }
adb shell settings put global hide_error_dialogs 1
adb shell cmd overlay enable com.android.internal.display.cutout.emulation.tall; cover
adb install -r app/build/outputs/apk/debug/app-debug.apk; adb install -r fake/build/outputs/apk/debug/fake-debug.apk
adb shell am start -n $P/.Main; sleep 8; shot 1-first; see | grep -q "第 1 步"
adb shell cmd notification allow_listener $P/$P.Listen; sleep 3; shot 2-second
adb shell appops set $P SYSTEM_ALERT_WINDOW allow; adb shell input keyevent HOME; sleep 1; adb shell am start -n $P/.Main; sleep 3; shot 3-ready; see | grep -q "手機裡有 1 首"
T='--es t '"'Test Song'"' --es a Me'
play $T --ei ms 0; sleep 3; shot 4-cover
play $T --ei ms 29500; sleep 2; shot 5-cover-long1; sleep 2; shot 6-cover-long2
play $T --ei ms 0 --ez white true; sleep 3; shot 7-cover-white
Y=139 # 黑色塊露在狀態列下面的部分
adb shell input tap 624 $Y; sleep 1; if see | grep -q "tap 1"; then exit 1; fi
adb shell input tap 60 $Y; sleep 1; see | grep -q "tap 1"; adb shell input tap 624 230; sleep 1; see | grep -q "tap 2"
adb shell "cmd input tap 624 $Y; cmd input tap 624 $Y"; sleep 2; shot 7b-window; adb shell dumpsys window windows | grep -q "Window{[^}]* 我的歌詞}" || bad double-tap
adb shell input swipe 624 1290 624 700 400; sleep 1; shot 7c-moved
adb shell "cmd input tap 624 700; cmd input tap 624 700"; sleep 2; shot 7d-back; if adb shell dumpsys window windows | grep -q "Window{[^}]* 我的歌詞}"; then bad tap-back; fi
play $T --ei ms 0 --ez full true; sleep 5; shot 8-full; adb shell settings put secure immersive_mode_confirmations confirmed
adb shell run-as $P sh -c "'cat shared_prefs/set.xml'" || true
adb shell am start -n $P/.Main; sleep 2; shot 9-main; play $T --ei ms 29500; sleep 2; shot 10-cover-long
adb shell cmd statusbar add-tile $P/.Tile; sleep 1; play $T --ei ms 29500; adb shell cmd statusbar click-tile $P/.Tile; sleep 2; shot 11-card
adb shell input tap 624 1500; sleep 1; if see | grep -q 移動視窗; then exit 1; fi; shot 12-card-closed
inner; play $T --ei ms 0; sleep 3; shot 13-inner; play $T --ei ms 29500; sleep 2; shot 14-inner-long; adb shell cmd statusbar click-tile $P/.Tile; sleep 2; shot 15-inner-card; tap 移動視窗; sleep 2; shot 15b-inner-window; adb shell "cmd input tap 960 1120; cmd input tap 960 1120"; sleep 2; if adb shell dumpsys window windows | grep -q "Window{[^}]* 我的歌詞}"; then bad inner-back; fi
tall; play $T --ei ms 5500; sleep 2; shot 16-tall
cover; play --es t "'Other Song'" --es a Me; sleep 2; shot 17-none; sleep 5; shot 18-none-later
# 鎖定畫面
adb shell locksettings set-pin 1234; play $T --ei ms 0; sleep 2; adb shell input keyevent SLEEP; sleep 3; adb shell input keyevent WAKEUP; sleep 2; shot 23-lock; adb shell dumpsys activity activities | grep -E "ResumedActivity" ; adb shell dumpsys activity activities | grep -E "ResumedActivity" | grep -q "mylyrics/.Lock" || bad lock
adb shell input swipe 624 1500 624 700 200; sleep 3; shot 24-unlock; adb shell input text 1234; adb shell input keyevent ENTER; sleep 3; shot 25-unlocked; if adb shell dumpsys activity activities | grep -E "ResumedActivity" | grep -q "mylyrics/.Lock"; then bad lock-end; fi
play $T --ei ms 0; sleep 2; adb shell input keyevent SLEEP; sleep 2; adb shell input keyevent WAKEUP; sleep 2; adb shell input tap 1154 185; sleep 2; shot 26-lock-close; if adb shell dumpsys activity activities | grep -E "ResumedActivity" | grep -q "mylyrics/.Lock"; then bad lock-x; fi
adb shell input keyevent 82; sleep 1; adb shell input text 1234; adb shell input keyevent ENTER; sleep 2; adb shell locksettings clear --old 1234
play $T --ei ms 5000; adb shell input keyevent HOME; sleep 3; shot 19-home
adb shell dumpsys window windows | grep -A3 "我的歌詞" | head; adb shell dumpsys window windows | grep -q "我的歌詞"
adb shell am force-stop $F; sleep 3; if adb shell dumpsys window windows | grep -q "Window{.*我的歌詞島"; then exit 1; fi
adb shell am start -n $P/.Main; sleep 3; see | grep -q "讓它自己更新"; adb shell input keyevent HOME; adb shell dumpsys package $P | grep versionCode=5
# 全自動更新：開好允許、放歌、暫停，什麼都不按
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
# 要本人按的那條路：跳出系統視窗 → 按取消不會一直跳 → 再按一次就裝好
adb shell settings put global lyric_ask 1; adb shell am start -n $P/.Main; sleep 10; shot 27-ask; see | grep -qi 'text="Update"' || bad ask
adb shell input keyevent BACK; sleep 5; shot 28-cancel; see | grep -q "再試\|按這裡安裝" || bad cancel
tap 按這裡; sleep 10; shot 29-ask2; tap 'U(?i:pdate)"'; sleep 25; shot 30-hand; adb shell dumpsys package $P | grep versionCode=99 || bad hand
adb shell settings put global lyric_ask 0; adb install -r -d app/build/outputs/apk/debug/app-debug.apk; adb shell input keyevent HOME; sleep 2
play $T --ei ms 0; sleep 8; adb shell dumpsys package $P | grep versionCode=5
play $T --ei ms 9000 --ez pause true; sleep 25; shot 20-auto; adb shell dumpsys package $P | grep versionCode=99
play $T --ei ms 0; sleep 6; shot 21-after-auto; adb shell dumpsys window windows | grep -q "我的歌詞島"
adb shell am start -n $P/.Main; sleep 6; shot 22-after; see | tee out/after.xml | grep -q "手機裡有 1 首"; if grep -q 缺少設定檔 out/after.xml; then exit 1; fi; if grep -q "第 1 步" out/after.xml; then exit 1; fi
adb logcat -d | grep -A15 "FATAL EXCEPTION" | tee out/crash.txt; [ ! -s out/crash.txt ]
[ -z "$BAD" ]
echo PASS > out/result.txt
