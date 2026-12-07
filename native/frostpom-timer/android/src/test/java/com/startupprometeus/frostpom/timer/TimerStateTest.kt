package com.startupprometeus.frostpom.timer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pruebas de la copia nativa del reloj (sin emulador): `gradlew :frostpom-timer:testDebugUnitTest`.
 * Ojo: org.json en las pruebas de JVM necesita Robolectric o la dependencia "org.json:json"; por eso
 * aquí solo se prueba la lógica (TimerState sin JSON).
 */
class TimerStateTest {
    private val t0 = 1_800_000_000_000L
    private val idle = TimerState(status = TimerState.IDLE, mode = TimerState.STUDY, durationSec = 1500, remainingMs = 1_500_000)

    @Test
    fun empezarPausarYContinuar() {
        val run = idle.start(t0)!!
        assertEquals(TimerState.RUNNING, run.status)
        assertEquals(t0 + 1_500_000, run.endAt)
        assertTrue(run.canFinish)
        val paused = run.pause(t0 + 60_000)!!
        assertEquals(1_440_000, paused.remainingMs)
        assertNull("pausar algo en pausa no hace nada", paused.pause(t0 + 70_000))
        val again = paused.resume(t0 + 120_000)!!
        assertEquals(t0 + 120_000 + 1_440_000, again.endAt)
    }

    @Test
    fun terminarYGuardarNecesitaUnMinuto() {
        val run = idle.start(t0)!!
        assertNull(run.finish(t0 + 30_000))
        val done = run.finish(t0 + 90_000)!!
        assertEquals(TimerState.IDLE, done.status)
        assertEquals(TimerState.BREAK, done.mode)
        assertEquals(done.breakSec * 1000L, done.remainingMs)
    }

    @Test
    fun saltarYReiniciar() {
        val brk = idle.skip()!!
        assertEquals(TimerState.BREAK, brk.mode)
        assertEquals(TimerState.STUDY, brk.skip()!!.mode)
        val run = idle.start(t0)!!
        val reset = run.reset()!!
        assertEquals(TimerState.IDLE, reset.status)
        assertEquals(1_500_000, reset.remainingMs)
        assertNull("reiniciar en reposo no hace nada", idle.reset())
    }

    @Test
    fun alLlegarACero() {
        val done = idle.start(t0)!!.done()
        assertEquals(TimerState.DONE, done.status)
        assertEquals(TimerState.STUDY, done.doneMode)
        assertNull("con el bloque terminado no se salta: hay que abrir la app", done.skip())
        assertEquals(1f, idle.start(t0)!!.progressAt(t0 + 2_000_000), 0.0001f)
    }

    @Test
    fun avisoCuandoLaAppTerminaEnSegundoPlano() {
        // (v4.7.2) La app web, en segundo plano, llegó a cero y pasó al descanso antes que la alarma
        val run = idle.start(t0)!!
        val end = run.endAt
        val nextBreak = run.finish(t0 + 600_000)!! // un descanso en reposo
        assertTrue(TimerState.endedWhileAway(run, nextBreak, end + 300, false))
        assertFalse("con la app a la vista, ella misma avisa", TimerState.endedWhileAway(run, nextBreak, end + 300, true))
        assertFalse("antes de llegar a cero no hay aviso", TimerState.endedWhileAway(run, nextBreak, end - 60_000, false))
        assertFalse("el mismo bloque, con la hora redondeada, no es un final", TimerState.endedWhileAway(run, run.copy(endAt = end + 1), end + 300, false))
        assertFalse("si ya avisó la alarma (terminado), no se repite", TimerState.endedWhileAway(run.done(), nextBreak, end + 300, false))
    }

    @Test
    fun volverAEmpezarSigueCorriendo() {
        // (v4.7.3) ⏮ del reproductor y del widget: desde el principio y corriendo
        val run = idle.start(t0)!!.copy(block = "bloque-1234")
        val again = run.restart(t0 + 600_000)!!
        assertEquals(TimerState.RUNNING, again.status)
        assertEquals(t0 + 600_000 + 1_500_000, again.endAt)
        assertEquals("", again.block)
        assertTrue(again.canFinish)
        val fromPause = run.pause(t0 + 60_000)!!.restart(t0 + 120_000)!!
        assertEquals(TimerState.RUNNING, fromPause.status)
        assertEquals(t0 + 120_000 + 1_500_000, fromPause.endAt)
        assertNull("en reposo no hay nada que volver a empezar", idle.restart(t0))
    }

    // ------------------------------------------------------------------ (v5.1.0) la notificación de enfoque

    @Test
    fun laPausaAnotaSuHoraYSeguirLaBorra() {
        val paused = idle.start(t0)!!.pause(t0 + 60_000)!!
        assertEquals(t0 + 60_000, paused.pausedAt)
        assertEquals(0L, paused.resume(t0 + 90_000)!!.pausedAt)
        assertEquals(0L, paused.reset()!!.pausedAt)
        assertEquals(0L, paused.skip()!!.pausedAt)
        assertEquals(0L, paused.restart(t0 + 90_000)!!.pausedAt)
        assertEquals(0L, idle.start(t0)!!.done().pausedAt)
    }

    @Test
    fun soloUnPomodoroCorriendoPuedeCrearLaTarjeta() {
        val run = idle.start(t0)!!
        assertEquals(TimerState.CARD_SHOW, TimerState.cardFor(run, t0 + 1000, shown = false, hidden = ""))
        assertEquals(TimerState.CARD_SHOW, TimerState.cardFor(run, t0 + 1000, shown = true, hidden = ""))
        // Sin pomodoro: nunca, se vea o no
        for (st in listOf(idle, run.done(), run.skip()!!)) {
            assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(st, t0, shown = false, hidden = ""))
            assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(st, t0, shown = true, hidden = ""))
        }
        // Corriendo pero ya llegó a cero: la quita (el aviso del final lo lleva TimerEngine.ended)
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(run, run.endAt, shown = true, hidden = ""))
    }

    @Test
    fun enPausaSoloSePoneAlDiaSiYaSeVe() {
        val paused = idle.start(t0)!!.pause(t0 + 60_000)!!
        // El cambio de ⏸ a ▶ con la tarjeta a la vista: se pone al día
        assertEquals(TimerState.CARD_UPDATE, TimerState.cardFor(paused, t0 + 61_000, shown = true, hidden = ""))
        // El bug: el widget, el encendido o una actualización la volvían a crear. Ya no.
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(paused, t0 + 61_000, shown = false, hidden = ""))
        // A los 10 min de la pausa se quita, aunque algo la siga poniendo al día
        val late = t0 + 60_000 + TimerState.PAUSED_CARD_MS
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(paused, late, shown = true, hidden = ""))
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(paused, t0 + 3 * 86_400_000L, shown = false, hidden = ""))
        // Una pausa sin hora (copia vieja de antes de la v5.1.0): no se muestra
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(paused.copy(pausedAt = 0L), t0 + 61_000, shown = true, hidden = ""))
    }

    @Test
    fun laTarjetaQueQuitasteNoVuelveHastaQueSigas() {
        val run = idle.start(t0)!!
        val hidden = run.cardKey()
        assertEquals(TimerState.CARD_REMOVE, TimerState.cardFor(run, t0 + 120_000, shown = false, hidden = hidden))
        // Si sigue a la vista (no la quitaste), se pone al día
        assertEquals(TimerState.CARD_SHOW, TimerState.cardFor(run, t0 + 120_000, shown = true, hidden = hidden))
        // Pausas y sigues: es otra tarjeta, vuelve a salir
        val again = run.pause(t0 + 200_000)!!.resume(t0 + 260_000)!!
        assertFalse(again.cardKey() == hidden)
        assertEquals(TimerState.CARD_SHOW, TimerState.cardFor(again, t0 + 261_000, shown = false, hidden = hidden))
    }

    @Test
    fun laHoraDeLaPausaSeConservaConLaAppAbierta() {
        val run = idle.start(t0)!!
        val fromApp = run.copy(status = TimerState.PAUSED, endAt = 0L, remainingMs = 1_400_000)
        // Primera vez que la app manda la pausa: se anota ahora
        val first = TimerState.withPauseTime(run, fromApp, t0 + 100_000)
        assertEquals(t0 + 100_000, first.pausedAt)
        // La app vuelve a mandar lo mismo (otro idioma, otro tema): se conserva la hora
        assertEquals(t0 + 100_000, TimerState.withPauseTime(first, fromApp, t0 + 500_000).pausedAt)
        // Otro bloque: hora nueva
        assertEquals(t0 + 500_000, TimerState.withPauseTime(first, fromApp.copy(mode = TimerState.BREAK), t0 + 500_000).pausedAt)
        // Fuera de la pausa siempre queda en 0
        assertEquals(0L, TimerState.withPauseTime(first, run.copy(pausedAt = 5L), t0 + 600_000).pausedAt)
    }

    @Test
    fun elAvisoDelFinalAtrasadoTieneLimite() {
        val end = t0 + 1_500_000
        assertTrue(TimerState.lateAlertOk(end, end))
        assertTrue(TimerState.lateAlertOk(end, end + 20 * 60_000))
        assertTrue(TimerState.lateAlertOk(end, end + TimerState.LATE_END_ALERT_MS))
        assertFalse("tres días después ya no se avisa", TimerState.lateAlertOk(end, end + 3 * 86_400_000L))
        assertFalse(TimerState.lateAlertOk(0L, end))
    }
}
