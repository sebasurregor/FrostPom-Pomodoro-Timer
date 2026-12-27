# Confirmar el correo con un código al crear la cuenta (v5.3.0)

Hasta la 5.2.x, en Supabase estaba **apagado "Confirm email"**. Por eso cualquiera podía crear una cuenta de FrostPom con un correo que no era suyo; pasó con dos Gmail. Desde la 5.3.0, al crear una cuenta con correo y contraseña llega un **código de 6 dígitos** a ese correo, y la cuenta solo se termina de crear cuando la persona lo escribe en la app.

Junto con el CAPTCHA de Cloudflare (`docs/CAPTCHA.md`), esto frena dos cosas:

- **Correos ajenos:** sin acceso al buzón no hay código, y sin código no hay cuenta.
- **Bots que crean cuentas en masa:** el CAPTCHA los frena antes de enviar nada. Si alguno pasa, igual necesita un buzón real por cada cuenta y leer cada código.

**Lo que no cambia:**

- Entrar con **Google, Microsoft o Discord** no pide código, porque esas cuentas ya verificaron el correo.
- Las **cuentas que ya existen** siguen entrando igual.
- La **recuperación de contraseña** sigue con su propio código.

---

## 1. Cómo se ve en la app

1. La persona llena "Crea tu cuenta" (nombre, contraseña, fecha y correo) y toca **Crear cuenta**.
2. Supabase crea la cuenta **sin confirmar** y envía el código. La app abre **"Revisa tu correo"**: dice a qué correo llegó (a medias, `v••••@gmail.com`) y pide el código.
3. Con el código correcto, la cuenta queda confirmada y la app sigue como siempre: foto de perfil, ranking, progreso en línea.
4. **Reenviar el código:** se puede cada 60 segundos. Es el límite de Supabase, y el botón cuenta los segundos.
5. **"¿Escribiste mal el correo? Corrígelo"** (o la flecha) vuelve al formulario con todo lo escrito.
6. Si alguien cierra la app sin escribir el código, **no se guarda nada en el equipo**. Puede volver a intentarlo, y le llega otro código. Si en cambio toca "Inicia sesión" con ese correo, la app le envía un código y entra con él.
7. (v6.0.0) Si el correo ya tiene una cuenta, se ve **lo mismo que con uno nuevo**: la ventana del código. No se envía nada a ese correo, y la ventana dice "¿Ya tenías cuenta con este correo? Entonces no llega ningún código", con el botón **Inicia sesión**. Así nadie puede averiguar si otra persona usa FrostPom.
8. **Conectar** una cuenta de antes (Ajustes → Tu cuenta) también pide el código cuando la cuenta en línea es nueva.

**¿Y si alguien ya había empezado una cuenta con TU correo?** Supabase la guarda sin confirmar y con la contraseña de esa persona. Cuando tú creas tu cuenta, el código llega a **tu** buzón. Al escribirlo, la app pone **tu** contraseña, así que el otro intento queda inservible.

Detalles técnicos:

- `js/cloud.js` tiene tres funciones nuevas:
  - `signUp()` responde `'confirm'` cuando no hay sesión, y `'exists'` cuando Supabase devuelve el usuario de mentira (sin identidades) que usa para no revelar qué correos existen.
  - `resendSignupCode()` llama a `/resend` (con CAPTCHA).
  - `verifySignupCode()` llama a `/verify` con `type: 'signup'`.
- En `js/ui/cloud-ui.js` están `verifyEmailFlow()` (la ventana) y los cambios en "Inicia sesión" y "Conectar".
- En `js/ui/account.js` están los cambios en el registro y la bienvenida.
- Pruebas: `tests/verificar.test.js` y `tests/e2e_verificar.py` (Supabase simulado con "Confirm email" encendido).

---

## 2. El orden para encenderlo (importante)

La app 5.3.0 funciona **igual con "Confirm email" apagado o encendido**. Las versiones anteriores **no tienen** la ventana del código. Con "Confirm email" encendido, quien todavía use la app vieja de Android no puede terminar de crear una cuenta con correo: le sale "Revisa tu correo para confirmar la cuenta…" y no tiene dónde escribir el código. Con Google, Microsoft o Discord sí puede.

Por eso, el orden es este:

1. Publica la **web 5.3.1** (GitHub). La app de Microsoft Store carga la web, así que se actualiza sola.
2. Sube la **5.3.1 a Google Play** y espera a que diga **"Disponible en Google Play"**.
3. Ideal: espera 2 o 3 días a que los celulares se actualicen solos.
4. Enciende la verificación en Supabase (sección 3).

> Si prefieres protegerte **ya**, puedes encenderla apenas publiques la web. El costo: mientras Google Play aprueba la 5.3.1, en Android solo se podrán crear cuentas con Google, Microsoft o Discord.

---

## 3. Los pasos en Supabase

Entra a [supabase.com/dashboard](https://supabase.com/dashboard) → tu proyecto (`tcxdmziakgppabwyrydd`).

### 3.1 La plantilla del correo con el código (primero esto)

**Authentication → Emails → Templates → Confirm sign up.**

La plantilla de fábrica trae un **enlace**, pero la app necesita el **código** (`{{ .Token }}`). Cambia el asunto y el contenido:

- **Asunto:** `Tu código de FrostPom / Your FrostPom code`
- **Contenido** (pestaña de código o "Source"):

```html
<h2>FrostPom</h2>
<p>Tu código para confirmar tu correo es:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Escríbelo en la app para terminar de crear tu cuenta. Vence en 1 hora.</p>
<p>Si no estás creando una cuenta en FrostPom, ignora este correo: sin el código, nadie puede usar tu dirección.</p>
<hr>
<p>Your code to confirm your email is <b>{{ .Token }}</b>. Type it in the app to finish creating your account. It expires in 1 hour. If you aren't creating a FrostPom account, ignore this email: without the code, nobody can use your address.</p>
```

Pulsa **Save**.

> **No pongas el enlace** (`{{ .ConfirmationURL }}`). La app usa el código, y algunos antivirus de correo abren los enlaces solos: con el enlace, un correo se podría confirmar sin que nadie lo leyera.

**Quedó bien si:** al recargar la página, la plantilla "Confirm sign up" muestra `{{ .Token }}` y no `{{ .ConfirmationURL }}`.

### 3.2 Revisar que el CAPTCHA esté encendido

**Authentication → Attack Protection** (en algunos paneles, *Bot and Abuse Protection*): **Enable Captcha protection** encendido, con **Cloudflare Turnstile** y tu clave secreta. Así lo dejaste con `docs/CAPTCHA.md`.

La 5.3.0 también envía el CAPTCHA al **reenviar** el código (Supabase lo exige ahí).

### 3.3 Subir el límite de correos por hora

**Authentication → Rate Limits → Rate limit for sending emails.**

Ahora **cada cuenta nueva con correo** gasta un correo, y cada "Reenviar el código" otro. Con 30 por hora, si se registran más de 30 personas en una hora, a las siguientes no les llega el código. Ponlo en **60** y pulsa **Save**.

> El plan gratis de Brevo envía hasta 300 correos al día. Si un día ves en Brevo que te acercas a ese número, revisa en Supabase → Authentication → Users si son registros reales.

Los demás límites de esa página (registros y entradas por IP, comprobaciones de código) déjalos como están.

### 3.4 Revisar el código

**Authentication → Sign In / Providers → Email:**

- **Email OTP Length:** `6`, porque la app dice "código de 6 dígitos".
- **Email OTP Expiration:** `3600` (1 hora), porque la plantilla dice "Vence en 1 hora". Si lo cambias, cambia también ese texto en la plantilla.

### 3.5 Encender "Confirm email"

En esa misma página (**Authentication → Sign In / Providers → Email**):

1. **Confirm email:** **encendido**.
2. Revisa que **Enable Email provider** siga encendido.
3. Revisa que **Allow new users to sign up** siga encendido (está arriba, en *User Signups*).
4. **Save.**

**Quedó bien si:** al recargar la página, "Confirm email" sigue encendido.

### 3.6 Probarlo de verdad

1. Abre la web (`https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/`) en una **ventana de incógnito** (**Ctrl + Shift + N**).
2. Crea una cuenta con un correo tuyo. Con Gmail puedes usar un alias que llega a tu mismo buzón: `tucorreo+prueba1@gmail.com`.
3. Debe abrirse **"Revisa tu correo"** y llegarte el código en menos de un minuto (mira también en spam y en promociones).
4. Escribe un código equivocado: debe decir "El código no es correcto o ya venció…".
5. Escribe el correcto: la app sigue con la foto de perfil.
6. En Supabase → **Authentication → Users**, busca ese correo:
   - antes del código aparecía como **Waiting for verification**;
   - después debe tener fecha en **Last signed in** y ya no decir "Waiting for verification".
7. Borra esa cuenta de prueba: en la app, Ajustes → Tu cuenta → **Eliminar cuenta**. O en Supabase: los **⋯** del usuario → **Delete user**.

---

## 4. Borrar las cuentas creadas con correos ajenos

Esto lo puedes hacer **ya**, aunque todavía no enciendas la verificación.

### 4.1 Encontrarlas (solo lee)

**SQL Editor → New query**, pega esto y **Run**:

```sql
-- Solo LEE: las últimas 50 cuentas con correo, con su nombre en el ranking y si tienen progreso.
select
  u.email,
  u.created_at::date                               as creada,
  u.last_sign_in_at::date                          as ultima_entrada,
  coalesce(u.raw_app_meta_data->>'provider', '')   as entra_con,
  u.email_confirmed_at is not null                 as correo_confirmado,
  p.username                                       as nombre_en_ranking,
  (s.user_id is not null)                          as tiene_progreso
from auth.users u
left join private.profiles p on p.user_id = u.id
left join private.saves s on s.user_id = u.id
where coalesce(u.is_anonymous, false) = false
order by u.created_at desc
limit 50;
```

Busca las dos cuentas que sabes que son falsas. `entra_con` debe decir `email`: las de Google, Microsoft o Discord no pueden ser de un correo ajeno.

> Los resultados tienen correos de tus usuarios: **no los pegues en el chat** ni en capturas que compartas.

### 4.2 Borrarlas

**Authentication → Users** → en el buscador, escribe el correo → los **⋯** de esa fila → **Delete user** → confirma.

- Se borra la cuenta **y todo lo suyo**: nombre en el ranking, progreso, minutos y reportes. Las tablas tienen `on delete cascade`.
- **No se puede deshacer.** Revisa dos veces que sea el correo correcto.
- Si algún día el dueño real de ese Gmail quiere usar FrostPom, podrá crear su cuenta normalmente, con su código.

Las cuentas que alguien empiece y **nunca confirme** quedan en la lista como "Waiting for verification". No aparecen en el ranking, no tienen progreso y no pueden entrar, así que **no hace falta borrarlas**. Además, algunas son el correo de recuperación de cuentas de menores de 13 años (las que viven solo en el equipo): si las borras, esas personas pierden la recuperación de su contraseña.

---

## 5. Si algo sale mal

| Lo que pasa | Por qué | Qué hacer |
|---|---|---|
| Llega un correo con un **enlace** y sin código | La plantilla "Confirm sign up" no tiene `{{ .Token }}` | Paso 3.1 |
| No llega nada | Spam o promociones; o Brevo pausó el envío | Revisa spam; en Brevo → **Transactional → Logs** |
| "Se pidieron demasiados códigos…" | Pasaron menos de 60 s, o se acabó el límite por hora | Esperar; o subir el límite (paso 3.3) |
| "El código no es correcto o ya venció…" | Código viejo (después de reenviar, solo sirve el último) o pasó más de 1 hora | "Reenviar el código" y usar el del último correo |
| En Android (versión vieja): "Revisa tu correo para confirmar la cuenta y vuelve a intentarlo" | Esa versión no tiene la ventana del código | Que actualice la app, o que entre con Google |
| Con Discord: "El correo de esa cuenta todavía no está verificado…" | Su correo en Discord no está verificado | Que lo verifique en Discord, o que use correo y contraseña |
| Cualquier problema grave | — | Apaga "Confirm email" (paso 3.5): la 5.3.0 vuelve a funcionar como antes al instante |

---

Fuentes:

- [Supabase: plantillas de correo y `{{ .Token }}`](https://supabase.com/docs/guides/auth/auth-email-templates)
- [Supabase: configuración general (Confirm email, Allow new users to sign up)](https://supabase.com/docs/guides/auth/general-configuration)
- [Supabase Auth: `/signup`, `/verify` y `/resend`](https://github.com/supabase/auth)
