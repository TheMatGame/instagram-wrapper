package com.marc.igwrapper

import android.graphics.RectF
import android.util.Log
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Canal JS -> nativo. Usa addWebMessageListener (restringido a los orígenes de Instagram)
 * en vez de addJavascriptInterface, que expondría el puente a cualquier página.
 *
 * Desde JS: window.igwNative.postMessage(JSON.stringify({type: "route", path: "/"}))
 */
class NativeBridge(
    private val onRoute: (String) -> Unit,
    private val onProfile: (path: String, avatarUrl: String) -> Unit,
    private val onVerticalLock: (on: Boolean, allowedAreas: List<RectF>) -> Unit,
) {

    fun install(webView: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            Log.w(TAG, "WEB_MESSAGE_LISTENER no soportado")
            return
        }
        WebViewCompat.addWebMessageListener(
            webView, "igwNative", UrlPolicy.INJECTION_ORIGINS
        ) { _, message, _, isMainFrame, _ ->
            if (!isMainFrame) return@addWebMessageListener
            val data = message.data ?: return@addWebMessageListener
            runCatching { JSONObject(data) }.onSuccess { json ->
                when (json.optString("type")) {
                    "route" -> onRoute(json.optString("path"))
                    "profile" -> onProfile(json.optString("path"), json.optString("avatar"))
                    "lock" -> onVerticalLock(json.optBoolean("on"), parseAreas(json))
                    "log" -> Log.d(TAG, json.optString("msg"))
                }
            }
        }
    }

    /** Zonas en px CSS -> px de la vista (zoom desactivado, así que basta con devicePixelRatio). */
    private fun parseAreas(json: JSONObject): List<RectF> {
        val dpr = json.optDouble("dpr", 1.0).toFloat()
        val arr = json.optJSONArray("areas") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { i ->
            val a = arr.optJSONArray(i) ?: return@mapNotNull null
            RectF(
                a.optDouble(0).toFloat() * dpr, a.optDouble(1).toFloat() * dpr,
                a.optDouble(2).toFloat() * dpr, a.optDouble(3).toFloat() * dpr,
            )
        }
    }

    companion object { private const val TAG = "IgwBridge" }
}
