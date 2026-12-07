# Fase 5 (v4.6.0): la notificación tipo Spotify y el widget de Android

> **Estado (v4.7.3): probado en el Galaxy (v4.7.2) y ajustado con tus decisiones** (ver CAMBIOS-v3.md). **v4.7.2, rediseño:** La notificación ahora es un **reproductor** (como Spotify, con la barra que avanza sola) y los widgets tienen el diseño del lienzo "Rediseño FrostPom" (imágenes en `native/frostpom-timer/diseno/`). Arreglado el aviso del final con el ahorro de batería. Falta compilar y probar en tu PC con Claude Code: mensaje en `native/frostpom-timer/LEEME.md` (sección v4.7.2). Las secciones 2 y 5 de abajo cuentan la primera versión (v4.6); lo nuevo está en "v4.7.2" al final de cada una. Antes (v4.7.1): ENCENDIDO en `package.json`.

## 0. Antes que nada: dónde conviene programarla

Esta fase es código **nativo de Android (Kotlin)**. Para saber si funciona hay que **compilarlo** con Gradle y el SDK de Android, que se descargan de servidores de Google.

- **Donde trabaja Claude en la nube, esos servidores están bloqueados:** se puede escribir el Kotlin, pero no compilarlo ni probarlo. Cada error de compilación sería una vuelta contigo.
- **En tu computador sí se puede:** Android Studio ya tiene el SDK. **Recomendación: hacer esta fase con Claude Code en tu PC.** Puede correr `gradlew assembleDebug`, ver los errores y arreglarlos solo, e incluso probar en el emulador.

## 1. Cómo se organiza el código (sin tocar `android/`)

La carpeta `android/` la crea Capacitor y no se sube al repositorio. Por eso el código nativo va en un **plugin local** dentro del repositorio:

```
native/frostpom-timer/
  package.json                    ← "@frostpom/timer", con "capacitor": { "android": { "src": "android" } }
  android/build.gradle
  android/src/main/AndroidManifest.xml   ← permisos, el receptor de los botones y el widget
  android/src/main/java/com/startupprometeus/frostpom/timer/
      FrostTimerPlugin.kt         ← lo que la app web le pide (update, getPendingActions, …)
      TimerStore.kt               ← la copia nativa del reloj (SharedPreferences)
      TimerNotification.kt        ← la notificación en curso
      TimerActionReceiver.kt      ← los botones de la notificación y del widget
      TimerAlarm.kt               ← el aviso del final
      FrostWidget.kt              ← el widget (AppWidgetProvider)
  android/src/main/res/           ← diseños del widget, íconos y textos (es y en)
```

- En `package.json` de la app: `"@frostpom/timer": "file:native/frostpom-timer"`.
- `npm run android:actualizar` (que corre `npx cap sync`) lo instala solo; `android/` sigue siendo desechable.
- En la web, `js/native.js` gana una función `timerChanged(estado)` que le avisa al plugin en cada cambio del reloj (empezar, pausar, saltar, terminar, avanzar). Fuera de Android no hace nada.

## 2. La notificación en curso ("como Spotify")

**Qué muestra:**
- el modo ("Modo enfoque", "Descanso"),
- la **cuenta regresiva**: un cronómetro de Android que baja solo (`setUsesChronometer` + `setChronometerCountDown`), sin que la app tenga que actualizarla cada segundo,
- tu compañero como imagen,
- y los botones **Pausar/Continuar**, **Saltar** y **Terminar y guardar**.

**Cómo se comporta:**
- Desaparece sola al llegar a cero (`setTimeoutAfter`); en ese momento suena el aviso del final, como hoy.
- En pausa muestra "En pausa · 12:34", con el tiempo quieto.
  (v5.1.0) La notificación solo existe con un pomodoro corriendo: en pausa solo se pone al día si ya se veía, se quita sola a los 10 min de la pausa y nunca vuelve sola; en reposo o al terminar no queda nada (ver `native/frostpom-timer/LEEME.md`).
- Canal propio "Pomodoro en curso", de importancia baja (sin sonido ni vibración, para no molestar cada vez que cambia).

**v4.7.2, estilo reproductor:** la notificación usa una "sesión de reproducción" de Android (`TimerMedia.kt`). En la pantalla de bloqueo y en el panel rápido sale como el reproductor de Spotify: los animales del ártico de fondo, el modo, la frase, la **barra que avanza sola** (Android la mueve con la hora de inicio y la velocidad, sin gastar batería) y ⏮ ⏸ ⏭ ✓. No reproduce audio. Si Android cierra la app para liberar memoria, el reproductor vuelve con la siguiente actualización (cada 5 min o al tocar un botón); plan B de una línea: `TimerNotification.MEDIA_SESSION = false`.

**Sin servicio en primer plano (foreground service).** Google Play exige declarar y justificar esos servicios, y un temporizador no está entre los tipos permitidos (solo cabría como "uso especial", con revisión). El cronómetro de la notificación cuenta solo, así que no hace falta.

## 3. El aviso del final y las alarmas exactas

**Hoy:** el aviso del final lo programa el plugin de notificaciones de Capacitor, de forma **inexacta a propósito** (puede llegar con algo de retraso si el teléfono está en reposo).

**Con los botones de la notificación** se puede pausar con la app cerrada, así que el aviso hay que moverlo o cancelarlo desde el código nativo. Por eso el plugin se encarga de ese aviso:

- **Si el usuario dio permiso de "alarmas y recordatorios"** (`SCHEDULE_EXACT_ALARM`), el aviso es exacto. Desde Android 14 ese permiso viene **apagado** en las apps nuevas: la app lo puede pedir con una explicación, nunca por sorpresa.
- **Si no lo dio**, el aviso llega en una ventana de pocos minutos (`setAndAllowWhileIdle`), como hoy.
- **No se usará `USE_EXACT_ALARM`.** Google Play solo lo permite a apps de despertador o calendario, y FrostPom no es ninguna de las dos.

## 4. Los botones cuando la app está cerrada

Si tocas "Pausar" en la notificación o en el widget con la app cerrada, la parte web no está corriendo. Entonces:

1. El plugin pausa **su copia** del reloj al instante, actualiza la notificación y el widget, y mueve el aviso del final.
2. Anota la acción con su hora en una lista de pendientes.
3. Al abrir la app, la parte web lee esa lista (`getPendingActions()`) y aplica cada acción a su hora: el progreso y el ranking quedan bien.
4. Con la fase 4 hecha, en ese momento también se avisa a tus otros aparatos.

**Limitación honesta:** "Terminar y guardar" desde la notificación con la app cerrada se apunta, pero la XP y el ranking se cuentan **cuando abres la app**. El ranking acepta el final hasta varias horas después, así que no se pierde.

**Al reiniciar el teléfono** se restauran la notificación y el aviso (`RECEIVE_BOOT_COMPLETED`).

## 5. El widget, con tu diseño

Basado en tu mockup ("FOCUS SESSION · 25:00 · Hora de concentrarse", la barra con el pingüino, los cinco botones y los animales en la fogata con "¡Estudiando juntos!"):

- **Tamaño principal 4 × 2.**
  - A la izquierda, sobre una tarjeta oscura: ⌛ "MODO ENFOQUE", la hora grande (cronómetro que baja solo), la frase y la barra con tu compañero.
  - Debajo, los botones ▶/⏸ ⏮ ⏭ ✓.
  - A la derecha, el dibujo de los animales en la fogata (sacado de tu arte `artico-amigos.webp`) con el globito.
- **Tamaño pequeño 2 × 2:** la hora, el modo y ▶/⏸.
- **Letras:** Lilita One para la hora y Nunito para lo demás (las mismas de la app, incluidas como recurso).
- **Claro y oscuro:** de noche como el mockup; en tema claro, la tarjeta clara.

**Límites de Android que cambian el mockup:**

| Del mockup | En el widget | Por qué |
|---|---|---|
| El pingüino avanza por la barra todo el tiempo | Se mueve cuando cambia el estado (empezar, pausar, al abrir la app) y, como mucho, cada 15 min | Android limita cuántas veces se actualiza un widget (por batería). La **hora sí baja cada segundo**, porque el cronómetro lo hace solo. |
| 🔁 "lo siguiente empieza solo" | Se queda en la app (y en la ventanita de Windows) | En 4 × 2 caben bien cuatro botones; es un ajuste, no algo de cada rato. |

**v4.7.2, el diseño nuevo:** una sola tarjeta con los animales de fondo (la sombra azul a la izquierda va pintada en la imagen, `tools/arte_widget.py`), la hora grande en la letra más gruesa del teléfono (los widgets no cargan Lilita One), la frase, la barra con tu compañero (blanco lo hecho, el color del modo lo que falta), lo hecho (sube solo) · el total, y los botones blancos ⏸ ⏮ ⏭ ✓. El 2 × 2: ⌛ ENFOQUE, la hora, la barrita, ✓ y el botón grande dorado (verde en el descanso, celeste en el largo). Siempre oscuros; sin tema claro. La barra avanza cada 5 min (antes 15).

## 6. Seguridad del código nativo

- **Todo en `try/catch`:** un error del plugin nunca cierra la app (en el peor caso, no se ve la notificación).
- **Android 7 (API 24) en adelante**, hasta Android 16 (API 36), como el resto de la app.
- **Sin servicios en primer plano y sin permisos raros.** Los permisos serían notificaciones (ya se pide), alarmas exactas (opcional) y arranque del teléfono.

## 7. Pruebas

**Automáticas:**
- `tests/e2e_android.py` con un plugin simulado: cada cambio del reloj le llega al plugin con los datos correctos, y las acciones pendientes se aplican bien al volver.
- Pruebas del Kotlin con Robolectric, si Claude Code lo corre en tu PC.

**En tu celular (lista para marcar, v4.7.2):**
- [ ] El ícono nuevo (pingüino con gorro de Navidad) se ve bien en la pantalla de inicio, en el cajón de apps y en la pantalla de inicio de la app.
- [ ] Al empezar un pomodoro sale el **reproductor** en el panel rápido y en la pantalla de bloqueo, con los animales de fondo y la barra avanzando sola.
- [ ] ⏮ ⏸ ⏭ ✓ del reproductor funcionan con la app **abierta**, en **segundo plano** y después de que Android la cierre (Claude Code lo simula con `am kill`).
- [ ] Widgets 4 × 2 y 2 × 2 como en `native/frostpom-timer/diseno/`: nada cortado, la hora baja cada segundo, sus botones funcionan con la app cerrada y tocar la hora o los animales abre la app.
- [ ] Reinicia el teléfono con un pomodoro corriendo y espera 2 min después de desbloquear: vuelven la notificación y el aviso del final (si no, Claude Code revisa `adb logcat -s FrostTimer`).
- [ ] Ahorro de batería encendido, app en segundo plano: el aviso del final llega (quizás con un poco de retraso).
- [ ] Inglés: la notificación y los widgets se ven bien.
- [ ] (Más adelante, con avisos push) empiezas en el PC y el celular muestra la notificación sola.

## 8. Lo que tienes que hacer tú

1. Tener Android Studio actualizado (ya lo tienes) y abrir el proyecto después de `npm run android:actualizar`.
2. Probar en tu celular con la lista de arriba.
3. **En Play Console no hay declaraciones nuevas:** sin servicio en primer plano y sin `USE_EXACT_ALARM`, no hay formularios especiales. Sí hay que actualizar las capturas de la ficha con el widget.

## 9. Decisiones para aprobar

1. **¿Programarla con Claude Code en tu PC?** (Recomendado: así se compila y se prueba sola.)
2. **Tamaños del widget:** 4 × 2 y 2 × 2 (recomendado), ¿o solo 4 × 2?
3. **¿Está bien** que el pingüino de la barra del widget se mueva solo con los cambios (y cada 15 min), mientras la hora sí baja cada segundo?
4. **¿Pedir el permiso de alarmas exactas** (con una explicación) para que el aviso del final sea puntual? (Recomendado: sí, una vez, después del primer pomodoro.)
5. **El arte del widget:** ¿uso tu `artico-amigos.webp` (los animales en la fogata), o tienes una versión del mockup sin textos ni botones (solo el fondo y los animales) para usarla tal cual?

## 10. Cómo quedó (v4.5.0 + el complemento listo para compilar)

- **Contrato entre la web y el teléfono** (complemento `FrostTimer`):
  - `update(estado)`: modo, si corre o está en pausa, hora del fin, lo que falta, el número del bloque, las duraciones (para saltar con la app cerrada), tu compañero, el tema y los textos en el idioma de la app. Solo se envía cuando algo cambia.
  - `getPendingActions()`: los botones tocados `{ act, at, block }` (empezar, pausar, continuar, saltar, reiniciar, terminar), en orden. La app los aplica a su hora y solo si siguen siendo del mismo bloque.
  - Evento `actionsPending`: con la app abierta, el botón se aplica enseguida.
  - `canScheduleExactAlarms()` y `openExactAlarmSettings()`.
- **El widget, con los límites de Android:** la hora baja cada segundo (cronómetro); la barra con el compañero es un dibujo que se rehace con cada cambio y cada 15 min; ⏮ y ✓ solo aparecen cuando sirven; con el bloque terminado, ▶ abre la app para guardarlo.
- **La fuente de la hora** es Lilita One (como la app) desde Android 8; antes, la del sistema.
- **Comprobado en la nube:** el Kotlin compila contra una versión mínima de Android y Capacitor, sus 4 pruebas pasan, y la parte web pasa 15 comprobaciones con el complemento simulado (`tests/e2e_android.py`, sección F). Lo que falta (compilar con el SDK real y probar en el celular) es lo que hará Claude Code en tu PC.
