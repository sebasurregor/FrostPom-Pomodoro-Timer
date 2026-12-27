package com.startupprometeus.frostpom.timer

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * FrostPom (v6.0.0, AND-04) — los widgets, con el diseño Aurora: una tarjeta azul noche.
 *
 *  - 4 × 2 (FrostWidgetLarge): el modo, la hora grande (el cronómetro de Android baja solo, cada
 *    segundo), «Estudio · sesión 1 de 4», la barra y los botones ▶/⏸ ⏮ ⏭ ✓; a la derecha, tu racha,
 *    tus gemas y tu compañero. La racha y las gemas las manda la app: se ven después de abrirla.
 *  - 2 × 2 (FrostWidgetSmall): el anillo del color del modo con la hora adentro y, debajo, qué pasa
 *    si lo tocas (Empezar, Continuar) o la frase del bloque. ✓ aparece cuando hay algo que guardar.
 *  - Si el widget grande es bajito, se esconden el modo y la barra para que nada se corte.
 *  - El anillo y la barra son dibujos: se mueven cuando cambia algo (empezar, pausar, abrir la app) y
 *    cada 2 min (TimerAlarm), porque Android limita cuántas veces se actualiza un widget.
 *  - (v4.7.3) La hora redondea como la app (25:00, no 24:59) y, quieta (pausa o reposo), se muestra
 *    como texto fijo: el cronómetro detenido se recalculaba cada vez que la pantalla de inicio
 *    volvía a dibujar el widget, y parecía seguir bajando.
 */
open class FrostWidget : AppWidgetProvider() {
    open val large: Boolean = true

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        // Llega al poner el widget, al encender el teléfono y al actualizar la app. (v5.1.0) Ya no cada
        // 30 min (updatePeriodMillis = 0): mientras corre, TimerAlarm lo pone al día cada 2 min. Y
        // TimerEngine.refresh nunca crea la notificación sin un pomodoro corriendo (TimerState.cardFor).
        try {
            TimerEngine.refresh(context)
        } catch (e: Exception) {
            Log.w(TAG, "widget", e)
            try {
                val st = TimerStore.load(context)
                val now = System.currentTimeMillis()
                for (id in appWidgetIds) appWidgetManager.updateAppWidget(id, build(context, st, now, large, appWidgetManager.getAppWidgetOptions(id)))
            } catch (e2: Exception) {
                Log.w(TAG, "widget (respaldo)", e2)
            }
        }
    }

    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle?) {
        // Cambiaste el tamaño del widget: se dibuja de nuevo a su medida
        try {
            appWidgetManager.updateAppWidget(appWidgetId, build(context, TimerStore.load(context), System.currentTimeMillis(), large, newOptions))
        } catch (e: Exception) {
            Log.w(TAG, "widget (tamaño)", e)
        }
    }

    companion object {
        private const val TAG = "FrostTimer"
        private const val TRACK = 0x29FFFFFF // lo que falta de la barra y del anillo

        /** El color de cada modo: estudio dorado, descanso menta, descanso largo celeste. */
        fun accent(mode: String): Int = when (mode) {
            TimerState.STUDY -> 0xFFFFC94D.toInt()
            TimerState.LONG -> 0xFFB5D9FF.toInt()
            else -> 0xFFBDE8C4.toInt()
        }

        /** Pone al día todos los widgets que la persona tenga en su pantalla (cada uno a su tamaño). */
        fun updateAll(ctx: Context, st: TimerState, now: Long) {
            val m = AppWidgetManager.getInstance(ctx) ?: return
            for ((cls, large) in listOf(FrostWidgetLarge::class.java to true, FrostWidgetSmall::class.java to false)) {
                for (id in m.getAppWidgetIds(ComponentName(ctx, cls))) {
                    try {
                        m.updateAppWidget(id, build(ctx, st, now, large, m.getAppWidgetOptions(id)))
                    } catch (e: Exception) {
                        Log.w(TAG, "widget $id", e)
                    }
                }
            }
        }

        /** El tamaño del widget en dp (en vertical: el ancho mínimo y el alto máximo). */
        private fun sizeDp(opts: Bundle?, large: Boolean): Pair<Int, Int> {
            val w = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) ?: 0
            val h = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) ?: 0
            return (if (w > 0) w else if (large) 340 else 170) to (if (h > 0) h else if (large) 175 else 170)
        }

        fun build(ctx: Context, st: TimerState, now: Long, large: Boolean, opts: Bundle? = null): RemoteViews {
            val t = TimerStore.texts(ctx)
            val v = RemoteViews(ctx.packageName, if (large) R.layout.fp_widget_large else R.layout.fp_widget_small)
            val (wDp, hDp) = sizeDp(opts, large)
            val shown = if (st.status == TimerState.DONE && st.doneMode.isNotEmpty()) st.doneMode else st.mode
            val color = accent(shown)
            val open = TimerNotification.openApp(ctx)
            val longBlock = st.durationSec >= 3600
            val running = st.status == TimerState.RUNNING
            // Con el bloque terminado, tocar abre la app para guardarlo
            val toggle = if (st.status == TimerState.DONE) open else TimerActionReceiver.pending(ctx, TimerActionReceiver.ACTION_TOGGLE)

            // La hora: corriendo, baja sola; en pausa o en reposo, quieta en lo que falta
            countdown(v, R.id.fp_time, st.remainingAt(now), running)

            // ✓ Terminar y guardar: solo en estudio, con algo hecho
            val canFinish = st.canFinish && st.mode == TimerState.STUDY && (running || st.status == TimerState.PAUSED)
            v.setViewVisibility(R.id.fp_finish, if (canFinish) View.VISIBLE else View.GONE)
            v.setOnClickPendingIntent(R.id.fp_finish, TimerActionReceiver.pending(ctx, TimerActionReceiver.ACTION_FINISH))
            v.setContentDescription(R.id.fp_finish, t.finish)

            if (!large) {
                v.setTextViewTextSize(R.id.fp_time, TypedValue.COMPLEX_UNIT_SP, if (longBlock) 18f else 24f)
                v.setImageViewBitmap(R.id.fp_ring, ring(ctx, st, now, color))
                val label = when (st.status) {
                    TimerState.IDLE -> t.start
                    TimerState.PAUSED -> t.resume
                    TimerState.DONE -> t.endTitle(shown)
                    else -> t.modeShort(shown)
                }
                v.setTextViewText(R.id.fp_mode, label)
                v.setContentDescription(R.id.fp_ring, if (running) t.pause else label)
                v.setOnClickPendingIntent(R.id.fp_tap, toggle)
                return v
            }

            // ⌛ / ☕ y el modo
            v.setImageViewResource(R.id.fp_mode_icon, if (shown == TimerState.STUDY) R.drawable.fp_ic_hourglass else R.drawable.fp_ic_cup)
            v.setInt(R.id.fp_mode_icon, "setColorFilter", color)
            v.setTextViewText(R.id.fp_mode, "FrostPom · " + if (running) t.phrase(st) else t.modeShort(shown))

            // Bajito (2 filas en teléfonos pequeños): sin el modo ni la barra, y la hora más chica
            val compact = hDp < 160
            v.setViewVisibility(R.id.fp_mode, if (compact) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.fp_mode_icon, if (compact) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.fp_bar, if (compact) View.GONE else View.VISIBLE)
            v.setTextViewTextSize(R.id.fp_time, TypedValue.COMPLEX_UNIT_SP, if (longBlock || compact) 32f else 42f)
            v.setTextViewText(R.id.fp_phrase, if (st.status == TimerState.RUNNING || st.status == TimerState.IDLE) t.title(st) else t.phrase(st))
            v.setImageViewBitmap(R.id.fp_bar, bar(ctx, st, now, color, max(100f, wDp - 156f)))

            // La racha y las gemas (si la app ya las mandó) y tu compañero
            val stats = t.streak.isNotEmpty() && t.gems.isNotEmpty()
            v.setViewVisibility(R.id.fp_stats, if (stats) View.VISIBLE else View.GONE)
            v.setTextViewText(R.id.fp_streak, t.streak)
            v.setTextViewText(R.id.fp_gems, t.gems)
            TimerNotification.companion(ctx, st.companion)?.let { v.setImageViewBitmap(R.id.fp_pet, it) }
            v.setOnClickPendingIntent(R.id.fp_pet, open)
            v.setOnClickPendingIntent(R.id.fp_col, open)

            // Los botones
            v.setInt(R.id.fp_toggle, "setBackgroundResource", when (shown) {
                TimerState.STUDY -> R.drawable.fp_btn_gold
                TimerState.LONG -> R.drawable.fp_btn_sky
                else -> R.drawable.fp_btn_mint
            })
            v.setImageViewResource(R.id.fp_toggle, if (running) R.drawable.fp_ic_pause else R.drawable.fp_ic_play)
            v.setContentDescription(R.id.fp_toggle, if (running) t.pause else if (st.status == TimerState.PAUSED) t.resume else t.start)
            v.setOnClickPendingIntent(R.id.fp_toggle, toggle)
            val active = running || st.status == TimerState.PAUSED
            v.setViewVisibility(R.id.fp_reset, if (active) View.VISIBLE else View.GONE)
            v.setOnClickPendingIntent(R.id.fp_reset, TimerActionReceiver.pending(ctx, TimerActionReceiver.ACTION_RESET))
            v.setContentDescription(R.id.fp_reset, t.reset)
            v.setViewVisibility(R.id.fp_skip, if (st.status == TimerState.DONE) View.GONE else View.VISIBLE)
            v.setOnClickPendingIntent(R.id.fp_skip, TimerActionReceiver.pending(ctx, TimerActionReceiver.ACTION_SKIP))
            v.setContentDescription(R.id.fp_skip, t.skip)
            return v
        }

        /**
         * (v4.7.3) La cuenta regresiva. Corriendo, el cronómetro de Android baja solo; se le suman
         * 999 ms porque él corta los segundos y la app redondea hacia arriba (25:00, no 24:59).
         * Quieta, va como texto fijo (el formato sin "%s" se muestra tal cual).
         */
        private fun countdown(v: RemoteViews, id: Int, left: Long, running: Boolean) {
            if (running) {
                v.setChronometer(id, SystemClock.elapsedRealtime() + left + 999L, null, true)
            } else {
                v.setChronometer(id, SystemClock.elapsedRealtime() + left, clock(left, up = true), false)
            }
            v.setChronometerCountDown(id, true)
        }

        /** 1500000 ms → "25:00" (o "1:30:00"), como el cronómetro de Android; up = redondea hacia arriba. */
        fun clock(ms: Long, up: Boolean = false): String {
            val total = (max(0L, ms) + if (up) 999L else 0L) / 1000
            val h = total / 3600
            val m = (total % 3600) / 60
            val s = total % 60
            return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%02d:%02d".format(m, s)
        }

        private fun density(ctx: Context): Float = ctx.resources.displayMetrics.density

        /** La barra del 4 × 2 (6 dp de alto): el color del modo lo hecho, suave lo que falta. */
        private fun bar(ctx: Context, st: TimerState, now: Long, color: Int, widthDp: Float): Bitmap {
            val d = min(density(ctx), 3f)
            val w = max(120, (widthDp * d).roundToInt())
            val h = max(8, (6f * d).roundToInt())
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            val r = h / 2f
            p.color = TRACK
            c.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), r, r, p)
            val f = st.progressAt(now)
            if (f > 0f) {
                p.color = color
                c.drawRoundRect(RectF(0f, 0f, max(w * f, h.toFloat()), h.toFloat()), r, r, p)
            }
            return bmp
        }

        /** El anillo del 2 × 2: lleno en reposo y, corriendo, lo que falta (como el reloj de Enfocar). */
        private fun ring(ctx: Context, st: TimerState, now: Long, color: Int): Bitmap {
            val size = (112f * min(density(ctx), 3f)).roundToInt()
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            p.style = Paint.Style.STROKE
            p.strokeWidth = size * 0.075f
            p.strokeCap = Paint.Cap.ROUND
            val m = p.strokeWidth / 2f + 1f
            val box = RectF(m, m, size - m, size - m)
            p.color = TRACK
            c.drawOval(box, p)
            p.color = color
            c.drawArc(box, -90f, 360f * (1f - st.progressAt(now)), false, p)
            return bmp
        }
    }
}

/** El widget de 4 × 2. */
class FrostWidgetLarge : FrostWidget() {
    override val large: Boolean = true
}

/** El widget de 2 × 2. */
class FrostWidgetSmall : FrostWidget() {
    override val large: Boolean = false
}
