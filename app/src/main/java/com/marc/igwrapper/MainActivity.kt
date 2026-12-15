package com.marc.igwrapper

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.RectF
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.drawable.RoundedBitmapDrawableFactory
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var root: FrameLayout
    private lateinit var content: LinearLayout   // WebView + barra propia
    private lateinit var navBar: NavBar
    private var profilePath: String? = null
    private var imeVisible = false
    private var immersiveContent = false                 // reel o historia a pantalla completa
    private var lightSystemBars = Pair(false, false)     // iconos de las barras del sistema del tema
    private var defaultOverScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
    private var avatarUrl: String? = null

    // Etapa 5: bloqueo nativo del gesto vertical mientras se ve un reel (lo activa 40-lock.js)
    private var verticalLock = false
    private var touchDownX = 0f
    private var touchDownY = 0f
    private var swallowingGesture = false
    private var allowedAreas: List<RectF> = emptyList() // listas con scroll dentro de paneles
    private var gestureAllowed = false
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var webView: WebView
    private lateinit var injector: ScriptInjector

    // Vídeo a pantalla completa
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    // Subida de archivos (fotos en DMs, cambiar foto de perfil...)
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooser = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        filePathCallback?.onReceiveValue(
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        )
        filePathCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        root = FrameLayout(this)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(content, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        ))
        // Barra flotante: encima de la WebView (no le resta espacio), pegada abajo
        navBar = NavBar(this, ::onTabSelected)
        root.addView(navBar, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM
        ))
        setContentView(root)
        WindowCompat.getInsetsController(window, window.decorView).let {
            lightSystemBars = Pair(it.isAppearanceLightStatusBars, it.isAppearanceLightNavigationBars)
        }
        applyInsets()

        injector = ScriptInjector(this)
        createWebView()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    customView != null -> hideCustomView()
                    webView.canGoBack() -> webView.goBack()
                    else -> {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(initialUrl(intent))
        }
    }

    /** Respeta barras del sistema y teclado (Android 15+ fuerza edge-to-edge). */
    private fun applyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            if (customView == null) v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            else v.setPadding(0, 0, 0, 0)
            // Con el teclado abierto (escribiendo un DM) la barra propia estorba
            imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime())
            updateNavVisibility()
            WindowInsetsCompat.CONSUMED
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        // En builds debug se puede inspeccionar el DOM real desde el PC: chrome://inspect
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        webView = WebView(this).apply {
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
        }
        defaultOverScrollMode = webView.overScrollMode
        content.addView(webView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true                 // localStorage / IndexedDB: sesión y caché de reglas
            mediaPlaybackRequiresUserGesture = false // vídeos y reels con sonido al tocar
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            builtInZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            allowFileAccess = false
            allowContentAccess = false
            // SUPOSICIÓN: quitamos la marca "; wv" del user agent para que Instagram nos trate
            // como Chrome móvil normal (sin banners de "abre la app" ni bloqueos de login).
            userAgentString = userAgentString
                .replace("; wv", "")
                .replace(Regex("""Version/\d+\.\d+\s"""), "")
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true) // login con Facebook
        }

        injector.install(webView)
        NativeBridge(
            onRoute = ::onSpaRoute,
            onProfile = ::onProfileDetected,
            onVerticalLock = { on, areas ->
                if (verticalLock != on && BuildConfig.DEBUG) Log.d(TAG, "bloqueo vertical: $on")
                verticalLock = on
                allowedAreas = areas
            },
        ).install(webView)
        installVerticalLock(webView)

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                return when (val d = UrlPolicy.decide(request.url)) {
                    UrlPolicy.Decision.LoadInside -> false
                    UrlPolicy.Decision.Block -> true
                    is UrlPolicy.Decision.OpenOutside -> { openExternally(d.uri); true }
                }
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                verticalLock = false
                injector.injectFallback(view, url)
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                injector.injectFallback(view, url)
            }

            override fun onPageFinished(view: WebView, url: String?) {
                CookieManager.getInstance().flush()
            }

            // Instagram es una SPA: aquí llegan también los cambios de ruta por pushState.
            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                url?.let { onNativeRoute(Uri.parse(it)) }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                Log.e(TAG, "Proceso de render caído (crash=${detail.didCrash()}), recreando WebView")
                content.removeView(webView)
                webView.destroy()
                createWebView()
                webView.loadUrl(UrlPolicy.HOME_URL)
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (customView != null) { callback.onCustomViewHidden(); return }
                customView = view
                customViewCallback = callback
                root.addView(view, FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
                ))
                content.visibility = View.GONE
                setVideoFullscreen(true)
                updateNavVisibility()
            }

            override fun onHideCustomView() = hideCustomView()

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    fileChooser.launch(params.createIntent())
                    true
                } catch (e: ActivityNotFoundException) {
                    filePathCallback = null
                    false
                }
            }

            // SUPOSICIÓN: la etapa 1 no necesita cámara ni micrófono (no hay stories/directos).
            override fun onPermissionRequest(request: PermissionRequest) = request.deny()
        }
    }

    /**
     * Etapa 5: mientras verticalLock está activo, en cuanto un gesto se mueve más en vertical que en
     * horizontal se envía ACTION_CANCEL a la WebView y se descarta el resto del gesto. Así ni el scroll
     * nativo ni los manejadores táctiles de Instagram (touchcancel) pueden pasar al siguiente reel.
     * Los toques sin movimiento (pausa, like, botones) y los gestos horizontales pasan intactos.
     */
    @SuppressLint("ClickableViewAccessibility")
    private fun installVerticalLock(view: WebView) {
        val slop = ViewConfiguration.get(this).scaledTouchSlop
        view.setOnTouchListener { v, e ->
            if (!verticalLock) { swallowingGesture = false; return@setOnTouchListener false }
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    touchDownX = e.x; touchDownY = e.y; swallowingGesture = false
                    // Gesto que empieza dentro de una lista de un panel (comentarios): se deja pasar
                    gestureAllowed = allowedAreas.any { it.contains(e.x, e.y) }
                    false
                }
                MotionEvent.ACTION_MOVE -> {
                    if (!swallowingGesture && !gestureAllowed) {
                        val dy = Math.abs(e.y - touchDownY)
                        val dx = Math.abs(e.x - touchDownX)
                        if (dy > slop && dy > dx) {
                            swallowingGesture = true
                            val cancel = MotionEvent.obtain(e).apply { action = MotionEvent.ACTION_CANCEL }
                            v.onTouchEvent(cancel)
                            cancel.recycle()
                        }
                    }
                    swallowingGesture
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val swallowed = swallowingGesture
                    swallowingGesture = false
                    swallowed
                }
                else -> swallowingGesture
            }
        }
    }

    private fun hideCustomView() {
        val view = customView ?: return
        root.removeView(view)
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        content.visibility = View.VISIBLE
        setVideoFullscreen(false)
        updateNavVisibility()
    }

    private fun setVideoFullscreen(on: Boolean) {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (on) {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
        ViewCompat.requestApplyInsets(root)
    }

    /**
     * Gancho de control de ruta (lado nativo). Etapas 3-5: forzar ?variant=following,
     * vaciar /explore/, impedir /reels/ en cadena, etc.
     */
    private fun onNativeRoute(uri: Uri) {
        if (BuildConfig.DEBUG) Log.d(TAG, "ruta nativa: ${uri.path}")
        updateSelectedTab(uri)
    }

    /**
     * La barra se oculta con el teclado abierto, en vídeo a pantalla completa y en pantallas con una
     * caja de texto o botones fijos abajo que taparía (un chat, comentarios, crear, ajustes),
     * igual que hace la app oficial.
     */
    private fun updateNavVisibility(routePath: String? = null) {
        val path = routePath
            ?: (if (::webView.isInitialized) webView.url?.let { Uri.parse(it).path } else null)
            ?: "/"
        val immersive = isImmersiveContent(path)
        setImmersiveContent(immersive)
        val hiddenByRoute = immersive || path.startsWith("/direct/t/") || path.endsWith("/comments/") ||
            path.startsWith("/create/") || (path.startsWith("/accounts/") && !isActivity(path))
        navBar.visibility =
            if (customView == null && !imeVisible && !hiddenByRoute) View.VISIBLE else View.GONE
    }

    /**
     * Mejoras 2b: un reel o una historia ocupan toda la pantalla, como en la app oficial: sin barra
     * (updateNavVisibility) y con fondo negro tras las barras del sistema, con iconos claros, para que
     * no quede una franja del color del tema arriba y abajo. Misma regla en 30-floating.js.
     */
    private fun isImmersiveContent(path: String) =
        path.startsWith("/stories/") || REEL_RE.matches(path)

    private fun setImmersiveContent(on: Boolean) {
        if (on == immersiveContent) return
        immersiveContent = on
        root.setBackgroundColor(if (on) Color.BLACK else Color.TRANSPARENT) // transparente: fondo del tema
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = if (on) false else lightSystemBars.first
            isAppearanceLightNavigationBars = if (on) false else lightSystemBars.second
        }
    }

    /** Notificaciones (el corazón de la barra): lleva barra aunque esté bajo /accounts/. */
    private fun isActivity(path: String) =
        path.startsWith("/accounts/activity") || path.startsWith("/notifications")

    /**
     * Mejoras 2c: en un post, reel o historia sueltos (Etapa 5 oculta lo que venía después) no hay nada
     * más que ver, pero al deslizar Android hacía la animación de estirar/rebotar la página. Se quita el
     * efecto de overscroll de la WebView solo ahí. El scroll normal (leer el texto, los comentarios) y los
     * toques (like, comentar, compartir) no cambian. 54-post.js lo refuerza con overscroll-behavior.
     */
    private fun updateOverscroll(path: String) {
        if (!::webView.isInitialized) return
        webView.overScrollMode =
            if (CONTENT_RE.matches(path) || path.startsWith("/stories/")) View.OVER_SCROLL_NEVER
            else defaultOverScrollMode
    }

    private fun updateSelectedTab(uri: Uri) {
        val path = uri.path ?: "/"
        updateNavVisibility(path)
        updateOverscroll(path)
        navBar.select(
            when {
                path == "/" -> NavBar.Tab.HOME
                path.startsWith("/explore") -> NavBar.Tab.SEARCH
                path.startsWith("/direct") -> NavBar.Tab.MESSAGES
                isActivity(path) -> NavBar.Tab.ACTIVITY
                profilePath != null && path.startsWith(profilePath!!) -> NavBar.Tab.PROFILE
                else -> null
            }
        )
    }

    private fun onProfileDetected(path: String, avatar: String) {
        if (path != profilePath) {
            profilePath = path
            webView.url?.let { updateSelectedTab(Uri.parse(it)) }
        }
        if (avatar.startsWith("https://") && avatar != avatarUrl) {
            avatarUrl = avatar
            loadAvatar(avatar)
        }
    }

    /** Descarga la foto de perfil (URL firmada del CDN, no necesita cookies) y la pone en la barra. */
    private fun loadAvatar(url: String) {
        io.execute {
            val bmp = runCatching {
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.connectTimeout = 10_000
                conn.readTimeout = 10_000
                conn.inputStream.use { BitmapFactory.decodeStream(it) }
            }.getOrNull() ?: return@execute
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                val round = RoundedBitmapDrawableFactory.create(resources, bmp).apply { isCircular = true }
                navBar.setAvatar(round)
            }
        }
    }

    /** Navega dentro de la SPA (sin recargar) usando __igw.go; si no está, carga normal. */
    private fun onTabSelected(tab: NavBar.Tab) {
        if (customView != null) return
        val target = JSONObject.quote(tab.target)
        webView.evaluateJavascript(
            "(function(){if(window.__igw&&__igw.go){__igw.go($target);return 'ok';}return 'no';})()"
        ) { result ->
            if (result != "\"ok\"") {
                val path = when (tab) {
                    NavBar.Tab.PROFILE -> profilePath ?: "/"
                    NavBar.Tab.ACTIVITY -> "/accounts/activity/"
                    else -> tab.target
                }
                webView.loadUrl("https://www.instagram.com$path")
            }
        }
    }

    /** Gancho de control de ruta (lado JS, vía igwNative). */
    private fun onSpaRoute(path: String) {
        if (BuildConfig.DEBUG) Log.d(TAG, "ruta JS: $path")
    }

    private fun openExternally(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show()
        }
    }

    private fun initialUrl(intent: Intent?): String {
        val data = intent?.data
        return if (data != null && UrlPolicy.isInstagram(data)) data.toString() else UrlPolicy.HOME_URL
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.takeIf { UrlPolicy.isInstagram(it) }?.let { webView.loadUrl(it.toString()) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onPause() {
        webView.onPause()
        CookieManager.getInstance().flush() // sesión persistente aunque el sistema mate la app
        super.onPause()
    }

    override fun onDestroy() {
        content.removeView(webView)
        webView.destroy()
        io.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "IgWrapper"
        /** Un reel concreto: /reel/<id>/, /reels/<id>/ (también con /<usuario>/ delante). */
        private val REEL_RE = Regex("""^(/[^/]+)?/(reel|reels)/[^/]+/?$""")
        /** Un post o reel concreto (misma regla que CONTENT_RE de 40-lock.js). */
        private val CONTENT_RE = Regex("""^(/[^/]+)?/(p|reel|reels)/[^/]+/?$""")
    }
}
