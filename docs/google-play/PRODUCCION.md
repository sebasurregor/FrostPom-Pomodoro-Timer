# FrostPom en producción (v5.0.0)

Guía para pasar de la prueba cerrada a producción en Google Play: las respuestas del formulario "Solicitar acceso a producción", las novedades de la versión y los pasos para publicar.

> Las respuestas salen de lo que pasó en la prueba cerrada (noviembre de 2026). **Léelas antes de pegarlas:** si algo no es exactamente así, cámbialo. Google revisa que lo que dices coincida con lo que vio en la prueba.

---

## 1. Formulario "Solicitar acceso a producción"

Cada respuesta cabe en el límite de 300 caracteres del formulario.

### Paso 1 de 3. Información sobre tu prueba cerrada

**¿Cómo reclutaste usuarios para tu prueba cerrada?**

```text
Invité a amigos, familiares y compañeros de la universidad. Les expliqué la app en persona y por WhatsApp, les envié el enlace de inscripción de Google Play y les pedí que la usaran para estudiar y me contaran todo lo que fallara o les costara entender.
```

**¿Cómo de fácil te ha resultado reclutar testers?** Difícil.

**Describe las interacciones que has recibido de los testers durante la prueba cerrada**

```text
Usaron las funciones principales: el temporizador pomodoro, las cuentas en celular y computador, el ranking global, la mascota, la tienda de gemas y las notificaciones. El uso fue el de un usuario real: sesiones de estudio de verdad y la misma cuenta en dos aparatos, como esperamos.
```

**Resume los comentarios que has recibido de los testers e indica cómo los has recogido**

```text
Los recogí por WhatsApp, con capturas de pantalla, y en persona. Reportaron: progreso que no aparecía entre celular y computador, errores al iniciar sesión, nombres ofensivos en el ranking, lentitud, una notificación que se abría sola y precios mal configurados.
```

### Paso 2 de 3. Sobre tu aplicación

Google cambia a veces el texto de las preguntas; usa la respuesta que corresponda.

**¿Quién es el público objetivo de tu aplicación?**

```text
Estudiantes de colegio y universidad, y cualquier persona que quiera concentrarse mejor al estudiar o trabajar. La app está en español e inglés. Los menores de 13 usan una cuenta solo en su teléfono, sin datos en línea ni anuncios.
```

**Describe cómo tu aplicación ofrece valor a los usuarios**

```text
FrostPom convierte el estudio en un juego: un temporizador pomodoro con rangos, misiones, logros y una mascota que se cuida estudiando, más un ranking global con un límite saludable de 4 horas al día. El progreso se guarda en línea y se comparte entre celular y computador.
```

**¿Cuántas instalaciones esperas en el primer año?** Elige la opción más baja. Sin presupuesto de anuncios es lo realista, y no cambia nada de tu cuenta.

### Paso 3 de 3. Preparación para la fase de producción

**¿Qué cambios has hecho en tu aplicación a partir de lo que aprendiste en la prueba cerrada?**

```text
Arreglé la sincronización de cuentas entre aparatos y el reloj en vivo, reforcé el filtro de nombres del ranking, hice la app más rápida, cambié la notificación, aclaré los errores de contraseña, corregí los precios y agregué entrar con Google, Microsoft y Discord.
```

**¿Cómo has decidido que tu aplicación está lista para la fase de producción?**

```text
Corregí todos los errores que reportaron los testers y los volví a probar en mi celular Android. Además, 135 pruebas automáticas y las pruebas de punta a punta pasan, hice una revisión de seguridad del código y del servidor, y probé compras, anuncios y cuentas.
```

Google suele responder en **7 días o menos**. Mientras tanto, deja a tus testers inscritos.

---

## 2. Novedades de la versión 5.0.0

Van en **Producción → Crear versión → Notas de la versión** (máximo 500 caracteres por idioma).

```text
<es-419>
¡FrostPom ya está disponible para todos!
• Temporizador pomodoro con rangos, misiones, logros y tu mascota polar.
• Ranking global con un límite saludable de 4 horas al día.
• Tu progreso en el celular y en el computador.
• Entra con tu correo, Google, Microsoft o Discord.
• Premium mensual, anual o de por vida.
Gracias a todos los que probaron la app y nos ayudaron a mejorarla.
</es-419>
<en-US>
FrostPom is now available for everyone!
• Pomodoro timer with ranks, missions, achievements and your polar pet.
• Global leaderboard with a healthy 4-hour daily limit.
• Your progress on your phone and your computer.
• Sign in with email, Google, Microsoft or Discord.
• Monthly, yearly or lifetime Premium.
Thanks to everyone who tested the app and helped us improve it.
</en-US>
```

Si tu ficha usa otros idiomas (por ejemplo `es-ES` en vez de `es-419`), cambia la etiqueta por la que muestra Play Console.

---

## 3. Pasos para publicar

1. **Claves.** Vuelve a pegar en `js/config.js` tu `captcha.siteKey` (0x…) y tu `premium.play.revenueCatKey` (goog_…). El zip sale con las dos vacías, como siempre.
2. **app-ads.txt.** Abre `https://sebasurregor.github.io/app-ads.txt` en el navegador: debe mostrar tu línea de AdMob (`docs/ANUNCIOS.md`, 5.1, punto 6). Sin ese archivo, AdMob muestra menos anuncios.
3. **GitHub.** `git push` (la web y la política de privacidad).
4. **Android.** `npm run android:actualizar`. La línea **[OK]** debe decir `Versión de la app: 5.0.0 (versionCode 50000)` y `AdMob: tu ID de app`. Genera el `.aab` firmado.
5. **Play Console (antes de enviar):**
   - Contenido de la app → **Anuncios**: "Sí, contiene anuncios".
   - **ID de publicidad**: "Sí", para "Publicidad o marketing".
   - **Seguridad de los datos**: lo de AdMob (`docs/google-play/FICHA.md`) y, en **Nombre**, el propósito "Administración de la cuenta".
   - (v5.0.0, revisión legal) **Detalles de la cuenta de desarrollador**: correo, teléfono y sitio web; y el **estado de comerciante** de la Unión Europea (vendes Premium y gemas: eres comerciante). Detalle en `docs/LANZAMIENTO-LEGAL.md`, punto 17.
   - **Nombre de la ficha:** se mantiene "FrostPom: Pomodoro Timer" (decisión del autor; riesgo en `docs/LANZAMIENTO-LEGAL.md`, punto 20).
   - En **AdMob → Privacidad y mensajería**, que estén publicados los mensajes de GDPR (Europa) y de estados de EE. UU. (punto 4).
6. **Cuando aprueben el acceso:** Producción → **Crear versión** → sube el `.aab` 5.0.0, pega las novedades de la sección 2 y envíala a revisión. Puedes publicar para el 100 % o empezar con un porcentaje (por ejemplo 20 %) y subirlo después.
7. **AdMob:** cuando la app ya esté en Play, en AdMob → Apps → FrostPom → **Vincular a una tienda de apps**. Los primeros días puede haber pocos anuncios mientras AdMob revisa la app.

**Nunca toques tus propios anuncios reales**: AdMob puede suspender la cuenta. Para probar, pon `testing: true`, compila en tu celular y vuelve a `false` antes del `.aab` de producción.

---

## Fuentes

- Google Play, requisitos de prueba para cuentas personales nuevas: https://support.google.com/googleplay/android-developer/answer/14151465
- AdMob, app-ads.txt: https://support.google.com/admob/answer/9363762
- AdMob, vincular la app a una tienda: https://support.google.com/admob/answer/3034835
