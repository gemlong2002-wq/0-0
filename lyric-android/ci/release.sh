#!/bin/bash
# 發行：bash ci/release.sh <雲端編好的 out 資料夾> <放簽章檔的資料夾> <版本說明> [帶設定的版本要存到哪]
# 公開的 dist/ 不含通關碼；手機裡已記著設定，更新後照用。第四個參數只有「全新安裝」才需要，那個檔案不得公開。
set -e; O=$1; K=$2; N=$3; P=$4; D=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d)
sign() { java -jar "$O/apksigner.jar" sign --ks "$K/mylyrics.keystore" --ks-pass "file:$K/$( [ -f "$K/k" ] && echo k || echo mylyrics.pass )" --min-sdk-version 29 --out "$2" "$1" 2>/dev/null; rm -f "$2.idsig"; }
CODE=$(grep -oP '\?: \K\d+' "$D/app/build.gradle"); NAME=$(grep -oP "versionName '\K[^']+" "$D/app/build.gradle"); mkdir -p "$D/dist"
if unzip -l "$O/MyLyrics.apk" | grep -q config.json; then echo '停：檔案裡有私人設定'; exit 1; fi
sign "$O/MyLyrics.apk" "$D/dist/MyLyrics.apk"
python3 -c "import json,sys;json.dump({'code':int(sys.argv[1]),'name':sys.argv[2],'note':sys.argv[3],'file':'MyLyrics.apk'},open(sys.argv[4],'w'),ensure_ascii=False)" "$CODE" "$NAME" "$N" "$D/dist/version.json"
if [ -n "$P" ]; then mkdir "$T/assets"; cp "$K/config.json" "$T/assets/"; cp "$O/MyLyrics.apk" "$T/a.apk"; (cd "$T" && zip -q a.apk assets/config.json); sign "$T/a.apk" "$P"; fi
rm -r "$T"; java -jar "$O/apksigner.jar" verify --print-certs --min-sdk-version 29 "$D/dist/MyLyrics.apk" 2>/dev/null | grep SHA-256; cat "$D/dist/version.json"
