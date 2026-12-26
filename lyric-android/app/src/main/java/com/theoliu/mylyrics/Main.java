package com.theoliu.mylyrics;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.view.*;
import android.widget.*;

/** 首頁：缺哪個權限就給哪個按鈕，都好了就直接去聽歌。 */
public class Main extends Activity {
    private TextView head, info; private Button go, stuck, up, say; private Update update; private final Handler h = new Handler(Looper.getMainLooper());
    private ComponentName me() { return new ComponentName(this, Listen.class); }
    private boolean canRead() { String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners"); return s != null && s.contains(me().flattenToString()); }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL); v.setPadding(dp(24), dp(32), dp(24), dp(24)); v.setGravity(Gravity.CENTER_HORIZONTAL);
        text(v, "我的歌詞", 32, 0xffffe14d); head = text(v, "", 21, Color.WHITE); info = text(v, "", 15, 0xffc5ccff);
        go = key(v, 0xffffe14d, 0xff101c78); stuck = key(v, 0xff101c78, Color.WHITE); stuck.setText("開關是灰色的？按這裡");
        stuck.setOnClickListener(x -> { Toast.makeText(this, "按右上角 ⋮，選「允許受限制的設定」，再回來", Toast.LENGTH_LONG).show(); open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); });
        up = key(v, 0xff101c78, Color.WHITE); say = key(v, 0xff101c78, Color.WHITE); say.setText("有問題，傳給 Claude"); say.setOnClickListener(x -> report());
        update = new Update(this, up);
        ScrollView s = new ScrollView(this); s.setFitsSystemWindows(true); s.setBackgroundColor(0xff1a2db5); s.addView(v); setContentView(s);
    }
    private TextView text(LinearLayout v, String s, int size, int color) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(color); LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2); l.bottomMargin = dp(18); v.addView(t, l); return t; }
    private Button key(LinearLayout v, int bg, int fg) {
        Button b = new Button(this); b.setTextSize(19); b.setTextColor(fg); b.setAllCaps(false); GradientDrawable g = new GradientDrawable(); g.setColor(bg); g.setCornerRadius(dp(14)); b.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, dp(60)); l.topMargin = dp(12); v.addView(b, l); return b;
    }
    private void open(Intent i) { try { startActivity(i); } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); } }

    private void report() {
        Listen l = Listen.live; Store s = Store.get(this); android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        String t = "我的歌詞 App " + update.mine() + "\n手機：" + Build.MODEL + "，Android " + Build.VERSION.RELEASE + "，畫面 " + m.widthPixels + "×" + m.heightPixels + "@" + m.densityDpi + "\n權限：讀播放 " + canRead() + "、浮動 " + Settings.canDrawOverlays(this) + "、連線 " + (l != null)
            + "\n正在播：" + (l == null ? "" : l.title + " / " + l.artist + " / " + l.state) + "\n歌詞 " + s.songs.size() + " 首 " + s.note + "\n\n我遇到的問題：";
        startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "傳給 Claude"));
    }
    protected void onNewIntent(Intent i) { super.onNewIntent(i); update.result(i); }

    protected void onResume() {
        super.onResume();
        if (canRead() && Listen.live == null) NotificationListenerService.requestRebind(me());
        Store.get(this).pull(x -> draw()); loop.run(); update.check(); if (Listen.live != null) Listen.live.again();
    }
    protected void onPause() { super.onPause(); h.removeCallbacks(loop); }
    private final Runnable loop = new Runnable() { public void run() { draw(); h.postDelayed(this, 1000); } };
    private void draw() {
        boolean read = canRead(), over = Settings.canDrawOverlays(this); Store s = Store.get(this); Listen l = Listen.live;
        info.setText("手機裡有 " + s.songs.size() + " 首歌詞" + (s.note.isEmpty() ? "" : "　" + s.note));
        stuck.setVisibility(read && over ? View.GONE : View.VISIBLE);
        if (!read) {
            head.setText("第 1 步，共 2 步\n讓它知道 YouTube Music 正在播哪首歌、播到第幾秒"); go.setText("去打開");
            go.setOnClickListener(v -> open(Build.VERSION.SDK_INT >= 30 ? new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, me().flattenToString()) : new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        } else if (!over) {
            head.setText("第 2 步，共 2 步\n讓歌詞可以浮在 YouTube Music 上面"); go.setText("去打開");
            go.setOnClickListener(v -> open(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
        } else {
            head.setText(l == null ? "正在連上播放器…" : l.title.isEmpty() ? "都好了！去 YouTube Music 放歌，歌詞會自己出現" : "正在播：" + l.title + "\n" + l.state); go.setText("打開 YouTube Music");
            go.setOnClickListener(v -> { Intent i = getPackageManager().getLaunchIntentForPackage(Listen.YTM); if (i != null) startActivity(i); else Toast.makeText(this, "這台手機沒有 YouTube Music", Toast.LENGTH_LONG).show(); });
        }
    }
}
