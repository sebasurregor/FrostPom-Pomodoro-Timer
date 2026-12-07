# FrostPom: revisión legal y de accesibilidad antes de producción (v5.0.0)

Revisión del 2 de diciembre de 2026, punto por punto, sobre el código de la v5.0.0. Cada punto dice cómo estaba, qué se hizo y qué te toca a ti.

> **No soy abogado.** Esta revisión sigue las reglas de Google Play, la Ley 1581 de 2012 y el Decreto 1377 de 2013 (datos personales) y la Ley 1480 de 2011 (consumidor) de Colombia, y las pautas de accesibilidad WCAG 2.2. Antes de crecer (o si recibes un reclamo), pide a un abogado que revise `terminos.html` y `privacidad.html`.

## Resumen

| # | Punto | Estado |
|---|---|---|
| 1 | Política de privacidad | Existía; **completada** con lo que pide la Ley 1581 |
| 2 | Términos y condiciones | **Nuevo**: `terminos.html` (español e inglés) |
| 3 | Política de cookies | **Nueva**: punto 11 de la política de privacidad |
| 4 | Consentimiento de cookies | No hace falta en la web; el de anuncios ya existía (Google UMP) |
| 5 | Política de reembolsos | **Nueva**: punto 8 de los términos |
| 6 | Consentimiento en formularios | **Mejorado**: términos + autorización de datos + permiso del adulto (13 a 17) |
| 7 | Solo los datos necesarios | Bien |
| 8 | Analítica | No hay |
| 9 | Contenido de terceros incrustado | Solo Cloudflare Turnstile, declarado |
| 10 | Accesibilidad | Revisada con axe-core: solo fallaba el contraste, **arreglado** |
| 11 | Texto alternativo | Bien (0 errores) |
| 12 | Contraste de color | **Arreglado** (38 elementos) |
| 13 | Formularios con teclado | Bien |
| 14 | Botones con nombres claros | Bien (0 errores) |
| 15 | Reseñas falsas | No hay |
| 16 | Afirmaciones sin respaldo | **Arreglado**: 2 beneficios de Premium |
| 17 | Datos del negocio | **Agregados** en términos, privacidad y Ajustes; falta Play Console |
| 18 | Derechos de las imágenes | Créditos completos; 2 cosas por confirmar |
| 19 | Leyes locales | Colombia, Europa (GDPR) y EE. UU. (COPPA) cubiertos en lo principal |
| 20 | Otros riesgos | La marca "Pomodoro®" en el nombre (**decidiste mantenerlo**) y otros menores |

---

## 1. Política de privacidad (`privacidad.html`)

**Estaba bien:** qué datos, dónde, con quién (Supabase, Brevo, Cloudflare, AdMob, RevenueCat, Google/Microsoft/Discord), cuánto tiempo, cómo borrar, niños y contacto.

**Faltaba (Decreto 1377 de 2013, art. 13) y se agregó en español e inglés:**
- El **responsable**: Sebastián Urrego Ramírez (Startup Prometeus), Medellín, Colombia, correo y teléfono.
- La **autorización**: "al crear tu cuenta nos das tu autorización".
- Las **finalidades** (punto 10).
- Los **derechos** completos (conocer, actualizar, corregir, prueba de la autorización, revocar, borrar, quejarse ante la SIC, gratis) y los **plazos de la ley**: consultas en 10 días hábiles y reclamos en 15 (antes decía 15 para todo).
- **Dónde están los servidores** (transferencia internacional, punto 12): Supabase y RevenueCat en EE. UU., Brevo en la UE, y Cloudflare y Google en su red mundial.
- La **vigencia** y el **permiso del adulto** para 13 a 17 años (punto 8).

## 2. Términos y condiciones (`terminos.html`, nuevo)

Quién ofrece la app, quién puede usarla, la cuenta, Premium (renovación, cancelación, prueba gratis, de por vida), las gemas (sin valor en dinero), **reembolsos**, anuncios, uso permitido, propiedad intelectual, cambios, responsabilidad, ley colombiana y reclamos ante la SIC. Enlazados desde el registro, desde **Ajustes → Acerca de** y desde la política de privacidad. Se incluyen en la caché sin conexión y en la app de Android.

## 3. Política de cookies

Punto 11 de la política de privacidad: FrostPom **no usa cookies propias** ni de analítica o publicidad en la web. Solo usa el almacenamiento del dispositivo, que es estrictamente necesario. Cloudflare Turnstile puede usar cookies estrictamente necesarias, y AdMob usa el identificador de publicidad (solo en Android).

## 4. Consentimiento de cookies

- **Web:** como solo hay almacenamiento estrictamente necesario, no hace falta un aviso de cookies (la excepción de "estrictamente necesario" de la ley europea de privacidad electrónica, ePrivacy). Si algún día agregas analítica o anuncios en la web, **sí** hará falta.
- **Android:** el consentimiento de anuncios ya existía desde la v4.5.3, con Google UMP: pregunta en Europa y donde la ley lo pide, y está en **Ajustes → Acerca de → Opciones de privacidad de los anuncios**.
- **Te toca:** en **AdMob → Privacidad y mensajería**, confirma que estén **publicados** los mensajes de **GDPR (Europa)** y de **estados de EE. UU.** Sin ellos, Google no muestra el formulario y en Europa salen muy pocos anuncios.

## 5. Política de reembolsos

Punto 8 de los términos:
- En las primeras 48 horas, el reembolso se pide a Google Play.
- Después, nos escribes con el número del pedido (`GPA.`) y respondemos en 15 días hábiles.
- Si una compra se reembolsa, Premium se quita solo.
- La ley de cada país sigue aplicando (en Colombia, la Ley 1480 de 2011).

**Cómo reembolsar tú:** Play Console → **Gestión de pedidos** → busca el `GPA.` → **Reembolsar**.

## 6. Consentimiento en formularios

- Crear la cuenta ahora dice: "Al crear tu cuenta aceptas los **términos de uso** y las **normas de la comunidad**, y **autorizas el uso de tus datos** como explica la **política de privacidad**". Los tres enlaces abren aparte, sin borrar lo escrito.
- **Nuevo, de 13 a 17 años** (decisión tuya): la casilla "Mi madre, padre o acudiente sabe que uso FrostPom y está de acuerdo" aparece en los cuatro lugares donde nace una cuenta en línea:
  - el registro;
  - "¿Cuándo naciste?" antes de Google, Microsoft o Discord;
  - "Termina de crear tu cuenta";
  - "Conectar".

  Sin marcarla no se crea nada. El código está en `js/ui/guardian.js` y la prueba en `tests/e2e_v500.py`.
- **Límite:** las cuentas de 13 a 17 años creadas **antes** de la 5.0.0 no marcaron la casilla. Si quieres, en una versión futura se les puede pedir una vez al abrir la app.

## 7. Solo los datos necesarios

Bien. No se pide el nombre real, el teléfono ni la ubicación:
- La fecha de nacimiento (solo mes y año) y la foto **no salen del dispositivo**.
- De Google, Microsoft o Discord solo se pide el correo.
- Supabase guarda también el nombre y la foto que manda ese servicio, que FrostPom no usa. Está declarado en la política de privacidad.

## 8. Analítica

No hay. Se revisó todo el código: sin Google Analytics, Firebase, Sentry, Mixpanel, píxeles ni rastreadores. RevenueCat está configurado para no recoger identificadores de publicidad.

## 9. Contenido de terceros incrustado

Solo el CAPTCHA de **Cloudflare Turnstile** (un `iframe`, declarado). La política de seguridad (CSP) de la app no deja cargar nada más de afuera:
- las fuentes, imágenes y sonidos van dentro de la app;
- las páginas de Google, Microsoft y Discord se abren aparte, no incrustadas.

## 10 a 14. Accesibilidad

Se revisó con **axe-core 4.10** (las reglas WCAG 2.0, 2.1 y 2.2 AA y las buenas prácticas) en las pantallas de `tests/visual.py` (28 en celular y 21 en computador):
- en celular y computador;
- en tema claro y oscuro;
- en español e inglés.

**Lo único que fallaba era el contraste de color**, y se arregló:

| Dónde | Antes | Ahora |
|---|---|---|
| "+28 XP" en Enfocar e historial | dorado 4,2:1 | `#A15F00`, 5:1 |
| Racha "4 días seguidos" | naranja 3,4:1 | `#B35A00`, 4,8:1 |
| Días que faltan en el calendario | gris 1,6:1 | `#6A768C`, 4,6:1 (siguen más claros) |
| Etiquetas de los compañeros ("Incluido", "Regalo Premium") | blanco sobre color, 2,1 a 4:1 | letra oscura (más de 4,9:1) |
| "Contigo", "Usando", "¡Ese nombre cumple…!" | verde 4:1 | `#0B7A57`, 4,9:1 |
| Tema oscuro: "Con Zorro Ártico", "+60 gemas", país elegido | 1,4 a 3,5:1 | más de 5,7:1 |

- **Texto alternativo (11):** 0 errores. Las imágenes decorativas llevan `alt=""` y las que informan tienen su texto.
- **Formularios con teclado (13):** todos los campos tienen su etiqueta arriba. Los errores dicen qué hacer y llevan el foco al campo; la prueba nueva lo comprueba con la casilla del adulto.
- **Botones (14):** 0 botones sin nombre. Los de solo ícono tienen `aria-label`.
- Además, ya existía **Menos animaciones** (WCAG 2.2.2).
- **Recomendado (te toca):** probar una vez con **TalkBack** en tu Android (Ajustes → Accesibilidad), registrarte y hacer un pomodoro.

## 15. Reseñas falsas

No hay reseñas, testimonios ni estrellas en la app, la web ni la ficha. **Regla de Google Play:** no pidas a amigos ni testers reseñas de 5 estrellas ni des gemas a cambio de reseñas (está prohibido y puede bajar la app).

## 16. Afirmaciones sin respaldo

- **Arreglado:**
  - Premium prometía **"Más animaciones adorables en el temporizador"**, que **no existen** en el código: se quitó.
  - Decía **"Sin anuncios"**, pero los anuncios para ganar gemas siguen con Premium (si la persona los pide): ahora dice **"Sin anuncios de pantalla completa"**.
- **Revisado y bien:** la ficha de Play no promete mejoras de rendimiento, no habla de ciencia ni de donaciones a los polos, y la app dice "No reemplaza a un profesional".
- **Ojo:** no anuncies donaciones a los polos hasta tener una organización y un porcentaje por escrito (`docs/SEGURIDAD.md`, sección 7).

## 17. Datos del negocio

- **Agregado:** quién ofrece la app (nombre, marca, ciudad, correo y teléfono) en los términos y la política de privacidad. En **Ajustes → Acerca de** aparecen "Startup Prometeus · Medellín, Colombia" y el correo.
- **Te toca en Play Console:**
  - **Configuración → Detalles de la cuenta de desarrollador:** correo de contacto, teléfono y sitio web.
  - **Estado de comerciante (Ley de Servicios Digitales de la UE):** como vendes Premium y gemas, eres **comerciante**. Google muestra tu nombre, dirección, correo y teléfono a los usuarios de Europa. Sin declararlo, Google puede quitar la app en la UE.

## 18. Derechos de las imágenes

- **Bien:** los créditos están en **Ajustes → Acerca de**:
  - Icons8, con su enlace, como pide su licencia gratuita (v5.1.0: también los íconos que reemplazaron a los emojis);
  - Pixabay, para los sonidos;
  - (v5.1.0) ya no hay banderas de Twemoji: el país se muestra con su código (CO, MX…);
  - las fuentes con licencia SIL OFL (sus licencias van en `assets/fonts/`);
  - y ahora "Google, Microsoft y Discord son marcas de sus dueños".
- **Tu arte hecho con Gemini:** guarda los prompts y una copia de los términos de Google para el contenido generado, por si alguien pregunta.
- **Por confirmar (te toca):**
  - de dónde salió el **globo animado** (`assets/icons/globo.webp`) y si su licencia pide crédito;
  - que el **pingüino dentro de un tomate** (el ícono) sea tuyo.

## 19. Leyes que aplican

- **Colombia, datos personales (Ley 1581 y Decreto 1377):**
  - Política completada, autorización en el registro y permiso del adulto para 13 a 17 años.
  - El Registro Nacional de Bases de Datos de la SIC, por lo que sé, solo es obligatorio para empresas con activos de más de 100.000 UVT y para entidades públicas, no para una persona natural. Confírmalo si creas una empresa.
- **Colombia, consumidor (Ley 1480):** precio claro antes de pagar (lo muestra Google), cómo cancelar, reembolsos y quién vende.
- **Europa (GDPR):** consentimiento de anuncios (UMP), derechos, transferencias y el estado de comerciante (punto 17).
- **EE. UU. (COPPA):** los menores de 13 no envían datos ni ven anuncios. Si en Play marcas edades de menos de 13, aplica la Política de Familias (`docs/google-play/FICHA.md`).
- **Impuestos:** lo que te pague Google (ventas y AdMob) es ingreso. Habla con un contador sobre la declaración ante la DIAN.

## 20. Otros riesgos

1. **La marca "Pomodoro®" (el más importante).** "Pomodoro®" y "Pomodoro Technique®" son marcas registradas de Francesco Cirillo, y sus [reglas de uso](https://www.pomodorotechnique.com/pomodoro-trademark-guidelines.php) dicen que una app no puede usar "Pomodoro" en su nombre, aunque sea gratis. La ficha y el manifiesto se llaman **"FrostPom: Pomodoro Timer"**. Muchas apps lo usan y la mayoría no recibe reclamos, pero si llega uno, Google puede bajar la ficha.
   - **Decisión del autor (2 dic 2026): se mantiene "FrostPom: Pomodoro Timer".** Los términos aclaran que FrostPom no está afiliada a Cirillo.
   - **Si algún día llega un reclamo** de Cirillo o de Google por la marca, no lo ignores. Cambia el nombre de la ficha (por ejemplo, a "FrostPom: Temporizador de estudio") y el `name` de `manifest.webmanifest`: el ID de la app no cambia y no se pierde nada.
2. **Cuentas de 13 a 17 años creadas antes de la 5.0.0:** no tienen la casilla (punto 6).
3. **El secreto de Microsoft vence** (lo creaste a 24 meses). Anota la fecha: si vence, "Continuar con Microsoft" deja de funcionar.
4. **Datos personales tuyos publicados:** tu nombre y teléfono quedan en los términos y la política (lo pide la ley). Si más adelante creas una empresa, cámbialos por los de la empresa.
5. **Revisión por un abogado:** cuando tengas ingresos estables, que un abogado revise los términos y la política.

---

## Archivos de esta revisión

- `terminos.html` (nuevo), `privacidad.html` (completada) e `index.html` (Acerca de).
- `js/ui/guardian.js` (nuevo), `js/ui/account.js`, `js/ui/cloud-ui.js` y `js/ui/board-ui.js` (la casilla del adulto y el consentimiento).
- `js/ui/premium.js` (los beneficios), `css/components.css` y `css/tokens.css` (el contraste) y `js/i18n-en.js`.
- `service-worker.js` y `tools/app-www.mjs` (la página nueva sin conexión y en Android).
- Pruebas: `tests/e2e_v500.py` (nueva) y `tests/e2e_android.py` (páginas legales y consentimiento).
