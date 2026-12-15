package com.marc.igwrapper

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.drawable.Drawable
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.content.ContextCompat

/**
 * Barra inferior propia con el estilo de la app oficial: píldora flotante redondeada y la pestaña
 * activa resaltada con un fondo redondeado. Solo accesos de uso intencional: sin Reels.
 * Cada pestaña lleva un destino que se pasa a window.__igw.go() en la WebView.
 */
class NavBar(context: Context, private val onSelect: (Tab) -> Unit) : FrameLayout(context) {

    enum class Tab(val target: String, val icon: Int, val label: Int) {
        HOME("/?variant=following", R.drawable.ic_nav_home, R.string.nav_home),
        MESSAGES("/direct/inbox/", R.drawable.ic_nav_messages, R.string.nav_messages),
        SEARCH("/explore/", R.drawable.ic_nav_search, R.string.nav_search),
        // Corazón (notificaciones): estaba en la cabecera de Inicio, que ahora se oculta (50-home-header.js)
        ACTIVITY("activity", R.drawable.ic_nav_activity, R.string.nav_activity),
        PROFILE("profile", R.drawable.ic_nav_profile, R.string.nav_profile),
    }

    private val buttons = mutableMapOf<Tab, ImageButton>()

    init {
        // Fondo transparente: solo la píldora es visible y el contenido se ve por detrás.
        // Alto total: 6 + (48 + 2·6) + 8 = 74 dp -> el CSS 30-floating.css reserva 74px al final.
        setPadding(dp(16), dp(6), dp(16), dp(8))
        clipToPadding = false

        val pill = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundResource(R.drawable.nav_pill_bg)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            elevation = dp(8).toFloat() // sombra para separarla del contenido de detrás
        }
        val tint = ColorStateList.valueOf(ContextCompat.getColor(context, R.color.nav_icon))

        Tab.entries.forEach { tab ->
            val btn = ImageButton(context).apply {
                setImageResource(tab.icon)
                imageTintList = tint
                scaleType = ImageView.ScaleType.CENTER
                setBackgroundResource(R.drawable.nav_item_bg)
                contentDescription = context.getString(tab.label)
                setOnClickListener { onSelect(tab) }
            }
            buttons[tab] = btn
            pill.addView(btn, LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                marginStart = dp(4); marginEnd = dp(4)
            })
        }
        addView(pill, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    }

    fun select(tab: Tab?) {
        buttons.forEach { (t, b) -> b.isSelected = t == tab }
    }

    /** Sustituye el icono de Perfil por la foto del usuario (ya recortada en círculo). */
    fun setAvatar(avatar: Drawable) {
        val size = dp(28)
        avatar.setBounds(0, 0, size, size)
        buttons[Tab.PROFILE]?.apply {
            imageTintList = null
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            setPadding(dp(10), dp(10), dp(10), dp(10))
            setImageDrawable(avatar)
        }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
