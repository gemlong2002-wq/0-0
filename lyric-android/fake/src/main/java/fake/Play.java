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
    MediaSession s; TextView v;
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        v = new TextView(this); v.setGravity(Gravity.CENTER); v.setTextSize(24); v.setTextColor(Color.WHITE); v.setBackgroundColor(0xff202020); setContentView(v);
        s = new MediaSession(this, "fake"); s.setActive(true); go(getIntent());
    }
    protected void onNewIntent(Intent i) { super.onNewIntent(i); go(i); }
    void go(Intent i) {
        String t = i.getStringExtra("t"), a = i.getStringExtra("a"); if (t == null) t = "Test Song";
        v.setText("YouTube Music (fake)\n\n" + t);
        s.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, t).putString(MediaMetadata.METADATA_KEY_ARTIST, a).build());
        boolean stop = i.getBooleanExtra("pause", false);
        s.setPlaybackState(new PlaybackState.Builder().setState(stop ? PlaybackState.STATE_PAUSED : PlaybackState.STATE_PLAYING, i.getIntExtra("ms", 0), stop ? 0 : 1).build());
    }
}
