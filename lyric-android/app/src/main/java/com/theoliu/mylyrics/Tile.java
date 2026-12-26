package com.theoliu.mylyrics;

import android.service.quicksettings.TileService;

/** 下拉選單的「歌詞」按鈕：叫出整張歌詞卡 */
public class Tile extends TileService {
    public void onStartListening() { android.service.quicksettings.Tile t = getQsTile(); if (t != null) { t.setState(Listen.live != null && !Listen.live.title.isEmpty() ? android.service.quicksettings.Tile.STATE_ACTIVE : android.service.quicksettings.Tile.STATE_INACTIVE); t.updateTile(); } }
    public void onClick() { if (Listen.live != null) Listen.live.card(); }
}
