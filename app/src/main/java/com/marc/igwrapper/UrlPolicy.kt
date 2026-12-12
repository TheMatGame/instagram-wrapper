package com.marc.igwrapper

import android.net.Uri

/**
 * Decide qué URLs se quedan dentro de la WebView y cuáles se abren fuera.
 * Las etapas 3-5 añadirán aquí reglas por ruta (p. ej. redirigir /reels/).
 */
object UrlPolicy {

    // Etapa 3, Opción A: Inicio = solo cuentas seguidas
    const val HOME_URL = "https://www.instagram.com/?variant=following"

    /** Orígenes donde se permite la inyección y el canal JS -> nativo. */
    val INJECTION_ORIGINS = setOf("https://www.instagram.com", "https://instagram.com")

    // Dominios que deben cargarse dentro de la app (login, CDN, login con Facebook).
    private val INTERNAL_HOST_SUFFIXES = listOf(
        "instagram.com",
        "cdninstagram.com",
        "facebook.com",   // "Continuar con Facebook" y verificaciones de cuenta
        "fbcdn.net",
    )

    sealed interface Decision {
        data object LoadInside : Decision
        data class OpenOutside(val uri: Uri) : Decision
        data object Block : Decision
    }

    fun decide(uri: Uri): Decision {
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            // intent://, mailto:, tel:, instagram:// ... -> nunca dentro de la WebView
            return if (scheme == "intent" || scheme == "instagram") Decision.Block
            else Decision.OpenOutside(uri)
        }
        val host = uri.host?.lowercase() ?: return Decision.Block

        // Enlaces externos de Instagram pasan por l.instagram.com/?u=<destino>
        if (host == "l.instagram.com") {
            val target = uri.getQueryParameter("u")?.let(Uri::parse)
            return if (target != null) Decision.OpenOutside(target) else Decision.Block
        }

        val internal = INTERNAL_HOST_SUFFIXES.any { host == it || host.endsWith(".$it") }
        return if (internal) Decision.LoadInside else Decision.OpenOutside(uri)
    }

    fun isInstagram(uri: Uri?): Boolean {
        val host = uri?.host?.lowercase() ?: return false
        return host == "instagram.com" || host.endsWith(".instagram.com")
    }
}
