# Seguridad y privacidad de FrostPom

Este documento explica qué protege la app hoy, cuáles son sus límites honestos y qué falta antes de lanzarla en las tiendas. La idea central es simple: **el dato más seguro es el que nunca se recolecta.**

## 1. Lo que la app NO recolecta (minimización de datos)

- **No pide nombre real ni ubicación.** Pide mes y año de nacimiento, que nunca salen del dispositivo. **El correo es obligatorio solo para las cuentas en línea (13+, v4.0)**; para los menores de 13 es opcional y solo sirve para recuperar la contraseña (ver más abajo). Cada quien crea su nombre de usuario (pasa por un filtro de groserías e insultos, y el registro recuerda no usar uno que revele quién eres). El avatar es un animal asignado al azar, un compañero ganado o una foto opcional que no sale del dispositivo.
- **No registra en qué estudias.** Se eliminó la materia y la meta de cada sesión: solo se guarda cuánto tiempo estudiaste y cuándo. Al migrar desde la v1, tampoco se traen las materias ni las notas antiguas.
- **Un solo servicio externo:** Supabase (cuentas en línea, correo de recuperación y ranking; `js/cloud.js`), que envía los códigos por correo con Brevo. Ni analítica, ni anuncios, ni CDNs, ni Google Fonts: las fuentes vienen dentro de la app. Esto es justamente lo que Apple exige para apps infantiles (ver sección 5).

## 1b. Correo de recuperación (v3.7)

- A Supabase va **solo el correo** y una contraseña aleatoria de 48 caracteres que nadie conoce. La contraseña de FrostPom y su huella nunca salen del dispositivo.
- La recuperación usa un **código** (`/auth/v1/recover` + `/auth/v1/verify`). La sesión temporal que devuelve Supabase se cierra enseguida (`/logout`) y no se guarda.
- La app solo envía el código si el correo escrito es **el mismo** que tiene guardada la cuenta (el correo se muestra a medias, `s••••@gmail.com`).
- La clave de `js/config.js` es la **publicable** (pensada para ir en el código). La clave secreta nunca va en la app.
- La CSP (`index.html` y `_headers`) solo permite conectarse a `https://tcxdmziakgppabwyrydd.supabase.co`.
- Límite honesto: quien tenga acceso al equipo y sepa usar las herramientas de desarrollador podría cambiar el correo guardado en el dispositivo. Igual que antes, los datos locales no son una caja fuerte; el código protege contra quien **no** tiene el equipo.

## 1c. Cuentas en línea (v4.0)

- Solo para **13 años o más**. Se crean con `/auth/v1/signup` (correo + contraseña de FrostPom). Supabase guarda la contraseña cifrada con bcrypt; en el dispositivo sigue la huella PBKDF2 para entrar sin internet.
- Se sube **un solo documento** con el progreso (`private.saves`, máximo 1 MB). Antes de subirlo, la app le quita la **foto** y la **cuenta local** (huella de la contraseña y fecha de nacimiento), y el servidor (`save_progress`) las vuelve a quitar. Una prueba de SQL y otra de la app verifican que la foto nunca llega.
- Cada persona solo puede leer y escribir **su** documento: las funciones usan `auth.uid()` y rechazan las cuentas anónimas (`require_account`). Las tablas siguen sin acceso directo.
- Conflictos entre dos equipos: cada guardado lleva una versión; si no coincide, el servidor responde `save_conflict` y (v4.5) la app junta los cambios de los dos con la mezcla de tres copias (`js/merge.js`); lo que se sube siempre pasa por `validateState` y el servidor sigue quitando la cuenta local y la foto.
- (v4.5) Reloj en vivo: `get_timer`, `set_timer` y `claim_block` son solo para cuentas con correo (`private.require_account`), validan el estado (objeto de máximo 2 KB, modo, estado y duración válidos), corrigen horas en el futuro o de hace más de 1 día y tienen límite de uso (30 cambios por minuto, 500 bloques anotados). No guardan identificadores del aparato.
- "Eliminar mi cuenta" llama a `delete_my_cloud_account()`, que borra el progreso, el ranking y el usuario de `auth.users` (todo con `on delete cascade`).
- (v5.3.0) **El correo se confirma con un código.** Con "Confirm email" encendido en Supabase, una cuenta con correo solo se termina de crear cuando la persona escribe el código que llegó a ese correo: nadie puede usar un correo ajeno. Si alguien había empezado una cuenta con tu correo sin confirmarla, al confirmar tú queda **tu** contraseña. Las cuentas que se crearon antes con correos ajenos se borran a mano (`docs/VERIFICAR-CORREO.md`, sección 4).

## 1e. CAPTCHA (v4.0.3)

- **Cloudflare Turnstile** protege crear cuentas (con correo y anónimas), entrar con contraseña y pedir códigos, también volver a pedir el de confirmar el correo (`/resend`, v5.3.0) (`js/captcha.js`, `js/cloud.js`). Supabase verifica cada token con la clave secreta, que vive solo en Supabase.
- Se carga solo cuando hace falta y solo desde `https://challenges.cloudflare.com` (CSP: `script-src` y `frame-src`; Trusted Types: la regla `st-captcha` acepta únicamente esa dirección).
- Cada token sirve una vez: la app pide uno nuevo por llamada. Renovar la sesión y `/verify` no lo necesitan.
- Las cuentas de menores de 13 nunca cargan Turnstile.
- Junto con el CAPTCHA, **no** actives el bloqueo de IP de las claves SMTP en Brevo: Supabase envía desde direcciones que cambian, y los códigos dejarían de llegar.

## 1f. Reportar nombres y app de Android (v4.1)

- **Reportes:** `report_name()` exige sesión, acepta solo 4 motivos, guarda uno por persona y nombre, permite 20 al día y **no revela** si el nombre existe ni si ya se ocultó. Con 3 personas distintas el nombre se oculta hasta que el dueño lo revise (`private.report_summary()`, `private.hide_name()`). La tabla no se puede leer desde afuera (probado).
- **Ocultar a una persona** se guarda solo en el dispositivo (`st2_board_hidden`), sin avisarle a nadie.
- (v6.0.0) **La sesión en Android va cifrada.** El token de Supabase se guarda cifrado con AES-GCM y una clave que vive en el **Keystore** del teléfono (`SecureStore.kt`, `openVault` en `js/board.js`): ya no está en `localStorage`. Si el teléfono no puede, sigue como antes, para que nadie pierda su sesión. En la web el navegador no tiene un lugar así: el token sigue en `localStorage`, protegido por la CSP y Trusted Types.
- **App de Android:** el mismo código y la misma CSP. El puente de Capacitor entra antes que la página (`addDocumentStartJavaScript`), sin necesitar `unsafe-inline`; `@capacitor/core` va copiado en `js/vendor/` (sin `eval` ni `innerHTML`) y solo se carga dentro de la app. Solo se puede navegar dentro de la app a `challenges.cloudflare.com` (`allowNavigation`); todo lo demás se abre en el navegador del teléfono. La llave de firma (`.jks`) nunca va al repositorio (`.gitignore`).

## 1g. Avisos al instante, cuentas y nombres (v4.5.1)

- **Avisos al instante (Supabase Realtime):** cada cuenta escucha solo su canal privado `frostpom:<id>`. Lo exige la política de `realtime.messages`, y nadie puede enviar por ese canal desde la app. El aviso solo lleva un número de versión y el número al azar de la acción. Aun si llegara uno falso, la app le pregunta al servidor, que es el que manda. La CSP permite `wss://` solo al proyecto de Supabase. En **Realtime → Settings**, apaga "Allow public access".
- **`account_status()`** solo responde sobre TU cuenta (con tu sesión). Para saber si un correo tiene cuenta no existe ninguna función pública. Así, nadie puede averiguar con la app si el correo de otra persona (por ejemplo, de un niño) tiene cuenta. Por eso, "no coinciden" explica los dos casos en vez de decir cuál es. **Límite honesto (dic. 2026):** al *crear* una cuenta la app sí avisa «Ese correo ya tiene una cuenta», para que la persona sepa que debe entrar. Quien pruebe un correo ajeno en ese formulario lo vería; lo frenan el CAPTCHA y los topes de Supabase.
- **Pasar tu lugar del ranking** entre sesiones sigue necesitando las dos sesiones en el mismo equipo (códigos de un solo uso). La unión a mano (`private.move_name`) es solo para el dueño en el SQL Editor, después de confirmar que el nombre es de esa persona.
- **Filtro de nombres más fuerte** (`js/identity.js` y el mismo en el servidor). Compara también la forma "sonora", las letras de otros alfabetos y una lista amplia (sexual, drogas, odio, violencia, autolesiones, criminales y abusadores conocidos), con una lista de permitidos. Los nombres viejos que no pasan se esconden solos (`private.review_names()`), y la persona debe elegir otro sin perder su cuenta.

## 1d. Cobro de Premium (v3.8, apagado por ahora)

- El pago lo hace **Microsoft Store** (Digital Goods API + Payment Request API, `js/billing.js`). La app nunca ve la tarjeta.
- Al abrir la app se pregunta a la tienda si la suscripción sigue activa (`listPurchases`) y Premium se ajusta solo.
- Límite honesto: esa revisión ocurre en el dispositivo. Quien sepa usar las herramientas de desarrollador podría "fingir" Premium en su propio equipo. Para algo más fuerte, validar las compras desde un servidor con la *Microsoft Store collection API* (ver `docs/COBRO-PREMIUM.md`, sección 7).

## 2. Protecciones dentro de la app

| Riesgo | Qué hace la app | Dónde |
|---|---|---|
| Inyección de código (XSS) | Nunca se usa `innerHTML`; todo texto entra con `textContent`. Además, la *Content Security Policy* solo permite scripts propios, y *Trusted Types* bloquea en Chrome cualquier intento de insertar HTML. Una prueba automática mete `<img onerror=…>` como nombre en datos manipulados y verifica que se descarta. | `index.html`, `js/ui/dom.js` |
| Datos guardados manipulados | Cada campo se valida (tipo, rango y longitud), también el resumen de cada temporada (el nombre del rango se recalcula, no se confía en lo guardado). Se descartan claves peligrosas (`__proto__`) y caracteres invisibles o de dirección (usados para disfrazar texto). Desde la v3.1 la app no exporta ni importa copias; `exportBackup`/`importBackup` siguen en `storage.js` solo como formato para migrar a la nube. | `js/storage.js`, `js/util.js` |
| Menos datos guardados | Al cambiar de temporada se borra el historial detallado de sesiones; solo queda el total de cada día. | `js/engine.js` (rolloverSeason) |
| Foto de perfil | Se vuelve a dibujar en un lienzo de 256 × 256 (WebP o JPEG), así que **se borran los datos ocultos** de la foto original: ubicación GPS, modelo del teléfono y fecha. Solo se aceptan imágenes WebP, JPEG o PNG en base64, nunca SVG ni enlaces. Se queda en el dispositivo: los demás ven tu animal. **Nunca se sube**, ni siquiera con cuenta en línea (fotos de menores = datos personales sensibles): la app y el servidor la quitan. | `js/ui/photo.js`, `js/storage.js` |
| Eliminar la cuenta | "Eliminar mi cuenta" en Ajustes pide la contraseña (con el mismo bloqueo por intentos) y borra todo lo de la app en el dispositivo y, con cuenta en línea, también la cuenta del servidor. Apple (regla 5.1.1(v)) y Google Play exigen esta opción dentro de la app. | `js/ui/account.js`, `js/ui/cloud-ui.js` |
| Otra persona usa tu progreso en el mismo dispositivo | La cuenta pide contraseña al abrir la app. Se guarda **solo un hash** PBKDF2-SHA256 (210 000 iteraciones y sal aleatoria). Tras 5 intentos fallidos se bloquea, y el bloqueo se duplica con cada nuevo fallo. Desde la v3 el mismo bloqueo aplica al cambiar la contraseña. El control parental con PIN se eliminó en la v2.4. | `js/security.js` |
| Contar dos veces una sesión | Si la app está abierta en dos pestañas, un candado (*Web Locks*) garantiza que solo una registre el final. | `js/session.js` |
| Caché con datos privados | El *service worker* solo guarda archivos de la propia app, solo peticiones GET y solo respuestas correctas. Nunca guarda respuestas de APIs ni de otros dominios. | `service-worker.js` |
| Navegador sin almacenamiento | Si el navegador bloquea el guardado (modo privado o cuota llena), la app no se rompe: funciona en memoria y avisa. Si un guardado falla, los cambios en memoria no se pierden (corregido en la v3). | `js/storage.js` |

### Cambios de la auditoría de diciembre de 2026

- **El servidor falla un rato y no se pierde nada.** Antes, un error pasajero (5xx) al renovar la sesión la cerraba y podía borrar minutos pendientes del ranking. Ahora solo un "no" definitivo (4xx, menos 408 y 429) cierra la sesión o descarta algo (`isFinal` en `js/cloud.js`, usado en `js/board.js`).
- **Progreso dañado.** Si lo guardado no se puede leer, se aparta una copia en `st2_state_damaged` antes de empezar de cero; "Eliminar mi cuenta" también la borra (`js/storage.js`).
- **Abrir con señal pero sin datos.** La app abre con la copia guardada, sin esperar a la red, y nunca mezcla archivos de dos versiones (`service-worker.js`). Una versión nueva se ve la siguiente vez que se abre.
- **Servidor.** `extra_blocked_names` ya tiene *Row Level Security* como las demás tablas, guardar el progreso tiene un tope de 60 por minuto, el ranking nunca devuelve más filas de las pedidas (con empates se pasaba), "Descargar mis datos" incluye los eventos de compra y las Edge Functions cortan a los 10 s si nadie contesta. Para que rija hay que volver a correr `schema.sql` y desplegar las dos funciones.
- Pruebas: `tests/auditoria.test.js`, `tests/e2e_sin_red.py` y `server/supabase/test/tests.sql`.

### Límites honestos

- **El almacenamiento local no está cifrado.** Quien tenga el teléfono desbloqueado y conocimientos técnicos puede ver o editar los datos. Por eso la contraseña local protege de un uso casual, no es una caja fuerte.
- **Por la misma razón, el ranking real no puede calcularse en el teléfono:** cualquiera podría editar sus minutos. El ranking global debe validarse en el servidor (sección 3). En el primer MVP (v3.4) el ranking es solo local y no muestra rivales simulados.
- **El regalo de Premium (1000 gemas y una mascota) se entrega hoy en el dispositivo**, porque Premium está en modo prueba. La copia guardada se valida (solo mascotas que existen, sin repetir, y el regalo pendiente solo si de verdad se activó Premium), pero alguien con conocimientos técnicos podría editarla. Cuando haya cobro real, el estado Premium y el regalo deben venir de la compra validada por la tienda o el servidor, no del dispositivo.
- **En la app nativa** (Capacitor), si algún día guardas un token de sesión, debe ir en el llavero del sistema (Keychain en iOS, Keystore en Android) y no en `localStorage`.

## 3. Servidor del ranking global (`server/supabase/schema.sql`, v3.9)

Está hecho para Supabase (PostgreSQL), y sus reglas se probaron en un PostgreSQL real con `server/supabase/test/tests.sql` (37 comprobaciones, con las de las cuentas en línea y los reportes). La guía para encenderlo es `docs/RANKING-GLOBAL.md`.

1. **Las tablas no se pueden tocar directamente.** Viven en un esquema privado, con *Row Level Security* y sin políticas. El único acceso son funciones con reglas. La prueba verifica que leer o escribir las tablas directamente falla.
2. **El servidor mide el tiempo con su propio reloj.** Al terminar una sesión se acredita el *menor* entre lo que dice la app, lo planeado y el tiempo real que pasó. Cambiar la hora del teléfono o decir "estudié 25 min" a los 10 segundos no sirve, y terminar dos veces la misma sesión tampoco. Esas trampas están probadas.
3. **Hay un límite diario igual para todos (4 h)**, y un máximo de 60 sesiones iniciadas en 24 horas para frenar abusos.
4. **La XP que manda la app se acota.** Solo decide el emblema que se ve en el ranking, y el servidor no acepta más de lo posible con los minutos que él mismo midió (la prueba intenta mandar 1.000.000).
5. **El nombre público es el nombre de usuario**, revisado en el servidor con las *mismas* reglas que en la app: formato y lista de groserías (una prueba unitaria verifica que las dos listas sean idénticas). No se repite, sin importar mayúsculas. El dueño puede ocultar un nombre con `private.hide_name()`, y desde la v4.1 cualquiera con sesión puede reportarlo (con 3 personas se oculta solo).
6. **Todos (13+) aparecen por defecto y cualquiera puede salir** (`show_on_board`). El ranking nunca devuelve identificadores internos.
7. **La edad no sale del dispositivo.** La app pregunta el mes y año de nacimiento, lo guarda solo en el dispositivo y a los menores de 13 ni siquiera los conecta con el servidor. Pueden ver el ranking (sin sesión), pero no aparecen.
8. **Identidad:** con cuenta en línea (v4.0), el ranking usa esa misma cuenta. Las cuentas solo de este dispositivo usan una cuenta **anónima** de Supabase; si agregan su correo de recuperación (o recuperan la contraseña), su lugar pasa a la cuenta con correo mediante un código de un solo uso que dura 10 minutos. Solo quien tiene las dos sesiones puede hacerlo.
9. **Cada persona puede borrar sus datos** desde Ajustes: al salir del ranking puede marcar "Borrar también mis minutos" (`delete_my_account()`), y "Eliminar mi cuenta" borra todo. Desde la v4.0 no hay botón de descargar (el archivo JSON no lo entendía nadie): la copia se pide por correo y el dueño la saca con las consultas de `CUENTAS-EN-LINEA.md`. `export_my_data()` sigue en el servidor por si algún día se quiere volver a ofrecer.
10. **Limpieza:** `private.cleanup(90)` borra las cuentas anónimas sin actividad en 90 días y las sesiones de hace más de 400 días. La política de privacidad lo promete, así que hay que programarla (paso 7 de `RANKING-GLOBAL.md`).

**Reglas de oro con Supabase:**

- La clave **publicable** (`sb_publishable_…`) puede ir en la app: es pública por diseño. La clave **secreta** (`sb_secret_…` o `service_role`) **NUNCA** puede ir en la app, ni en el repositorio, ni en capturas de pantalla.
- El dominio de Supabase ya está en `connect-src` de la *Content Security Policy* (`index.html` y `_headers`).
- CAPTCHA (v4.0.3): la app ya envía el token de Cloudflare Turnstile. Para encenderlo, sigue `docs/CAPTCHA.md` **en orden**: primero la clave del sitio y publicar, después encenderlo en Supabase.
- (v4.7.0) **Premium con Google Play:** el cliente nunca decide si eres Premium. Solo las Edge Functions (`rc-webhook`, `premium-sync`) escriben `private.entitlements`, con la clave secreta de Supabase, después de preguntarle a RevenueCat. `billing_apply()` y `billing_sync_gate()` solo las puede llamar `service_role` (probado en `server/supabase/test/tests.sql`). El webhook se rechaza sin la clave `RC_WEBHOOK_AUTH`, y `premium-sync` solo revisa la cuenta de la sesión (máximo una vez cada 10 s).
- (v4.7.0) **Claves de RevenueCat:** la pública de Android (`goog_…`) va en `js/config.js`. La secreta (`sk_…`) y `RC_WEBHOOK_AUTH` van **solo** en los secretos de las Edge Functions de Supabase. El JSON de la cuenta de servicio de Google va **solo** a RevenueCat. `tools/app-android.mjs` se detiene si encuentra una clave `sk_` en la app.
- (v4.9.1) **Tope de gemas:** las gemas se ganan en el teléfono, así que alguien podría editarlas en su aparato. Lo que sí se impide es que eso llegue a su cuenta en línea y a sus otros aparatos: `save_progress()` solo deja subir las gemas lo que alcance un "presupuesto" (150 por día, hasta 3000 guardadas; 5000 la primera vez que la cuenta guarda) más las gemas **compradas** que RevenueCat verificó con Google (`private.entitlements.purchased_gems`, que escriben las Edge Functions). Gastar gemas nunca se recorta. Si cambias las recompensas del juego (misiones, anuncios, logros), revisa `private.gem_rate_per_day()` y `private.gem_budget_max()` en `schema.sql`; si cambias un paquete de gemas, también `GEM_PACKS` en `server/supabase/functions/_shared/premium.js`.
- (v4.9.1) **Reportes y zona horaria:** solo cuentan los reportes de cuentas con correo de al menos 3 días (nadie esconde un nombre con cuentas anónimas), y la zona horaria del ranking se cambia como mucho una vez cada 7 días (nadie se salta el tope de 4 h al día saltando de zona).
- (v4.9.1) **Otra página no puede meter la app en un marco** (`js/frame-guard.js`): GitHub Pages no manda `frame-ancestors` de `_headers`, así que la app se niega a arrancar dentro de un `<iframe>` ajeno.
- (v4.9.1) **Android: copias de seguridad solo al celular nuevo**, nunca a Google Drive (`android-recursos/res/xml/` y `xml-v28/`, lo pone `tools/app-android.mjs`). En Android 7 y 8 no se puede pedir «solo al celular nuevo», así que ahí no se copia nada (dic. 2026; antes sí iba a la nube). Así la sesión no queda en la nube y quien no tiene cuenta en línea no pierde su progreso al cambiar de celular.

## 4. Si la publicas en la web

El archivo `_headers` (formato de Netlify y Cloudflare Pages) agrega protecciones que no se pueden poner dentro del HTML. Por ejemplo, impide que otra página meta tu app en un marco (*clickjacking*) y obliga a usar https.

## 5. Requisitos de tiendas y leyes: la app es para todo el público

Al ser para todas las edades, la app es de **público mixto**. En la práctica, eso significa:

- **No se publica en la categoría Niños de Apple.** Si la incluyes en el público objetivo de Google Play, aplica la política de Familias para los usuarios menores.
- **Pantalla de edad neutral (v3.9):** la app pregunta el mes y el año de nacimiento sin sugerir una respuesta. Los menores de 13 no se conectan al servidor: ni cuenta en línea (v4.0) ni ranking. Si algún día hay amigos o salas, los menores deben recibir la versión segura: amigos solo por código, sin salas abiertas y con permiso de un adulto.
- **Adolescentes (13 a 17):** por decisión del autor aparecen en el ranking por defecto, con su nombre de usuario, y pueden salir en Ajustes. Lo único público es el nombre de usuario, el país, el animal y los minutos. Conviene revisar con un abogado si en tu país hace falta que, para ellos, el ranking venga apagado o con permiso de un adulto. Cambiarlo es sencillo: la edad mínima es `MIN_AGE` en `js/board.js`, y quién aparece por defecto se decide en `ensureJoined()` de `js/ui/board-ui.js`.

> Esto es orientación técnica, no asesoría legal. Antes de lanzar, conviene revisarlo con un abogado.

- **Apple (categoría Niños):** las apps para niños no pueden incluir analítica ni publicidad de terceros, ni enviar datos a terceros. Si la app permite crear cuentas, también debe permitir borrarlas desde la propia app.
- **Google Play (política de Familias):** hay que declarar todos los datos que se recolectan de niños, no usar identificadores como el ID de publicidad, no pedir ubicación en apps solo para niños y exigir la acción de un adulto antes de que un niño comparta información en funciones sociales. Además, la app debe cumplir COPPA y GDPR.
- **Colombia, Ley 1581 de 2012, artículo 7:** el texto prohíbe tratar datos personales de niños, niñas y adolescentes, salvo los de naturaleza pública. Por lo que sé (verifícalo con un abogado), la Corte Constitucional y el Decreto 1377 de 2013 lo interpretan como permitido solo si responde al interés superior del menor y con autorización de su representante legal. El diseño ayuda a reducir ese riesgo: no pide el nombre real, la fecha de nacimiento no sale del dispositivo, los menores de 13 no se conectan y se recomienda un nombre de usuario que no sea el real.

## 6. Propiedad intelectual

Las tiendas rechazan apps que usan contenido de terceros sin permiso, y esos dueños pueden reclamar.

- **Ya resuelto:** el paisaje, los emblemas, los íconos y cuatro compañeros (Pingüino Ninja, Hielo Gruñón, Tiburón Ballena y Tiburón de Groenlandia) son ilustraciones originales de este proyecto. Se inspiran en el estilo de apps y series conocidas, pero no copian sus personajes.
- **Arte del autor:** el pingüino (y sus sprites), el oso polar (caminando y asando malvaviscos, con su fogata), el oso marino, el tiburón martillo, el zorro ártico y las 12 comidas de la Tienda los proporcionó el autor. Antes de publicar, confirma que tienes los derechos de uso comercial. Si se generaron con una herramienta de IA, revisa sus términos y guarda una copia de la licencia. Las fuentes Lilita One y Nunito usan la licencia SIL Open Font, cuyo texto va incluido en `assets/fonts/`.
- **Necesitan permiso:** personajes de series y apps (Gunther o Jake de Hora de Aventura, el búho o el oso de Duolingo), portadas de libros (como el Álgebra de Baldor), personajes de memes, logotipos y diseños de marcas (como Casio), e imágenes tomadas de Google o de páginas educativas.
- **Puedes usar sin problema:** tus propias fotos, arte que encargues con cesión de derechos e imágenes de dominio público o con licencia CC0.

## 7. Donaciones a causas ambientales

Si vas a decir que parte de los ingresos ayuda a los polos:

- **Primero, un acuerdo real** con una organización, por escrito y con un porcentaje concreto. Anunciar una donación que no existe o que no se puede comprobar es publicidad engañosa.
- **Apple** solo permite recolectar donaciones dentro de la app a organizaciones sin ánimo de lucro aprobadas. Si no, la donación debe hacerse fuera de la app (por ejemplo, en Safari). **Google Play** tiene reglas parecidas para las apps que recaudan dinero para causas.
- **Lo más seguro:** que la empresa done una parte de sus ingresos por su cuenta y lo informe con transparencia (informe anual, certificados), sin pedirles dinero a los niños.

## 8. Lista de verificación antes de lanzar

> (v5.0.0) La revisión completa antes de producción, con lo que ya se hizo y lo que falta, está en `docs/LANZAMIENTO-LEGAL.md`.

- [ ] Decidir el público (solo niños, mixto o estudiantes mayores) y si habrá cuentas.
- [ ] Publicar una política de privacidad en lenguaje simple (es obligatoria en ambas tiendas).
- [ ] Llenar la "etiqueta de privacidad" de Apple y la sección "Seguridad de los datos" de Google.
- [ ] Cuentas: borrado desde la app (ya existe en la app y en el servidor, también para las cuentas en línea). Para los menores de 13 no hay cuenta en línea; para 13 a 17, revisar con un abogado si hace falta consentimiento del adulto.
- [ ] Mantener cero SDKs de terceros (analítica, anuncios, crash reporting) o usar solo los certificados para niños.
- [ ] Revisar que la clave `service_role` (y, desde la v4.7.0, la secreta de RevenueCat `sk_…` y el JSON de la cuenta de servicio de Google) no estén en ningún archivo del repositorio.
- [ ] Confirmar que toda imagen agregada a `assets/companions/` tiene permiso de uso.
- [ ] Repetir las pruebas: `node --test tests/logic.test.js`, `tests/e2e_smoke.py`, `tests/e2e_ranking.py`, `tests/e2e_cuentas.py` y `server/supabase/test/run_local.sh`.

## Accesibilidad: movimiento

Antes, si Windows, macOS, Android o iOS tenían activado "reducir movimiento" (en Windows: *Efectos de animación* apagado), la app detenía todas las animaciones sin avisar, y parecía que el fondo estaba roto. Desde la v3.1 el control es **"Menos animaciones"** en Ajustes. Si el sistema pide menos movimiento, la app lo avisa una vez y dice dónde está ese ajuste. Así se cumple WCAG 2.2.2 ("Pausar, detener, ocultar"): el movimiento automático se puede detener.

## (v6.0.0) Correos que ya tienen cuenta

Al crear una cuenta o al tocar "Conectar", la app responde igual si el correo ya estaba registrado o si es nuevo: siempre abre la ventana del código. Antes decía "Ese correo ya tiene una cuenta", y cualquiera podía usar eso para saber si otra persona usa FrostPom.
