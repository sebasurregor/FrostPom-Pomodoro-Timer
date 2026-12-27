package com.startupprometeus.frostpom.timer

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.Icon
import android.os.Build
import android.util.Log
import kotlin.math.max

/**
 * FrostPom (v4.6; v4.7.2 estilo reproductor) — la notificación en curso y el aviso del final.
 *
 *  - En curso (v4.7.2): un reproductor, como el de Spotify (TimerMedia): los animales del ártico,
 *    el modo, la frase, la barra que avanza sola y ⏮ ⏸ ⏭ ✓. En Android 12 o anterior, la misma
 *    notificación con la cuenta regresiva arriba. Desaparece sola al llegar a cero. Canal propio
 *    de importancia baja: no suena ni vibra cada vez que cambia.
 *  - (v6.0.0, AND-03) «Estudio · sesión 1 de 4», tu compañero en el color del modo, la barra de
 *    avance (se mueve cada 2 min y al tocar un botón) y Pausar · Saltar · Terminar.
 *  - Aviso del final: el mismo canal "frostpom" que ya usa la app (importancia alta).
 *  - Sin servicio en primer plano (Google Play pide justificarlos y un temporizador no califica).
 */
object TimerNotification {
    const val CHANNEL_TIMER = "frostpom_timer"
    const val CHANNEL_ALERT = "frostpom" // el de la app (js/native.js: CHANNEL)
    const val ID_ONGOING = 4100
    const val ID_END = 4101
    private const val ACCENT = 0xFF2D68BC.toInt()

    /**
     * (v4.7.2) true: la notificación puede ser un reproductor (sesión de Android, la barra avanza sola).
     * false: nunca hay sesión (plan B si en algún teléfono los botones del reproductor no responden).
     * (v4.9.0) Además, el reproductor solo se usa si la persona lo enciende en Ajustes (Texts.player):
     * por defecto es una notificación normal, que no aparece abierta arriba al bajar la cortina.
     */
    const val MEDIA_SESSION = true

    private var companionCache: Pair<String, Bitmap?>? = null
    private var tileCache: Pair<String, Bitmap>? = null

    private fun canNotify(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 33 || ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun ensureChannels(ctx: Context, t: Texts) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        val timer = NotificationChannel(CHANNEL_TIMER, t.channel, NotificationManager.IMPORTANCE_LOW)
        timer.description = t.channelDesc
        timer.setSound(null, null)
        timer.enableVibration(false)
        timer.setShowBadge(false)
        timer.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        nm.createNotificationChannel(timer) // si ya existe, solo se actualizan el nombre y la descripción
        if (nm.getNotificationChannel(CHANNEL_ALERT) == null) {
            val alert = NotificationChannel(CHANNEL_ALERT, ctx.getString(R.string.fp_channel_alert), NotificationManager.IMPORTANCE_HIGH)
            alert.description = ctx.getString(R.string.fp_channel_alert_desc)
            nm.createNotificationChannel(alert)
        }
    }

    private fun builder(ctx: Context, channel: String, low: Boolean): Notification.Builder =
        if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(ctx, channel)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(ctx).setPriority(if (low) Notification.PRIORITY_LOW else Notification.PRIORITY_HIGH)
        }

    /**
     * Muestra, cambia o quita la notificación en curso según el reloj (v4.7.2: estilo reproductor).
     * Los botones van en este orden: ⏮ volver a empezar · ⏸/▶ · ⏭ saltar · ✓ terminar y guardar.
     *
     * (v5.1.0) Solo un pomodoro CORRIENDO puede crearla (TimerState.cardFor). En pausa solo se pone
     * al día si ya se ve, y se quita sola a los 10 min de la pausa. Antes, el widget (cada 30 min),
     * el encendido y cada actualización de la app la volvían a crear con un reloj en pausa viejo:
     * aparecía una y otra vez sin ningún pomodoro en curso.
     */
    fun show(ctx: Context, st: TimerState, now: Long) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        val card = TimerState.cardFor(st, now, isShowing(nm), TimerStore.hidden(ctx))
        if (card == TimerState.CARD_REMOVE) {
            remove(ctx, nm)
            return
        }
        if (!canNotify(ctx)) {
            TimerMedia.release()
            return
        }
        val t = TimerStore.texts(ctx)
        ensureChannels(ctx, t)
        val running = st.status == TimerState.RUNNING
        val player = MEDIA_SESSION && t.player
        if (!player) TimerMedia.release() // (v4.9.0) sin reproductor: nada en el panel de música
        val b = builder(ctx, CHANNEL_TIMER, true)
            .setSmallIcon(smallIcon(ctx))
            .setContentTitle(t.title(st))
            .setContentIntent(openApp(ctx))
            // (v4.9.0) En pausa se puede deslizar para quitarla; corriendo, se queda
            .setOngoing(running)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(FrostWidget.accent(st.mode))
            // (v5.1.0) Si la quitas (o se vence), se cierra el reproductor y no vuelve sola
            .setDeleteIntent(TimerActionReceiver.pending(ctx, TimerActionReceiver.ACTION_DISMISS))
        // (v6.0.0, AND-03) Tu compañero en su color y la barra de avance (el reproductor trae la suya)
        companionTile(ctx, st)?.let { b.setLargeIcon(it) }
        if (!player) b.setProgress(1000, (st.progressAt(now) * 1000).toInt(), false)
        if (running) {
            b.setContentText(t.phrase(st))
                .setShowWhen(true)
                .setWhen(st.endAt)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
            if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(max(1000L, st.endAt - now + 60_000L))
        } else {
            b.setContentText(t.paused + " · " + clock(st.remainingMs))
                .setShowWhen(false)
                .setUsesChronometer(false)
            // (v5.1.0) Con o sin reproductor: se quita sola a los 10 min de la pausa (contados desde la pausa)
            if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(max(1000L, st.pausedAt + TimerState.PAUSED_CARD_MS - now))
        }
        // Los botones de la notificación (Android 12 o anterior, y de respaldo si la sesión se cerró)
        val canFinish = st.canFinish && st.mode == TimerState.STUDY
        // (v6.0.0) La notificación normal muestra 3 botones como mucho: Pausar, Saltar y Terminar (o
        // «Volver a empezar» si no hay nada que guardar). El reproductor sí lleva los cuatro.
        if (player || !canFinish) b.addAction(action(ctx, R.drawable.fp_ic_prev, t.reset, TimerActionReceiver.ACTION_RESET))
        b.addAction(
            if (running) action(ctx, R.drawable.fp_ic_pause, t.pause, TimerActionReceiver.ACTION_TOGGLE)
            else action(ctx, R.drawable.fp_ic_play, t.resume, TimerActionReceiver.ACTION_TOGGLE),
        )
        b.addAction(action(ctx, R.drawable.fp_ic_next, t.skip, TimerActionReceiver.ACTION_SKIP))
        if (canFinish) b.addAction(action(ctx, R.drawable.fp_ic_check, t.finish, TimerActionReceiver.ACTION_FINISH))
        if (player) {
            val style = Notification.MediaStyle().setShowActionsInCompactView(0, 1, 2)
            TimerMedia.token(ctx, st, now, t)?.let { style.setMediaSession(it) }
            b.setStyle(style)
        }
        // (v4.9.0) Sin reproductor: notificación normal (la cuenta regresiva y, al expandirla, los
        // botones), sin el panel de música que Android abre arriba al bajar la cortina.
        nm.notify(ID_ONGOING, b.build())
    }

    /** (v5.1.0) ¿La tarjeta de enfoque está en la cortina ahora mismo? */
    private fun isShowing(nm: NotificationManager): Boolean = try {
        nm.activeNotifications.any { it.id == ID_ONGOING }
    } catch (e: Exception) {
        false
    }

    /** (v5.1.0) Sin pomodoro corriendo no queda nada: ni la tarjeta ni el reproductor. */
    fun remove(ctx: Context, nm: NotificationManager? = ctx.getSystemService(NotificationManager::class.java)) {
        try {
            nm?.cancel(ID_ONGOING)
        } catch (e: Exception) {
            Log.w("FrostTimer", "remove", e)
        }
        TimerMedia.release()
    }

    /** El aviso del final (con la app cerrada o en segundo plano). */
    fun showEnd(ctx: Context, st: TimerState) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        if (!canNotify(ctx)) return
        val t = TimerStore.texts(ctx)
        ensureChannels(ctx, t)
        val b = builder(ctx, CHANNEL_ALERT, false)
            .setSmallIcon(smallIcon(ctx))
            .setContentTitle(t.endTitle(st.mode))
            .setContentText(t.endBody(st.mode))
            .setContentIntent(openApp(ctx))
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(ACCENT)
        if (Build.VERSION.SDK_INT < 26) {
            @Suppress("DEPRECATION")
            b.setDefaults(Notification.DEFAULT_ALL)
        }
        nm.cancel(ID_ONGOING)
        TimerMedia.release()
        nm.notify(ID_END, b.build())
        Log.i("FrostTimer", "aviso del final: ${st.mode}")
    }

    // ------------------------------------------------------------------ piezas

    private fun action(ctx: Context, icon: Int, title: String, action: String): Notification.Action =
        Notification.Action.Builder(Icon.createWithResource(ctx, icon), title, TimerActionReceiver.pending(ctx, action)).build()

    /** Tocar la notificación (o la hora del widget) abre FrostPom. */
    fun openApp(ctx: Context): PendingIntent {
        val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent()
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return PendingIntent.getActivity(ctx, 4300, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** El ícono pequeño de la app (android-recursos: ic_stat_frostpom) o el del complemento. */
    fun smallIcon(ctx: Context): Int {
        val id = ctx.resources.getIdentifier("ic_stat_frostpom", "drawable", ctx.packageName)
        return if (id != 0) id else R.drawable.fp_ic_hourglass
    }

    /** Tu compañero (del arte de la app: www/assets/companions/<id>.webp), en su tamaño original. */
    fun companion(ctx: Context, id: String): Bitmap? {
        companionCache?.let { if (it.first == id) return it.second }
        val bmp = try {
            ctx.assets.open("public/assets/companions/$id.webp").use { BitmapFactory.decodeStream(it) }
        } catch (e: Exception) {
            null
        }
        companionCache = id to bmp
        return bmp
    }

    /** (v6.0.0) Tu compañero sobre el color del modo (dorado, menta o celeste), para la notificación. */
    fun companionTile(ctx: Context, st: TimerState): Bitmap? {
        val key = st.companion + "|" + st.mode
        tileCache?.let { if (it.first == key) return it.second }
        val pic = companion(ctx, st.companion) ?: return TimerMedia.art(ctx)
        val size = 256
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(FrostWidget.accent(st.mode))
        val m = size * 0.08f
        c.drawBitmap(pic, null, RectF(m, m, size - m, size - m), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
        tileCache = key to bmp
        return bmp
    }

    /** 754000 ms → "12:34" (o "1:02:05"). */
    fun clock(ms: Long): String {
        val total = (ms + 999) / 1000
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
    }
}
