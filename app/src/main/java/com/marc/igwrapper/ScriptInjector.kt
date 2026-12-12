package com.marc.igwrapper

import android.content.Context
import android.util.Log
import android.webkit.WebView
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Punto único de inyección temprana de CSS/JS.
 *
 * - Lee todos los .css de assets/inject/css/ y todos los .js de assets/inject/js/
 *   (orden alfabético, por eso los prefijos 00-, 10-, ...).
 * - Si la WebView lo soporta, los registra con addDocumentStartJavaScript: se ejecutan
 *   ANTES que cualquier script de Instagram, en cada carga, sin parpadeo.
 * - Si no, cae a evaluateJavascript en onPageStarted / onPageCommitVisible (más tarde,
 *   puede haber un parpadeo breve). Un guardián en JS evita la doble ejecución.
 *
 * Para añadir reglas en etapas futuras basta con dejar un archivo nuevo en assets/inject/.
 */
class ScriptInjector(private val context: Context) {

    private var handler: ScriptHandler? = null

    val bundle: String by lazy { buildBundle() }

    val supportsDocumentStart: Boolean
        get() = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

    fun install(webView: WebView) {
        if (supportsDocumentStart) {
            handler?.remove()
            handler = WebViewCompat.addDocumentStartJavaScript(
                webView, bundle, UrlPolicy.INJECTION_ORIGINS
            )
            Log.i(TAG, "Inyección temprana registrada (document-start)")
        } else {
            Log.w(TAG, "DOCUMENT_START_SCRIPT no soportado: se usará el fallback")
        }
    }

    /** Fallback: llamar desde onPageStarted y onPageCommitVisible. */
    fun injectFallback(webView: WebView, url: String?) {
        if (supportsDocumentStart) return
        if (!UrlPolicy.isInstagram(url?.let(android.net.Uri::parse))) return
        webView.evaluateJavascript(bundle, null)
    }

    private fun buildBundle(): String {
        val css = readDir("inject/css", ".css").joinToString("\n")
        val js = readDir("inject/js", ".js")
        val config = JSONObject().apply {
            put("version", BuildConfig.VERSION_NAME)
            put("debug", BuildConfig.DEBUG)
        }
        return buildString {
            append("(function(){\n")
            append("if (window.__igw && window.__igw.loaded) return;\n")
            append("var IGW_CSS = ").append(JSONObject.quote(css)).append(";\n")
            append("var IGW_CONFIG = ").append(config.toString()).append(";\n")
            js.forEach { append(it).append("\n;\n") }
            append("})();")
        }
    }

    private fun readDir(dir: String, ext: String): List<String> =
        (context.assets.list(dir) ?: emptyArray())
            .filter { it.endsWith(ext) }
            .sorted()
            .map { name -> context.assets.open("$dir/$name").bufferedReader().use { it.readText() } }

    companion object { private const val TAG = "IgwInjector" }
}
