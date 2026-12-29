# FrostPom: Pomodoro Timer (v6.0.0)

> Antes se llamaba **StudyTimer**. Publicada en **https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/**

Pomodoro gamificado para niños y estudiantes, ambientado en el polo. Mientras más estudias (sin pasarte del límite saludable), más subes de rango, desbloqueas compañeros kawaii de edición limitada y **mantienes limpio tu polo**: si dejas de estudiar, el paisaje se llena de esmog, basura y petróleo.

> Este archivo reemplaza al antiguo `README.txt` (puedes borrarlo del repositorio).

**¿Qué sigue?** El paso a paso final de todo (web, Android, Google Play, anuncios, cobros, Microsoft Store) está en [`docs/PASO-A-PASO-FINAL.md`](docs/PASO-A-PASO-FINAL.md).

**(v5.3.0) Código para confirmar el correo:** al crear una cuenta con correo y contraseña llega un código de 6 dígitos; la cuenta solo se termina de crear al escribirlo. Cómo encenderlo en Supabase: [`docs/VERIFICAR-CORREO.md`](docs/VERIFICAR-CORREO.md).

**(v5.2.0) 15 idiomas:** español, inglés, alemán, francés, japonés, coreano, portugués de Brasil, ruso, italiano, indonesio, árabe (de derecha a izquierda), turco, vietnamita, chino simplificado y chino tradicional. Las traducciones están en `js/i18n-en.js` y `js/i18n/<idioma>.js`.

## Cómo probarla en tu computador (Windows)

1. Descomprime la carpeta, por ejemplo en `C:\Users\DELL\OneDrive\Documentos\planner`.
2. Abre una terminal en esa carpeta y ejecuta:

   ```
   cd C:\Users\DELL\OneDrive\Documentos\planner
   python -m http.server 8000
   ```

3. Abre en el navegador: **http://localhost:8000/**

   Ojo: ahora el archivo principal es `index.html`, así que la dirección es solo `/`. Ya no existe `study-planner-timer.html`.

Si ya usabas la v2, la v3 **abre tus datos tal cual** (mismo almacenamiento). Si venías de la v1, la app **trae tu historial automáticamente** y calcula tu rango con lo que ya habías estudiado. Los datos de la v1 no se borran.

> Se necesita `http://localhost` (o https) y no abrir el archivo con doble clic, porque el modo sin conexión y la contraseña de la cuenta requieren un "contexto seguro".

## Qué tiene

**Registro en dos pasos:** primero el nombre de usuario, la contraseña y la nacionalidad (opcional); después, una vista aparte para subir la foto de perfil (opcional, con recorte y zoom). Si no sube foto, la app le asigna un animal al azar; no hay lista de emojis para elegir ni botón de "Sugerir" nombre.

Diseño: paisaje polar simple (montañas en #2d68bc, #749eda y #93c0ed) con pingüinos, un oso polar, un zorro ártico y una foca que caminan, dan salticos y de vez en cuando dicen algo ("¡Cuac!", "¡Grrr!", "¡Yip yip!"). El cielo sigue la hora real (amanecer, día, atardecer y noche) y de noche el oso polar y el zorro ártico asan malvaviscos junto a la fogata y al iglú. El clima cambia cada 3 horas: despejado, nieve ligera, nevando o nevada fuerte. Encima van paneles claros tipo pegatina y botones de videojuego.

| Vista | Para qué sirve |
|---|---|
| **Enfocar** | Temporizador con modos (Mini 15+5, Clásico 25+5, Enfoque 45+10, Profundo 50+10, Largo 60+15) y **Mi ritmo**, donde eliges tus minutos de estudio y descanso. El descanso largo llega solo cada 4 pomodoros. Solo registra *cuánto* estudiaste, no *qué*. Junto al reloj está tu compañero (v4.2): con la tienda le das de comer (corazones al comer), le pones **nombre** (etiqueta sobre su cabeza) y se le nota el hambre (triste, llora); si pasa 3 días en 0 queda una tumba y se revive con 30 gemas. **Siempre encima** (v4.4.1, en el computador con Chrome o Edge): el botón del pin abre una ventanita con el reloj que queda encima de las demás ventanas, con el diseño del widget del autor y sus cinco botones. **Reloj en vivo** (v4.5, cuentas en línea): el mismo pomodoro en todos tus equipos; lo pausas o lo terminas desde cualquiera y se guarda una sola vez. Desde la v4.5.1, los cambios se ven en el otro equipo en 1 o 2 s (avisos al instante con Supabase Realtime). |
| **Premium 👑** | Corona en la barra superior. Modo prueba sin cobro: duración libre, todos los temas, sonidos y tonos, y recordatorios de enfoque. **Regalo de bienvenida (una sola vez):** 1000 gemas para alimentar a la mascota y una mascota de edición limitada que el usuario elige. |
| **Progreso** | Salud de tu polo, rango (Bronce → Leyenda), racha (v4.5.2: el fuego se enciende y crece a los 5, 10, 20, 50 y 100 días; si se apagó ayer, se puede revivir con gemas), misiones diarias, **Tu estudio** (pestañas: gráfica de los últimos 7 días o calendario del mes con los minutos de cada día) e historial (las 5 últimas sesiones, con "Ver más"). |
| **Ranking** | **Ranking global** (`docs/RANKING-GLOBAL.md`): podio y tabla de la semana y la temporada, el servidor mide el tiempo, máximo 4 h al día, aparecen los de 13+ con su nombre de usuario y se puede salir (y borrar los minutos). Con `mode: 'local'`: tu marca y el aviso "llega pronto". |
| **Tienda (en Enfocar)** | El ícono de la bolsa junto al compañero del reloj abre la bandeja de comida. **Arrastra** la comida hasta tu compañero con el mouse o con el dedo (con el teclado: Tab + Enter). 12 comidas de 2 a 8 gemas; la barriguita baja un poco cada hora y cada animal tiene favoritas. Es solo por cariño: no da XP. |
| **Perfil** | Tu personaje, resumen de estadísticas, **compañeros de edición limitada** (se ganan con logros), **foto de perfil** (opcional, solo en tu dispositivo), temas del temporizador (con gemas o Premium), **temporadas** (barra con los días que faltan, (i) con la explicación y tus medallas) y logros. Desde aquí se entra a **Ajustes**. |
| **Ajustes** | Cuenta (en línea: último guardado, y "Cerrar sesión" sin borrar nada; de antes: "Conectar"; (v4.9.0) se puede entrar con Google, Microsoft o Discord: `docs/INICIAR-CON-OTRAS-CUENTAS.md`), (v4.9.0, Android) **Notificación tipo reproductor** (apagada: notificación normal), región y "Eliminar mi cuenta", Premium, sonidos de concentración y tonos, recordatorios, temporizador ("Menos animaciones"), límite saludable diario, ranking y **guardado automático**. |

### Cómo se gana

- **XP:** 1 XP por minuto, más un bono por sesión completa, uno por la primera sesión del día (crece con la racha) y uno por **descansar completo** después de estudiar.
- **Límite saludable:** por defecto 4 h al día. Pasado eso, puedes seguir estudiando, pero ya no suma XP ni ranking.
- **Rangos:** Bronce, Plata, Oro, Platino, Diamante y Maestro (cada uno con III, II, I), y Leyenda con estrellas.
- **Temporadas:** cada 3 meses (ene–mar, abr–jun, jul–sep, oct–dic) empieza una temporada nueva. Tu rango vuelve a Bronce III, ganas gemas según el rango que alcanzaste (de 10 a 100) y queda una medalla en tu perfil. Logros, compañeros, temas, gemas, racha y calendario se conservan; el historial detallado de sesiones viejas se borra. La duración se cambia en `js/config.js → season.months`.
- **Guardado automático:** cada minuto se guarda al instante y el total de cada día queda en el calendario. Ya no hay copias manuales.
- **Gemas:** salen de misiones, logros, subidas de rango, el premio de cada temporada, el regalo de bienvenida de Premium (1000, una sola vez) y los anuncios con recompensa (Android). Al tocar la gema se abre **"¿Necesitas más gemas?"**: ver un anuncio, estudiar un pomodoro o (v4.8.0) **comprar un paquete** con Google Play (60, 330, 700 o 1.500 gemas; solo en la app de Android, con cuenta en línea de 13+). Paso a paso: `docs/GOOGLE-PLAY-BILLING.md`, sección 5b.
- **Salud del polo:** cada día que estudias al menos 45 min el paisaje se mantiene limpio. Cuentan hoy y los últimos 3 días (si vienes de días sin estudiar, 90 min en el día lo dejan al 100 %), y al empezar el polo arranca casi limpio.
- **Compañeros de edición limitada:** 5 personajes (Pingüino, Zorro Ártico, Oso Polar, Oso Marino y Tiburón Martillo). Cada uno se desbloquea con un logro (o uno de ellos como regalo de Premium) y te acompaña en el temporizador, el HUD y el ranking.
- **Pingüino animado:** te saluda al empezar y al completar una sesión, se enamora cuando subes de rango o reclamas una misión, y camina por el paisaje. Si no tienes otro compañero equipado, se queda contigo junto al temporizador.

### Arte

- `assets/companions/` tiene el arte del autor (Pingüino, Oso Polar, Oso Marino, Tiburón Martillo y Zorro Ártico) en WebP de 384 × 384, ya recortado y sin fondo.
- `assets/sprites/` tiene las animaciones del autor. Cada archivo es una tira horizontal de cuadros:
  - pingüino (256 × 256): `pinguino-saludo` y `pinguino-amor` (3 cuadros), `pinguino-camina` (4 cuadros) y `pinguino-quieto` (1 cuadro);
  - `oso-camina` (4 cuadros de 256 × 256);
  - `oso-malvavisco` (5 cuadros de 389 × 320, sin la fogata);
  - `fogata-llama` y `fogata-lenos`: la fogata del mismo dibujo, separada para que la llama titile.
- `assets/food/` tiene las 12 comidas de la Tienda (WebP sin fondo).
- `assets/sounds/` tiene los sonidos de concentración grabados (v4.0.2, de Pixabay: no exige mencionar al autor, pero se agradece en "Acerca de"): Ruido blanco, Lluvia, Ruido marrón, Olas del mar, Fogata y Lluvia y pájaros. Cada uno es un bucle sin corte, todos al mismo volumen (-20 LUFS). Se preparan con `python tools/preparar_sonidos.py CARPETA_CON_LOS_ORIGINALES` (necesita ffmpeg, numpy y scipy); el programa explica paso a paso qué hace. Viento polar y Ruido rosa se generan en el dispositivo (`js/ui/effects.js`).
- Para sumar un compañero nuevo: agrega su arte en `assets/companions/`, su entrada en `js/catalog.js → COMPANIONS` (con el logro que lo desbloquea) y su imagen en `js/ui/companions.js → BUILTIN_IMAGES`.

### Cambiar la imagen de un compañero

1. Guarda la imagen (PNG o WebP con fondo transparente, cuadrada y de 384 × 384 o más) en `assets/companions/`.
2. En `js/config.js`, agrega la ruta en `companionImages`. Por ejemplo: `companionImages: { 'tiburon-ballena': 'assets/companions/tiburon-ballena.webp' }`.
3. Agrega el archivo a la lista `PRECACHE` de `service-worker.js` para que funcione sin conexión.
4. Usa solo imágenes que puedas publicar: hechas por ti, encargadas con cesión de derechos o generadas con una herramienta cuyos términos permitan el uso comercial.

## Estructura

```
index.html              Estructura de las vistas (carga un solo módulo: js/main.js)
manifest.webmanifest    Datos para instalarla como app
service-worker.js       Modo sin conexión
_headers                Encabezados de seguridad para cuando la publiques en la web
package.json            Solo para `npm test` (no hay dependencias)
css/                    Estilos, en este orden (el mapa de dónde vive cada cosa está al principio de tokens.css)
  tokens.css            Variables: colores, bordes, sombras y medidas (tema claro y oscuro)
  base.css              Letras, la página y los campos del navegador
  layout.css            El contenedor, las vistas y sus rejillas
  components.css        Una sección por componente (barra de arriba, reloj, compañero, tienda, ventanas…)
  scenery.css           El paisaje de fondo, los animales y el paisaje de entrar
  utilities.css         Ayudas sueltas, pausas de rendimiento y "Menos animaciones"
  legal.css             Solo las páginas de privacidad, normas y eliminar cuenta
js/                     Lógica pura: sin DOM, se prueba en Node
  config.js             Configuración pública (aquí NUNCA van secretos)
  util.js               Fechas, formatos, limpieza de texto
  game.js               Reglas del progreso: rangos, XP, rachas, misiones, logros, salud del polo
  catalog.js            Lo que se elige o se posee: temas, compañeros, modos, sonidos, regiones, Premium
                        y effectivePrefs(): qué está EN EFECTO ahora (única fuente de verdad)
  identity.js           Apodos, avatares, filtro de nombres de usuario, países
  timer.js              Reloj del bloque (pausas, hora real de fin)
  session.js            El bloque en curso: reloj + guardado + coordinación entre pestañas
  engine.js             Aplica sesiones, misiones y compras al estado y devuelve "eventos"
  storage.js            Única puerta a localStorage: validación y migración desde la v1
  season.js             Temporadas: fechas, nombre, premio y resumen
  weather.js            Clima del polo (cambia cada 3 horas, igual para toda la región)
  voices.js             Onomatopeyas de los animales según el momento
  pet.js                Tienda: comidas, barriguita de tu mascota y sus favoritas
  ui/feeding.js         Bandeja de comida en Enfocar: arrastrar y soltar (Pointer Events)
  ui/photo.js           Foto de perfil: recorte, zoom y sin datos ocultos (EXIF)
  security.js           Contraseña de la cuenta (PBKDF2 + bloqueo por intentos)
  leaderboard.js        Ranking local (tu marca, sin bots)
  board.js              Ranking global: sesión de Supabase, pomodoros medidos por el servidor
  sync.js               Cuentas en línea: qué se sube (todo menos la foto) y qué se trae
  cloud.js              Supabase: cuentas, recuperar la contraseña y llamadas al servidor
  captcha.js            CAPTCHA de Cloudflare Turnstile (apagado hasta poner la clave del sitio; v4.5.2: se pide mientras escribes)
  ads.js, ad-rules.js   (v4.5.3) Anuncios de AdMob (solo Android, 13+; apagados hasta tener AdMob): docs/ANUNCIOS.md
  play-billing.js       (v4.7.0) Premium con Google Play (RevenueCat; apagado hasta configurarlo): docs/GOOGLE-PLAY-BILLING.md
  main.js               Arranque, navegación y eventos globales
  ui/                   Interfaz (un archivo por vista o pieza)
    context.js          Dueño del estado en pantalla: state, mutate(), session
    dom.js, feedback.js Ayudantes de DOM; toasts y diálogos
    widgets.js          Piezas repetidas: avatar, banderas, buscador de país, botones de modo
    focus.js            Enfocar (temporizador)        progress.js / activity.js  Progreso
    profile.js          Perfil                        ranking.js                 Ranking
    settings.js         Ajustes                       account.js                 Cuenta e inicio
    cloud-ui.js         Iniciar sesión, conectar, cerrar sesión            board-ui.js   Ventanas del ranking
    premium.js, sound.js, reminders.js, hud.js, celebrations.js
    streak.js           (v4.5.2) La racha: el fuego que se enciende, crece y se congela; revivirla
    ads-ui.js           (v4.5.3) Los anuncios en la tienda, la racha, el descanso y Ajustes
    effects.js, emblems.js, companions.js, scenery.js   Sonidos, emblemas, arte y paisaje
assets/                 Fuentes (licencia OFL, incluidas), íconos, arte y sonidos (assets/sounds/)
logos/                  (v4.7.2) Tus logos (Navidad, normal, pico cerrado); no viajan en la app
tools/                  preparar_sonidos.py: recorta, vuelve bucle e iguala el volumen de los sonidos
                        iconos.py (v4.7.2): cambia el logo de toda la app (python tools/iconos.py normal)
                        arte_widget.py (v4.7.2): el arte de los widgets y de la notificación de Android
server/supabase/        Base de datos del ranking global y de las cuentas en línea + pruebas
  functions/            (v4.7.0) Edge Functions de Premium: rc-webhook y premium-sync (y pegar-en-supabase/)
tests/                  Pruebas automáticas
docs/                   Seguridad, cambios y hoja de ruta
```

## Pruebas

```
npm test                                             # 138 pruebas de la lógica y de las Edge Functions (Node 18+)
python tests/e2e_smoke.py http://localhost:8000/     # recorrido en navegador (opcional, ver el archivo)
python tests/e2e_ingles.py http://localhost:8000/    # toda la app en inglés: avisa si queda texto en español
python tests/e2e_racha.py http://localhost:8000/     # (v4.5.2) la racha: se enciende, crece, se apaga y se revive
python tests/e2e_anuncios.py http://localhost:8000/  # (v4.5.3) anuncios con AdMob simulado: menores nunca, límites, descanso
python tests/e2e_play.py http://localhost:8000/      # (v4.7.0) Premium con Google Play (RevenueCat y Supabase simulados)
python tests/e2e_recuperar.py http://localhost:8000/ # recuperar contraseña por correo (simula Supabase)
python tests/e2e_cobro.py http://localhost:8000/     # cobro de Premium con Microsoft Store (simulado)
python tests/e2e_ranking.py http://localhost:8000/   # ranking global con un Supabase simulado
python tests/e2e_cuentas.py http://localhost:8000/   # cuentas en línea con un Supabase simulado
python tests/e2e_verificar.py http://localhost:8000/ # (v5.3.0) el código para confirmar el correo (Supabase simulado con "Confirm email" encendido)
python tests/e2e_sonidos.py http://localhost:8000/   # sonidos grabados: bucle sin corte y sin internet
python tests/e2e_captcha.py http://localhost:8000/   # CAPTCHA con Supabase y Turnstile simulados
python tests/e2e_android.py http://localhost:8000/   # reportar y ocultar, normas, borrar cuenta y app de Android (simulada)
python tests/e2e_mascota.py http://localhost:8000/   # v4.2: corazones, hambre, tumba, revivir y nombre de tu compañero
python tests/e2e_encima.py http://localhost:8000/    # v4.4.1: "Siempre encima" (la ventanita con el reloj)
python tests/e2e_multidispositivo.py http://localhost:8000/  # v4.5: la misma cuenta en dos navegadores (reloj en vivo y mezcla)
python tests/e2e_accesibilidad.py http://localhost:8000/  # (v5.0.0) accesibilidad con axe-core (81 pantallas)
python tests/store_check.py http://localhost:8000/   # lista para Microsoft Store: manifiesto, instalable,
                                                     # sin conexión, 8 tamaños de ventana y accesibilidad (axe)
npm run test:visual                                  # v4.3.3: fotos de cada pantalla comparadas con las aprobadas
                                                     # (guía: docs/PRUEBAS-VISUALES.md)
```

Para las pruebas del servidor (ranking, cuentas en línea, reloj en vivo y Premium) necesitas PostgreSQL: `server/supabase/test/run_local.sh`. También aplica el esquema dos veces y ensaya una copia y su restauración.

Los ajustes de interfaz de diciembre (fábrica, «Tu cuenta», Premium, llama y reflejo) se prueban con `python tests/e2e_interfaz.py http://localhost:8000/`.

## App de Android (Google Play)

Con Node 22+ y Android Studio: `npm install`, `npm run android:crear` y `npm run android:abrir`. Paso a paso completo: [`docs/GOOGLE-PLAY.md`](docs/GOOGLE-PLAY.md).

La notificación en curso y el widget (fase 5) están en `native/frostpom-timer/`, listos para compilar con Claude Code en tu PC: [`native/frostpom-timer/LEEME.md`](native/frostpom-timer/LEEME.md).

## Publicar en Microsoft Store

Sigue `docs/MICROSOFT-STORE.md`: GitHub Pages, cuenta individual en Partner Center, reservar el nombre, PWABuilder y envío. El texto de la ficha y las respuestas de clasificación por edad están en `docs/microsoft-store/FICHA.md`.

## Documentación

- [`docs/PROXIMOS-PASOS.md`](docs/PROXIMOS-PASOS.md): **qué hacer ahora**, en orden, hasta tener la app en Microsoft Store.
- [`docs/COPIA-DE-SEGURIDAD.md`](docs/COPIA-DE-SEGURIDAD.md): **copia de seguridad manual** de Supabase (plan gratis) desde Windows, y cómo restaurarla.
- [`docs/CAPTCHA.md`](docs/CAPTCHA.md): **encender el CAPTCHA** (Cloudflare Turnstile) en orden, sin dejar a nadie por fuera.
- [`docs/GOOGLE-PLAY.md`](docs/GOOGLE-PLAY.md): **publicar en Google Play** (v4.1): proyecto de Android, prueba en tu celular, firma, ficha (`docs/google-play/FICHA.md`), prueba cerrada y producción.
- [`native/frostpom-timer/LEEME.md`](native/frostpom-timer/LEEME.md): **(v5.1.0) la notificación de enfoque que volvía sola**: causa raíz, arreglo y cómo probarlo con `adb`. Novedades de la 5.1.0 (íconos, modo liviano, nieve en otro hilo): `docs/CAMBIOS-v3.md`.
- [`docs/google-play/PRODUCCION.md`](docs/google-play/PRODUCCION.md): **(v5.0.0) lanzamiento**: respuestas para "Solicitar acceso a producción", novedades de la versión y pasos para publicar.
- [`docs/LANZAMIENTO-LEGAL.md`](docs/LANZAMIENTO-LEGAL.md): **(v5.0.0) revisión legal y de accesibilidad**: privacidad, términos, cookies, reembolsos, consentimiento, accesibilidad (axe-core), afirmaciones, derechos de imágenes, leyes y riesgos.
- [`docs/PRUEBA-DE-SEGURIDAD.md`](docs/PRUEBA-DE-SEGURIDAD.md): preparar una **prueba de seguridad** externa en un proyecto aparte.
- [`docs/TIENDAS-MOVILES.md`](docs/TIENDAS-MOVILES.md): **llevar FrostPom a Google Play y App Store** paso a paso (Capacitor, costos, prueba cerrada de 12 personas, revisión de Apple).
- [`docs/CUENTAS-EN-LINEA.md`](docs/CUENTAS-EN-LINEA.md): **cuentas en línea (v4.0)**: qué correr en Supabase antes de publicar, cómo probarlas y cómo atender pedidos de copia o borrado de datos.
- [`docs/MULTI-DISPOSITIVO.md`](docs/MULTI-DISPOSITIVO.md): **tu cuenta en todos tus aparatos (v4.5)**: el reloj en vivo, un pomodoro guardado una sola vez y la mezcla del progreso sin pérdidas. La sección 10 explica los avisos al instante (v4.5.1) y qué activar en Supabase.
- [`docs/GOOGLE-PLAY-BILLING.md`](docs/GOOGLE-PLAY-BILLING.md): **(v4.7.0) cobrar Premium en Android** con Google Play y RevenueCat: tus decisiones, cómo funciona y el paso a paso (Play Console, Google Cloud, RevenueCat y Supabase).
- [`docs/OPERACION.md`](docs/OPERACION.md): **operar FrostPom**: objetivos, alertas, cambio de claves, limpieza mensual y qué hacer ante un incidente.
- [`docs/PUBLICAR.md`](docs/PUBLICAR.md): **(v6.0.0) publicar la web empaquetada**, en GitHub Pages y en Cloudflare Pages (con los encabezados de seguridad).
- [`docs/ANUNCIOS.md`](docs/ANUNCIOS.md): **(v4.5.3) anuncios de AdMob**: tus decisiones, quién los ve (nunca menores de 13), reglas de Google Play para apps con niños y el paso a paso para encenderlos.
- [`docs/DIAGNOSTICO-CUENTAS.md`](docs/DIAGNOSTICO-CUENTAS.md): **(v4.5.1)** por qué fallaban el inicio de sesión y el ranking en la prueba cerrada, consultas de solo lectura para revisar una cuenta y cómo unir a mano un caso roto.
- [`docs/ANDROID-NOTIFICACION-WIDGET.md`](docs/ANDROID-NOTIFICACION-WIDGET.md): **la notificación en curso y el widget de Android (fase 5)**.
- [`docs/RANKING-GLOBAL.md`](docs/RANKING-GLOBAL.md): **encender el ranking global** paso a paso (Supabase, SQL, moderación y limpieza).
- [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md): cómo se protegen los datos hoy y qué hacer antes de lanzar.
- [`docs/CAMBIOS-v3.md`](docs/CAMBIOS-v3.md): reorganización del código y errores corregidos en la v3.
- [`docs/CAMBIOS-v2.md`](docs/CAMBIOS-v2.md): errores que tenía la v1 y cómo se corrigieron.
- [`docs/HOJA-DE-RUTA.md`](docs/HOJA-DE-RUTA.md): pasos para llegar a App Store y Play Store, e ideas.
- Planes de la v4.4.1 (ya hechos): [`docs/MULTI-DISPOSITIVO.md`](docs/MULTI-DISPOSITIVO.md) (tu cuenta en todos tus aparatos, con el reloj en vivo), [`docs/ANDROID-NOTIFICACION-WIDGET.md`](docs/ANDROID-NOTIFICACION-WIDGET.md) (notificación tipo Spotify y widget) y [`docs/GOOGLE-PLAY-BILLING.md`](docs/GOOGLE-PLAY-BILLING.md) (cobrar Premium en Android, v4.7.0).
