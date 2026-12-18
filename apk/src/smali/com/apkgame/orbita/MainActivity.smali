.class public Lcom/apkgame/orbita/MainActivity;
.super Landroid/app/Activity;
.source "MainActivity.java"


# instance fields
.field private webView:Landroid/webkit/WebView;


# direct methods
.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Landroid/app/Activity;-><init>()V

    return-void
.end method


# virtual methods
.method protected onCreate(Landroid/os/Bundle;)V
    .locals 4

    invoke-super {p0, p1}, Landroid/app/Activity;->onCreate(Landroid/os/Bundle;)V

    # — полноэкранный режим и подсветка —
    invoke-virtual {p0}, Lcom/apkgame/orbita/MainActivity;->getWindow()Landroid/view/Window;
    move-result-object v0

    const/high16 v1, 0x40000000    # FLAG_FULLSCREEN
    invoke-virtual {v0, v1}, Landroid/view/Window;->addFlags(I)V

    const/16 v1, 0x80             # FLAG_KEEP_SCREEN_ON
    invoke-virtual {v0, v1}, Landroid/view/Window;->addFlags(I)V

    # — WebView —
    new-instance v0, Landroid/webkit/WebView;

    invoke-direct {v0, p0}, Landroid/webkit/WebView;-><init>(Landroid/content/Context;)V

    iput-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    invoke-virtual {v0}, Landroid/webkit/WebView;->getSettings()Landroid/webkit/WebSettings;
    move-result-object v1

    const/4 v2, 0x1

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setJavaScriptEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setDomStorageEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setAllowFileAccess(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setAllowContentAccess(Z)V

    const/4 v3, 0x0

    invoke-virtual {v1, v3}, Landroid/webkit/WebSettings;->setMediaPlaybackRequiresUserGesture(Z)V
    invoke-virtual {v1, v3}, Landroid/webkit/WebSettings;->setSupportZoom(Z)V

    const v2, 0xFF000000

    invoke-virtual {v0, v2}, Landroid/webkit/WebView;->setBackgroundColor(I)V

    # — мост для сохранений (SharedPreferences) —
    new-instance v1, Lcom/apkgame/orbita/GameStorage;

    invoke-direct {v1, p0}, Lcom/apkgame/orbita/GameStorage;-><init>(Landroid/content/Context;)V

    const-string v2, "AndroidStorage"

    invoke-virtual {v0, v1, v2}, Landroid/webkit/WebView;->addJavascriptInterface(Ljava/lang/Object;Ljava/lang/String;)V

    # — все ссылки остаются внутри WebView —
    new-instance v1, Landroid/webkit/WebViewClient;

    invoke-direct {v1}, Landroid/webkit/WebViewClient;-><init>()V

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->setWebViewClient(Landroid/webkit/WebViewClient;)V

    invoke-virtual {p0, v0}, Lcom/apkgame/orbita/MainActivity;->setContentView(Landroid/view/View;)V

    const-string v1, "file:///android_asset/index.html"

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V

    # — иммерсивный режим —
    invoke-virtual {v0}, Landroid/webkit/WebView;->getRootView()Landroid/view/View;
    move-result-object v0

    const v1, 0x00002706    # IMMERSIVE_STICKY | LAYOUT_* | FULLSCREEN | HIDE_NAVIGATION

    invoke-virtual {v0, v1}, Landroid/view/View;->setSystemUiVisibility(I)V

    return-void
.end method

.method public onWindowFocusChanged(Z)V
    .locals 2

    invoke-super {p0, p1}, Landroid/app/Activity;->onWindowFocusChanged(Z)V

    iget-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    if-nez v0, :done

    invoke-virtual {v0}, Landroid/webkit/WebView;->getRootView()Landroid/view/View;
    move-result-object v0

    const v1, 0x00002706

    invoke-virtual {v0, v1}, Landroid/view/View;->setSystemUiVisibility(I)V

    :done
    return-void
.end method

.method protected onPause()V
    .locals 1

    invoke-super {p0}, Landroid/app/Activity;->onPause()V

    iget-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    if-nez v0, :done

    invoke-virtual {v0}, Landroid/webkit/WebView;->onPause()V

    :done
    return-void
.end method

.method protected onResume()V
    .locals 1

    invoke-super {p0}, Landroid/app/Activity;->onResume()V

    iget-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    if-nez v0, :done

    invoke-virtual {v0}, Landroid/webkit/WebView;->onResume()V

    :done
    return-void
.end method

.method protected onDestroy()V
    .locals 1

    iget-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    if-nez v0, :done

    invoke-virtual {v0}, Landroid/webkit/WebView;->destroy()V

    const/4 v0, 0x0

    iput-object v0, p0, Lcom/apkgame/orbita/MainActivity;->webView:Landroid/webkit/WebView;

    :done
    invoke-super {p0}, Landroid/app/Activity;->onDestroy()V

    return-void
.end method
