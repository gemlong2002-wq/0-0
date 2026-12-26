package fake;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.media.MediaMetadata;
import android.media.session.*;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.TextView;

public class Play extends Activity {
    int taps;
    MediaSession s; TextView v;
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        v = new TextView(this); v.setGravity(Gravity.CENTER); v.setOnClickListener(x -> v.append("\ntap " + ++taps)); v.setTextSize(24); v.setTextColor(Color.WHITE); v.setBackgroundColor(0xff202020); setContentView(v);
        s = new MediaSession(this, "fake"); s.setActive(true); go(getIntent());
    }
    protected void onNewIntent(Intent i) { super.onNewIntent(i); go(i); }
    protected void onDestroy() { s.release(); super.onDestroy(); }
    void go(Intent i) {
        String t = i.getStringExtra("t"), a = i.getStringExtra("a"); if (t == null) t = "Test Song";
        v.setText("YouTube Music (fake)\n\n" + t);
        android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(64, 64, android.graphics.Bitmap.Config.ARGB_8888); b.eraseColor(0xff2f8f83);
        v.setBackgroundColor(i.getBooleanExtra("white", false) ? Color.WHITE : 0xff202020); v.setTextColor(i.getBooleanExtra("white", false) ? Color.BLACK : Color.WHITE);
        if (i.getBooleanExtra("full", false)) getWindow().getInsetsController().hide(android.view.WindowInsets.Type.systemBars()); else getWindow().getInsetsController().show(android.view.WindowInsets.Type.systemBars());
        s.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, t).putString(MediaMetadata.METADATA_KEY_ARTIST, a).putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, b).build());
        boolean stop = i.getBooleanExtra("pause", false);
        s.setPlaybackState(new PlaybackState.Builder().setState(stop ? PlaybackState.STATE_PAUSED : PlaybackState.STATE_PLAYING, i.getIntExtra("ms", 0), stop ? 0 : 1).build());
    }
}
