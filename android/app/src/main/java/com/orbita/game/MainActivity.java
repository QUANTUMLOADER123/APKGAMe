package com.orbita.game;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** A tiny, offline shell for the self-contained Canvas game in assets/game. */
public final class MainActivity extends Activity {
    private WebView gameView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        gameView = new WebView(this);
        gameView.setFitsSystemWindows(true);
        gameView.setBackgroundColor(Color.rgb(5, 7, 18));
        gameView.getSettings().setJavaScriptEnabled(true);
        gameView.getSettings().setDomStorageEnabled(true);
        gameView.getSettings().setAllowFileAccess(true);
        gameView.getSettings().setAllowContentAccess(false);
        gameView.getSettings().setLoadWithOverviewMode(true);
        gameView.getSettings().setUseWideViewPort(true);
        gameView.getSettings().setBuiltInZoomControls(false);
        gameView.getSettings().setDisplayZoomControls(false);
        gameView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        gameView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // Allow the packaged game and its local assets, but never external pages.
                return url == null || !url.startsWith("file:///android_asset/");
            }
        });
        setContentView(gameView);
        gameView.loadUrl("file:///android_asset/game/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (gameView != null) gameView.onResume();
    }

    @Override
    protected void onPause() {
        if (gameView != null) gameView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (gameView != null) {
            gameView.removeAllViews();
            gameView.destroy();
            gameView = null;
        }
        super.onDestroy();
    }
}
