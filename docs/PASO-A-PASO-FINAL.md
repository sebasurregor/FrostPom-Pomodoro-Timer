# FrostPom 5.3.1: el paso a paso final de todo (con comandos)

Esta guía te lleva desde el `.zip` hasta tener la versión 5.3.1 publicada en **todas** sus partes: tu PC, GitHub (la web), Android (Google Play), los anuncios (AdMob), los cobros (Google Play y RevenueCat), Supabase y la Microsoft Store. Está escrita para hacerla en orden, de arriba hacia abajo.

Cada paso tiene:
- **Qué hacer**, con los **comandos exactos** para copiar y pegar en PowerShell (Windows).
- **Qué debe salir** en la pantalla.
- **Cómo saber que quedó bien.**

> **Reglas de seguridad que siguen valiendo (léelas antes de empezar):**
> - Las claves secretas **nunca** van en el código ni en un chat: la `service_role`/`sb_secret_…` de Supabase, la clave SMTP de Brevo, el secreto de Turnstile, la contraseña de la base de datos, la llave `.jks` y sus contraseñas, la `sk_…` de RevenueCat y el JSON de la cuenta de servicio de Google Cloud. En `js/config.js` solo van claves **públicas** (la publicable de Supabase, la de sitio de Turnstile `0x…` y la `goog_…` de RevenueCat).
> - Los datos de pago, de impuestos y de identidad se escriben **solo** en las páginas oficiales de Google o Microsoft.
> - **Nunca toques tus propios anuncios reales.** Para probar, usa `testing: true` un momento (paso 8.4).
> - Tú haces los *commits* con tu cuenta de GitHub. Las copias de seguridad van fuera de la carpeta del proyecto: `C:\Users\DELL\FrostPom-copias`.

---

## Índice

0. [Preparar la terminal (una vez por sesión)](#0-preparar-la-terminal-una-vez-por-sesión)
   - [0.4 ¿Ya habías empezado con la 5.2.0 o la 5.2.1? Cambia a la 5.3.1 así](#04-ya-habías-empezado-con-la-520-o-la-521-cambia-a-la-531-así)
1. [Qué trae la 5.3.1](#1-qué-trae-la-531)
2. [Copia de seguridad](#2-copia-de-seguridad)
3. [Aplicar el .zip a tu proyecto](#3-aplicar-el-zip-a-tu-proyecto)
4. [Probar en tu computador](#4-probar-en-tu-computador)
5. [Subir a GitHub y publicar la web](#5-subir-a-github-y-publicar-la-web)
6. [Android: compilar, probar y crear el .aab](#6-android-compilar-probar-y-crear-el-aab)
7. [Google Play: idiomas de la ficha y versión de producción](#7-google-play-idiomas-de-la-ficha-y-versión-de-producción)
8. [Anuncios (AdMob)](#8-anuncios-admob)
9. [Cobros: Google Play, RevenueCat y Supabase](#9-cobros-google-play-revenuecat-y-supabase)
10. [Microsoft Store](#10-microsoft-store)
11. [Después de publicar](#11-después-de-publicar)
12. [Si algo sale mal (y cómo volver atrás)](#12-si-algo-sale-mal-y-cómo-volver-atrás)

---

## 0. Preparar la terminal (una vez por sesión)

Todos los comandos de esta guía son para **PowerShell** (viene con Windows).

### 0.1 Abrir PowerShell

1. Presiona la tecla **Windows**, escribe `PowerShell` y abre **Windows PowerShell** (no hace falta "como administrador").
2. Pega este bloque completo y presiona **Enter**. Crea tres "atajos" (variables) que usan todos los pasos siguientes:

```powershell
# Carpeta de tu proyecto (la que tiene index.html, package.json y la carpeta android).
# Si tu carpeta se llama distinto, cambia solo lo que está entre comillas.
$P = "C:\Proyecto personal\FrostPom-Pomodoro-Timer"
# Carpeta de copias de seguridad (fuera del proyecto)
$COPIAS = "C:\Users\DELL\FrostPom-copias"
# Dónde quedó el .zip que descargaste del chat
$ZIP = "$env:USERPROFILE\Downloads\frostpom-v5.3.1.zip"
# El programa adb (viene con Android Studio), para hablar con tu celular por USB
$ADB = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"

cd $P
Test-Path "$P\package.json"
Test-Path $ZIP
```

**Qué debe salir:** `True` y `True`.
- Si el primero dice `False`, la ruta del proyecto no es esa: abre tu carpeta en el Explorador, haz clic en la barra de direcciones, copia la ruta y vuelve a escribir la línea `$P = "…"` con ella.
- Si el segundo dice `False`, el `.zip` está en otra carpeta: búscalo con `Get-ChildItem $env:USERPROFILE -Recurse -Filter frostpom-v5.3.1.zip -ErrorAction SilentlyContinue | Select-Object FullName` y copia esa ruta en `$ZIP`.

> **Importante:** si cierras PowerShell, al volver a abrirlo pega otra vez este bloque (las variables se borran al cerrar).

### 0.2 Si `npm` da error de "ejecución de scripts deshabilitada"

Si en algún paso `npm` responde algo como *"no se puede cargar el archivo npm.ps1 porque la ejecución de scripts está deshabilitada"*, ejecuta esto **una sola vez** (permite scripts locales solo para tu usuario):

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

Responde `S` (o `Y`) y vuelve a intentar. Alternativa sin cambiar nada: escribe `npm.cmd` en lugar de `npm`.

### 0.3 Revisar que tienes las herramientas

```powershell
node --version
npm --version
git --version
python --version
```

**Qué debe salir:** un número de versión en cada línea (por ejemplo `v22.…`, `10.…`, `git version 2.…`, `Python 3.…`). Si alguno dice "no se reconoce", ese programa no está instalado o no está en el PATH.

### 0.4 ¿Ya habías empezado con la 5.2.0 o la 5.2.1? Cambia a la 5.3.1 así

Si ya copiaste el `.zip` de la 5.2.0 o de la 5.2.1 en tu proyecto (pasos 2 y 3) y **todavía no hiciste el commit** (paso 5.3), no repitas toda la guía. Haz solo esto (si **ya** hiciste el commit y el `git push` de la 5.2.1, sigue la guía normal desde el paso 2):

1. Si el servidor del paso 4.2 está corriendo, haz clic en esa ventana de PowerShell y presiona **Ctrl + C** para apagarlo.
2. Descarga `frostpom-v5.3.1.zip` del chat. En PowerShell, pega el bloque del paso 0.1 (ya trae el nombre del `.zip` nuevo) y comprueba que salgan dos `True`.
3. Haz otra vez **solo** los pasos **3.1, 3.2, 3.3 y 3.5**. El 3.3 es obligatorio: el `.zip` trae las claves vacías y hay que ponerlas otra vez. Si cerraste PowerShell y `$RESPALDO` quedó vacío, vuelve a crearla con el nombre de la copia del paso 2.2 (la más reciente):

   ```powershell
   $RESPALDO = (Get-ChildItem $COPIAS -Directory -Filter "FrostPom-5.1.0_*" | Sort-Object Name | Select-Object -Last 1).FullName
   $RESPALDO
   ```

   Debe mostrar algo como `C:\Users\DELL\FrostPom-copias\FrostPom-5.1.0_2026-12-06_1530` (la copia que hiciste antes de la 5.2.0; el nombre dice 5.1.0, pero es tu proyecto tal como estaba). **No** hagas otra copia de seguridad (paso 2): esa es la buena.

   Si en el paso 3.3 sacaste las claves de Git (porque no tenías la copia), hazlo igual ahora: tu último commit todavía tiene el `config.js` con tus claves. Pega estas tres líneas y después **solo la segunda mitad** del bloque 3.3 (desde la línea `$nuevo = …` hasta el final):

   ```powershell
   $viejo = (git -C $P show HEAD:js/config.js) -join "`n"
   $sk = [regex]::Match($viejo, "siteKey: '([^']*)'").Groups[1].Value
   $rc = [regex]::Match($viejo, "revenueCatKey: '([^']*)'").Groups[1].Value
   ```
4. Sigue normal desde el paso **4.1** (`npm test` debe decir `# pass 149`).
5. En el navegador, la primera vez que abras la app después del cambio, presiona **Ctrl + Shift + R**. Si en Ajustes → Acerca de todavía no dice 5.3.1: **F12** → pestaña **Application** → **Service Workers** → **Unregister**, y recarga con **F5**.

---

## 1. Qué trae la 5.3.1

La 5.3.1 trae el **código para confirmar el correo** al crear una cuenta (desde la 5.3.0), el arreglo de la nieve en Android, y todo lo de la 5.2.0 y la 5.2.1 (15 idiomas, banderas para todos los países y el paisaje dibujado). Si tu proyecto está en 5.0.0 o 5.1.0, esta guía te lleva directo a la 5.3.1.

| Qué | Dónde está en el proyecto |
|---|---|
| **Arreglo (5.3.1): la nieve en Android.** En algunos celulares (por ejemplo, un Samsung A33), al cerrar el teclado el fondo se ponía gris o blanco y titilaba hasta cerrar la app. En Android la nieve ahora se dibuja de otra forma y el teclado ya no le cambia el tamaño | `js/ui/snow.js`, `js/ui/snow-worker.js` |
| **Código para confirmar el correo** (5.3.0): al crear una cuenta con correo y contraseña llega un código de 6 dígitos, y la cuenta solo se termina de crear al escribirlo. Nadie puede usar un correo ajeno y, junto con el CAPTCHA, frena a los bots. Con Google, Microsoft o Discord no cambia nada | `js/cloud.js`, `js/ui/cloud-ui.js`, `js/ui/account.js`, `js/ui/oauth-ui.js`, las frases en los 15 idiomas, pruebas `tests/verificar.test.js` y `tests/e2e_verificar.py`, guía `docs/VERIFICAR-CORREO.md` |
| **15 idiomas**: Español, English, Deutsch, Français, 日本語, 한국어, Português (BR), Русский, Italiano, Indonesia, عربي (de derecha a izquierda), Türkçe, Tiếng Việt, 简体中文, 繁體中文 | `js/i18n.js`, `js/i18n-en.js`, carpeta nueva `js/i18n/` (un archivo por idioma) |
| Letras para turco, ruso y vietnamita (solo se descargan si se usan) | `assets/fonts/` (5 archivos nuevos), `css/base.css` |
| Widget y notificaciones de Android en los 13 idiomas nuevos | `native/frostpom-timer/android/src/main/res/values-xx/` (13 carpetas nuevas) |
| **Banderas para todos los países** (219) en el perfil, el selector de país y el ranking: 154 de Icons8 y 61 dibujadas con Gemini en el mismo estilo (desde la 5.2.1). Guayana Francesa, Guadalupe, Martinica y Reunión usan la de Francia, que es su bandera oficial | carpeta nueva `assets/flags/` (215 archivos), `js/identity.js`, `js/ui/widgets.js`, `css/components.css` |
| **Tu fábrica** (con su humo), **tu iglú** y **basura dibujada**, en WebP y sin borde blanco | `assets/sprites/fabrica.webp`, `iglu.webp`, `basura-*.webp` (12), `js/ui/scenery.js`, `css/scenery.css` |
| Ficha de Google Play en los 13 idiomas | `docs/google-play/FICHA-IDIOMAS.md` |
| Notas de la versión en los 15 idiomas | `docs/google-play/PRODUCCION.md`, sección 2 |
| Versión | `5.3.1` (Android: `versionCode 50301`) |

**No cambia:** la base de datos de Supabase (no hay SQL nuevo), las funciones de Supabase, RevenueCat, los ID de AdMob ni el `app-ads.txt`. Los pasos 8 y 9 son revisiones, no cambios.

**Sí cambian tres ajustes del panel de Supabase** (la plantilla del correo, el límite de correos y el interruptor "Confirm email"). Van al final, en el **paso 11.1**, cuando la 5.3.1 ya esté publicada en la web y en Google Play: las versiones anteriores de la app no tienen dónde escribir el código. Borrar las cuentas creadas con correos ajenos (paso 11.2) sí lo puedes hacer cuando quieras.

---

## 2. Copia de seguridad

### 2.1 Cerrar programas

Cierra Android Studio y VS Code (si un archivo está abierto, la copia puede salir incompleta).

### 2.2 Copiar el proyecto completo

Pega en PowerShell:

```powershell
New-Item -ItemType Directory -Force $COPIAS | Out-Null
$FECHA = Get-Date -Format "yyyy-MM-dd_HHmm"
$RESPALDO = "$COPIAS\FrostPom-5.1.0_$FECHA"
robocopy "$P" "$RESPALDO" /E /XD node_modules "$P\android\app\build" "$P\android\.gradle" "$P\www" /NFL /NDL /NP
"Código de robocopy: $LASTEXITCODE"
"Respaldo en: $RESPALDO"
```

**Qué hace:** copia todo el proyecto (también la carpeta oculta `.git`, con tu historial) a `C:\Users\DELL\FrostPom-copias\FrostPom-5.1.0_<fecha>`. No copia `node_modules` ni lo que Android genera solo, porque se vuelven a crear con un comando.

**Qué debe salir:** una tabla de resumen de robocopy y `Código de robocopy:` con un número **entre 0 y 7** (0 a 7 = todo bien; 8 o más = hubo errores; mira la tabla, columna "ERROR").

### 2.3 Comprobar la copia

```powershell
"Archivos en la copia: " + (Get-ChildItem "$RESPALDO" -Recurse -File | Measure-Object).Count
Test-Path "$RESPALDO\js\config.js"
Test-Path "$RESPALDO\.git"
```

**Qué debe salir:** un número de archivos grande (más de 1000) y dos `True`.

### 2.4 Tu llave de firma NO debe estar dentro del proyecto

```powershell
Get-ChildItem "$P" -Recurse -Include *.jks,*.keystore -ErrorAction SilentlyContinue | Select-Object FullName
```

**Qué debe salir:** nada (ninguna línea). Si aparece un `.jks`, muévelo fuera del proyecto (por ejemplo a `C:\Users\DELL\FrostPom-llave\`) y guarda una copia en una USB: sin esa llave no podrás actualizar la app en Google Play.

---

## 3. Aplicar el .zip a tu proyecto

### 3.1 Descomprimir en una carpeta temporal

```powershell
$TMP = "$env:TEMP\frostpom-5.3.1"
Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive -Path $ZIP -DestinationPath $TMP
Test-Path "$TMP\js\i18n\de.js"
(Get-ChildItem "$TMP\assets\flags" -Filter *.webp | Measure-Object).Count
```

**Qué debe salir:** `True` y `215` (las banderas).

### 3.2 Copiar los archivos nuevos sobre tu proyecto

```powershell
robocopy "$TMP" "$P" /E /NFL /NDL /NP
"Código de robocopy: $LASTEXITCODE"
```

**Qué hace:** reemplaza los archivos que cambiaron y agrega los nuevos. No borra nada tuyo (por ejemplo, no toca `node_modules` ni `.git`).

**Qué debe salir:** `Código de robocopy:` entre 0 y 7.

### 3.3 Volver a poner tus claves públicas en `js/config.js`

El `.zip` trae `siteKey` (Turnstile) y `revenueCatKey` (RevenueCat) **vacías** a propósito. Este bloque las toma de tu copia de seguridad (paso 2.2) y las pone en el archivo nuevo, sin abrir nada a mano:

```powershell
$viejo = [IO.File]::ReadAllText("$RESPALDO\js\config.js")
$sk = [regex]::Match($viejo, "siteKey: '([^']*)'").Groups[1].Value
$rc = [regex]::Match($viejo, "revenueCatKey: '([^']*)'").Groups[1].Value
"siteKey encontrada: " + ($sk.Length -gt 0) + " (empieza por " + ($sk.Substring(0, [Math]::Min(3, $sk.Length))) + ")"
"revenueCatKey encontrada: " + ($rc.Length -gt 0) + " (empieza por " + ($rc.Substring(0, [Math]::Min(5, $rc.Length))) + ")"

$nuevo = [IO.File]::ReadAllText("$P\js\config.js")
$nuevo = $nuevo.Replace("siteKey: ''", "siteKey: '$sk'").Replace("revenueCatKey: ''", "revenueCatKey: '$rc'")
[IO.File]::WriteAllText("$P\js\config.js", $nuevo)

Select-String -Path "$P\js\config.js" -Pattern "version:|siteKey:|revenueCatKey:|testing:"
```

**Qué debe salir:**
- `siteKey encontrada: True (empieza por 0x…)` y `revenueCatKey encontrada: True (empieza por goog_)`.
- Al final, cuatro líneas: `version: '5.3.1'`, `siteKey: '0x…'` (con tu clave), `revenueCatKey: 'goog_…'` (con tu clave) y `testing: false`.

> Se usa `[IO.File]` en vez de `Get-Content`/`Set-Content` a propósito: así las tildes del archivo (está en español) no se dañan.
>
> Si alguna dice `False`, es que en tu `config.js` anterior esa clave también estaba vacía. Ábrelo y pégala a mano: `notepad "$P\js\config.js"`.

### 3.4 Borrar archivos viejos (solo si no los borraste en la 5.1.0)

La 5.3.1 **no borra nada**, pero la 5.1.0 dejó de usar unos archivos. Este bloque los borra **solo si todavía existen**:

```powershell
$viejos = @("assets\fonts\LICENSE-TwemojiCountryFlags.md", "assets\fonts\twemoji-country-flags.woff2")
$viejos += @("ajustes","candado-abierto","candado","check","cofre","congelada","copo","corona","foto","fuego-congelado","fuego","gema","herramienta","idea","info","llave","musica","quitar","reloj") | ForEach-Object { "assets\icons\$_.png" }
foreach ($f in $viejos) { if (Test-Path "$P\$f") { Remove-Item "$P\$f"; "borrado: $f" } }
"Listo."
```

**Qué debe salir:** una línea `borrado: …` por cada archivo que aún existía, y `Listo.` (si solo sale `Listo.`, ya estaban borrados).

### 3.5 Limpiar la carpeta temporal

```powershell
Remove-Item $TMP -Recurse -Force
```

---

## 4. Probar en tu computador

### 4.1 Pruebas automáticas

```powershell
cd $P
npm ci
npm test
```

**Qué hace:** `npm ci` instala exactamente las librerías del proyecto (tarda 1 o 2 minutos). `npm test` corre las pruebas.

**Qué debe salir:** al final de `npm test`:

```
# pass 149
# fail 0
```

Entre ellas hay 10 pruebas nuevas desde la 5.1.0: que cada idioma tenga todas sus frases, que los plurales en ruso y árabe funcionen, que cada bandera sea de un país real, que **todos** los países tengan bandera, que la fábrica, el iglú y la basura existan, y **5 del código del correo** (5.3.0): que crear la cuenta sin sesión pida el código, que un correo que ya existe se reconozca, que el código se compruebe, que reenviar espere los 60 segundos y que entrar sin haber confirmado se explique.

### 4.2 Abrir la app en tu navegador

```powershell
Start-Process "http://localhost:8000/"
python -m http.server 8000
```

Se abre el navegador con la app (si sale "no se puede acceder", espera 2 segundos y recarga con **F5**). El servidor queda corriendo en PowerShell: **no cierres esa ventana** mientras pruebas. Para apagarlo al terminar, haz clic en PowerShell y presiona **Ctrl + C**.

### 4.3 Qué revisar

1. **Idiomas:** Perfil → Ajustes → **Idioma**. Hay 15. Elige, por ejemplo, Deutsch: la app se recarga en alemán. Prueba también **عربي**: toda la app se voltea de derecha a izquierda (la barra de abajo empieza por la derecha).

   Atajo para cambiar de idioma rápido: presiona **F12** → pestaña **Console** → pega una línea y Enter:

   ```js
   localStorage.setItem('st2_lang', 'ja'); location.reload()
   ```

   Cambia `'ja'` por cualquiera de estos códigos: `es`, `en`, `de`, `fr`, `ja`, `ko`, `pt-BR`, `ru`, `it`, `id`, `ar`, `tr`, `vi`, `zh-CN`, `zh-TW`. Para volver a como estaba (el idioma del navegador):

   ```js
   localStorage.removeItem('st2_lang'); location.reload()
   ```

   > Si Chrome no te deja pegar en la consola, escribe primero `allow pasting` y Enter.

2. **Banderas:** Perfil → toca tu país → busca "Colombia": se ve la bandera dibujada, no "CO". Busca también "Vaticano", "Taiwán" o "Paraguay": ahora tienen su bandera (en la 5.2.0 salía el código). "Reunión" muestra la de Francia. **No guardes** el país que pruebes: al final vuelve a elegir el tuyo.
3. **Paisaje:** en Enfocar, abajo a la derecha está tu fábrica con su humo y, a la izquierda, tu iglú. La basura aparece cuando el polo se ensucia (si llevas días sin estudiar).
4. **Sin conexión:** recarga una vez con internet. Luego **F12** → pestaña **Network** → cambia "No throttling" por **Offline** → **F5**: la app abre igual. Vuelve a ponerlo en "No throttling".
5. **Crear cuenta (por ahora, igual que antes):** mientras "Confirm email" siga apagado en Supabase, crear una cuenta funciona como siempre, sin código. La ventana "Revisa tu correo" aparece cuando lo enciendas en el paso 11.1, y ahí la pruebas. **No crees cuentas de prueba aquí:** tu computador usa tu Supabase real.

> Si un idioma del teléfono no está entre los 15 (por ejemplo, sueco), la app se ve en inglés. Si está en portugués de Portugal, se ve en portugués de Brasil; si está en chino de Hong Kong, en chino tradicional.

---

## 5. Subir a GitHub y publicar la web

La web (GitHub Pages) se publica sola cuando subes los cambios. Abre **otra** ventana de PowerShell (la primera tiene el servidor corriendo) y vuelve a pegar el bloque del paso 0.1.

### 5.1 Revisar qué vas a subir

```powershell
cd $P
git status --short | Select-Object -First 40
git status --short | Measure-Object | Select-Object Count
```

**Qué debe salir:** una lista de archivos con `M` (modificado) y `??` (nuevo): `js/i18n/`, `assets/flags/`, `assets/sprites/`, los `values-xx` de Android, docs y pruebas. Si borraste archivos en el paso 3.4, salen con `D`.

### 5.2 Asegurarte de que no se cuela nada secreto

```powershell
git status --porcelain | Select-String -Pattern "\.jks|\.keystore|\.env|service.?account|credentials|google-services"
Select-String -Path "$P\js\*.js" -Pattern "sb_secret_[A-Za-z0-9]|sk_[A-Za-z0-9]{20}" | Select-Object -First 5
```

**Qué debe salir:** **nada** en los dos comandos. Si aparece algo, **no sigas**: saca ese archivo del proyecto (o quita la clave del código) y vuelve a revisar.

### 5.3 Guardar los cambios con tu cuenta y subirlos

```powershell
git add -A
git commit -m "v5.3.1: código para confirmar el correo, 15 idiomas, banderas de todos los países y paisaje dibujado"
git push
git log -1 --oneline
```

**Qué debe salir:** después de `git push`, unas líneas que terminan en algo como `main -> main`. Con `git log -1 --oneline`, tu commit `v5.3.1: …` arriba.

### 5.4 Esperar a que GitHub Pages publique

```powershell
Start-Process "https://github.com/sebasurregor/FrostPom-Pomodoro-Timer/actions"
```

Espera a que el último "pages build and deployment" quede con ✓ verde (1 a 3 minutos). Luego:

```powershell
(Invoke-WebRequest "https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/js/config.js?nocache=$(Get-Random)" -UseBasicParsing).Content | Select-String "version:"
```

**Qué debe salir:** `version: '5.3.1',`. Si todavía dice una versión anterior (por ejemplo `5.3.0`), espera 5 minutos (el servidor de GitHub guarda una copia por unos minutos) y repite el comando.

### 5.5 Comprobar en el navegador

```powershell
Start-Process "https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/"
```

Ve a Perfil → Ajustes → Acerca de: debe decir **versión 5.3.1**. Si sigue en la anterior, cierra todas las pestañas de FrostPom y vuelve a abrirla (el service worker se actualiza al volver).

---

## 6. Android: compilar, probar y crear el .aab

### 6.1 Revisar que los anuncios están en modo real

```powershell
Select-String -Path "$P\js\config.js" -Pattern "testing:"
```

**Qué debe salir:** `testing: false,`. (Si dice `true`, cámbialo: `notepad "$P\js\config.js"`, busca `testing:` con Ctrl + B y pon `false`.)

### 6.2 Copiar la web dentro de Android

```powershell
cd $P
npm run android:actualizar
```

**Qué debe salir:** termina sin `ERR!` y la revisión final (`revisar-android`) no marca problemas.

Comprueba la versión de Android:

```powershell
Select-String -Path "$P\android\app\build.gradle" -Pattern "versionCode|versionName"
(Get-ChildItem "$P\native\frostpom-timer\android\src\main\res" -Directory -Filter "values-*" | Measure-Object).Count
```

**Qué debe salir:** `versionCode 50301`, `versionName "5.3.1"` y un número de carpetas `values-*` de **15** o más (los 13 idiomas nuevos, español y `values-v31`).

### 6.3 Abrir Android Studio y probar en tu celular

```powershell
npm run android:abrir
```

1. Espera a que Android Studio termine de sincronizar Gradle (la barra de abajo).
2. Conecta tu celular por USB (con **depuración USB** activada en Opciones de desarrollador) y revisa que la computadora lo vea:

   ```powershell
   $ADB = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
   & $ADB devices
   ```

   **Qué debe salir:** una línea con un código y la palabra `device`. Si dice `unauthorized`, mira el celular y acepta "¿Permitir depuración USB?".

3. En Android Studio, dale al botón verde **Run ▶** (o, sin Android Studio: `cd "$P\android"; .\gradlew.bat installDebug; cd $P`).

4. **Probar el idioma del teléfono.** Este comando abre directamente la pantalla de idiomas del celular:

   ```powershell
   & $ADB shell am start -a android.settings.LOCALE_SETTINGS
   ```

   Pon, por ejemplo, **Français** arriba de todo y abre FrostPom:

   ```powershell
   & $ADB shell am force-stop com.startupprometeus.frostpom
   & $ADB shell monkey -p com.startupprometeus.frostpom -c android.intent.category.LAUNCHER 1
   ```

   Si nunca elegiste idioma dentro de la app, se abre en francés. Si ya habías elegido Español en Ajustes de la app, se queda en español (la elección de la app manda).

5. **Widget:** mantén presionado el escritorio → Widgets → FrostPom: con el teléfono en francés, los nombres salen en francés.
6. **Notificación:** inicia un pomodoro de 1 minuto y bloquea la pantalla: la notificación sale en el idioma de la app.
7. **Ver errores, si algo se ve raro:**

   ```powershell
   & $ADB logcat -c
   # (repite en el celular lo que falló)
   & $ADB logcat -d -s Capacitor/Console FrostTimer | Select-String -Pattern "error|Error|E/" | Select-Object -Last 30
   ```

   **Qué debe salir:** nada, o muy pocas líneas. Si hay errores, cópialos (no contienen claves).

8. **Lo de la 5.1.0** (si no lo probaste): empieza un pomodoro, pausa y cierra la app. Espera 10 minutos: la tarjeta "en pausa" debe irse sola. Luego, con un widget puesto:

   ```powershell
   & $ADB shell am broadcast -a android.appwidget.action.APPWIDGET_UPDATE -n com.startupprometeus.frostpom/com.startupprometeus.frostpom.timer.FrostWidgetLarge
   & $ADB reboot
   ```

   Al encender el teléfono **no** debe aparecer ninguna notificación de FrostPom. Más detalles en `native/frostpom-timer/LEEME.md`.

9. Devuelve el teléfono a tu idioma (`& $ADB shell am start -a android.settings.LOCALE_SETTINGS`).

### 6.4 Crear el .aab firmado

1. En Android Studio: **Build → Generate Signed App Bundle or APK…** → **Android App Bundle** → **Next**.
2. **Key store path:** elige tu `.jks` (fuera del proyecto). Escribe **tú** las contraseñas. No marques "Remember passwords" si otra persona usa tu PC.
3. **Build variant:** `release` → **Create**.

Comprueba el resultado:

```powershell
$AAB = "$P\android\app\release\app-release.aab"
Get-Item $AAB | Select-Object Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime
& "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe" -verify $AAB
```

**Qué debe salir:** el archivo con la fecha y hora de **ahora**, y `jar verified.` (si sale `jar is unsigned`, no se firmó: repite el paso 6.4). Si `jarsigner.exe` no existe en esa ruta, busca dónde está Android Studio y ajusta la ruta; no es obligatorio, Play Console también lo revisa al subirlo.

Guarda una copia del `.aab` junto a tus respaldos:

```powershell
Copy-Item $AAB "$COPIAS\FrostPom-5.3.1-app-release.aab"
```

---

## 7. Google Play: idiomas de la ficha y versión de producción

```powershell
Start-Process "https://play.google.com/console"
```

Entra con tu cuenta de desarrollador y abre **FrostPom**.

### 7.1 Agregar los 13 idiomas a la ficha

1. Menú izquierdo: **Crecimiento → Presencia en Google Play Store → Fichas de Play Store → Ficha principal de Play Store**.
2. Botón **Administrar traducciones → Agregar o quitar idiomas**.
3. Marca: Alemán (de-DE), Francés (fr-FR), Japonés (ja-JP), Coreano (ko-KR), Portugués de Brasil (pt-BR), Ruso (ru-RU), Italiano (it-IT), Indonesio (id), Árabe (ar), Turco (tr-TR), Vietnamita (vi), Chino simplificado (zh-CN) y Chino tradicional (zh-TW). Aplica.

### 7.2 Pegar nombre y descripción breve (escritos a mano)

Abre el archivo con los textos:

```powershell
notepad "$P\docs\google-play\FICHA-IDIOMAS.md"
```

1. En la ficha, arriba, cambia el selector de idioma a **Deutsch – de-DE**.
2. Copia del Bloc de notas el **Nombre** y la **Descripción breve** de Deutsch a sus campos.
3. Repite con los 12 idiomas restantes y dale a **Guardar**.

### 7.3 Descripción completa con la traducción automática gratuita de Google

Google ofrece traducciones automáticas gratuitas de la ficha y de los productos dentro de la app, pero aclara que **nadie las revisa**: por eso conviene escribir a mano el nombre y la descripción breve (paso 7.2) y dejar la automática solo para la descripción larga.

1. Menú izquierdo: **Crecimiento → Traducciones → Fichas de Play Store y productos**.
2. **Crear pedido** → tipo **Traducción automática** (gratis).
3. En "Qué traducir" marca **Ficha de Play Store** y también **Productos integrados en la app** (los paquetes de gemas y la suscripción).
4. Elige los 13 idiomas → **Revisar pedido** → confirmar.
5. Cuando lleguen (minutos), **aplícalas**. Luego revisa que el nombre y la descripción breve sigan siendo los tuyos (si la traducción automática los cambió, pega otra vez los de `FICHA-IDIOMAS.md`).

> Las capturas de pantalla y la imagen destacada pueden quedarse en inglés para todos los idiomas nuevos: Google usa las del idioma predeterminado cuando un idioma no tiene las suyas.

### 7.4 Crear la versión de producción

1. Menú izquierdo: **Probar y publicar → Producción → Crear nueva versión**.
2. **Paquetes de apps → Subir**: elige el `.aab`. Para abrir la carpeta donde está:

   ```powershell
   explorer "$P\android\app\release"
   ```

   Espera a que diga **50301 (5.3.1)**.
3. **Notas de la versión:** copia al portapapeles el bloque de notas en los 15 idiomas con este comando y pégalo (Ctrl + V) en el cuadro:

   ```powershell
   $doc = [IO.File]::ReadAllText("$P\docs\google-play\PRODUCCION.md")
   [regex]::Match($doc, '## 2\. Novedades de la versión 5\.2\.0[\s\S]*?```text\r?\n([\s\S]*?)```').Groups[1].Value | Set-Clipboard
   "Copiado. Caracteres: " + (Get-Clipboard -Raw).Length
   ```

   **Qué debe salir:** `Copiado. Caracteres:` y un número cercano a 3300 (son los 15 idiomas juntos; Google cuenta el límite de 500 por idioma, y cada uno está por debajo). Si Play Console marca un idioma que tu ficha no tiene, borra ese bloque (desde `<xx>` hasta `</xx>`).
4. **Siguiente** → revisa advertencias (las amarillas se pueden aceptar; las rojas no) → **Guardar** → **Enviar a revisión**.
5. En **Descripción general de la publicación** verás "En revisión". Suele tardar de horas a unos pocos días.

**Cómo saber que quedó bien:** cuando la revisión termine, el estado cambia a "Disponible en Google Play" y en tu celular, Play Store → FrostPom muestra **Actualizar** a 5.3.1. Puedes abrir la ficha directo con:

```powershell
& $ADB shell am start -a android.intent.action.VIEW -d "market://details?id=com.startupprometeus.frostpom"
```

> Si prefieres ir con calma: sube primero el `.aab` a **Prueba interna**, instálalo desde el enlace de prueba y, si todo va bien, en la misma pantalla usa **Promover versión → Producción**.

---

## 8. Anuncios (AdMob)

La 5.3.1 no cambia tus anuncios, pero **sí** conviene que el mensaje de consentimiento (el que ven los usuarios de Europa) hable los idiomas nuevos.

```powershell
Start-Process "https://admob.google.com"
```

### 8.1 Revisar que todo siga sano

1. **Aplicaciones → FrostPom**: el estado debe ser "Lista" (o "Aprobada").
2. **Centro de políticas**: no debe haber avisos. Si hay alguno, léelo antes de publicar.
3. **app-ads.txt:** compruébalo desde PowerShell:

   ```powershell
   (Invoke-WebRequest "https://sebasurregor.github.io/app-ads.txt" -UseBasicParsing).Content
   ```

   **Qué debe salir:** tu línea `google.com, pub-…, DIRECT, f08c47fec0942fa0`. En AdMob, **Aplicaciones → Ver todas las apps → app-ads.txt** debe decir "Encontrado" o "Verificado". (El archivo vive en el repositorio `sebasurregor.github.io`, no en el de la app.)

### 8.2 Mensaje de consentimiento en los 15 idiomas

1. **Privacidad y mensajes → GDPR (Reglamentos europeos)** → abre tu mensaje publicado.
2. En **Idiomas**, deja el **Idioma predeterminado** como está (inglés) y en **Idiomas adicionales** agrega: alemán, francés, italiano, portugués, ruso, turco, árabe, japonés, coreano, chino (simplificado y tradicional), indonesio y vietnamita. Google muestra el mensaje en el idioma del teléfono cuando ese idioma está en tu lista; si no, usa el predeterminado. Google recomienda que estos idiomas coincidan con los de tu app.
3. Revisa que siga puesto el enlace a tu política de privacidad:

   ```powershell
   (Invoke-WebRequest "https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/privacidad.html" -UseBasicParsing).StatusCode
   ```

   **Qué debe salir:** `200`.
4. **Publicar**.
5. Si también tienes el mensaje de **Leyes estatales de EE. UU.**, repite los pasos 2 a 4 en ese mensaje.

### 8.3 Pagos de AdMob

Los datos de pago y de impuestos de AdMob se llenan **solo** en **Pagos → Configuración de pagos**, dentro de la página de Google. No los compartas en ningún chat ni los guardes en archivos del proyecto.

### 8.4 Probar anuncios sin riesgo (nunca con los reales)

1. Cambia a modo de prueba con este comando:

   ```powershell
   $c = [IO.File]::ReadAllText("$P\js\config.js"); [IO.File]::WriteAllText("$P\js\config.js", $c.Replace("testing: false,", "testing: true,"))
   Select-String -Path "$P\js\config.js" -Pattern "testing:"
   npm run android:actualizar
   ```

   **Qué debe salir:** `testing: true,`.
2. **Run ▶** en Android Studio: deben salir anuncios con la etiqueta **"Test Ad"**. Prueba: Tienda → "Ver un anuncio: +10 gemas" y revivir la racha con anuncios.
3. **Vuelve a poner el modo real** antes de generar el `.aab`:

   ```powershell
   $c = [IO.File]::ReadAllText("$P\js\config.js"); [IO.File]::WriteAllText("$P\js\config.js", $c.Replace("testing: true,", "testing: false,"))
   Select-String -Path "$P\js\config.js" -Pattern "testing:"
   npm run android:actualizar
   ```

   **Qué debe salir:** `testing: false,`.

> Nunca toques un anuncio real tuyo, ni le pidas a familiares que lo hagan: AdMob lo detecta como clic inválido y puede cerrar la cuenta.

---

## 9. Cobros: Google Play, RevenueCat y Supabase

### 9.1 Google Play (suscripción, Premium de por vida y gemas)

No cambian los productos ni los precios. Si en el paso 7.3 pediste la traducción automática de los productos, revisa en **Monetizar → Productos → Suscripciones** y **Productos integrados** que sus nombres tengan sentido en los idiomas nuevos. El precio no se traduce: Google lo convierte solo a cada moneda.

### 9.2 RevenueCat

Nada que cambiar. Revisa que la clave pública siga en tu `config.js`:

```powershell
Select-String -Path "$P\js\config.js" -Pattern "revenueCatKey: 'goog_"
```

**Qué debe salir:** una línea. Y en la web:

```powershell
Start-Process "https://app.revenuecat.com"
```

En **FrostPom → Overview**, la última compra de prueba debe aparecer bien. La `sk_…` y `RC_WEBHOOK_AUTH` siguen **solo** en los secretos de las Edge Functions de Supabase.

### 9.3 Supabase

La 5.3.1 **no cambia la base de datos** ni las funciones: **no ejecutes ningún SQL de cambios** por esta versión. Los ajustes del código del correo van en el paso 11.1 (después de publicar) y borrar las cuentas con correos ajenos, en el 11.2. Por ahora, solo revisa que no haya errores nuevos después de publicar:

```powershell
Start-Process "https://supabase.com/dashboard"
```

Abre tu proyecto → **Reports** (y **Logs → Edge Functions**). Recuerda: nunca pruebes contra la base de producción y haz copia antes de cualquier cambio de esquema futuro.

### 9.4 Turnstile (captcha)

Nada que cambiar: el captcha se muestra en el idioma de la app automáticamente. Solo confirma que tu clave de sitio sigue puesta:

```powershell
Select-String -Path "$P\js\config.js" -Pattern "siteKey: '0x"
```

**Qué debe salir:** una línea.

---

## 10. Microsoft Store

### 10.1 Crear el paquete nuevo

1. Confirma que la web ya está en 5.3.1 (paso 5.4).
2. Abre PWABuilder:

   ```powershell
   Start-Process "https://www.pwabuilder.com"
   ```

3. Pega `https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/` → **Start**.
4. **Package for stores → Windows → Generate Package**.
5. En las opciones, usa los mismos datos de identidad de siempre (Package ID, Publisher ID y Publisher display name, que están en Partner Center → **Administración de productos → Identidad del producto**) y sube la versión a **5.3.1.0** (debe ser mayor que la publicada).
6. Descarga el `.zip` y descomprímelo:

   ```powershell
   $PWAZIP = Get-ChildItem "$env:USERPROFILE\Downloads" -Filter *.zip | Sort-Object LastWriteTime -Descending | Select-Object -First 1
   "Zip de PWABuilder: " + $PWAZIP.Name
   $PWADIR = "$env:USERPROFILE\Downloads\FrostPom-msix-5.3.1"
   Expand-Archive -Path $PWAZIP.FullName -DestinationPath $PWADIR -Force
   Get-ChildItem $PWADIR -Recurse -Filter *.msixbundle | Select-Object FullName
   ```

   **Qué debe salir:** el nombre del zip de PWABuilder (revisa que sea el que acabas de descargar) y la ruta del `.msixbundle`.

### 10.2 Enviar la actualización

```powershell
Start-Process "https://partner.microsoft.com/dashboard"
explorer $PWADIR
```

1. **Aplicaciones y juegos → FrostPom → Iniciar actualización**.
2. **Paquetes**: quita el paquete viejo y arrastra el `.msixbundle` nuevo desde la ventana que se abrió. Espera la validación verde.
3. **Descripciones de la tienda**: tu ficha en español e inglés sigue igual. Para los idiomas nuevos, **Administrar idiomas adicionales** → agrega los que quieras y pega, como mínimo, la descripción breve de `docs/google-play/FICHA-IDIOMAS.md` (ábrelo con `notepad "$P\docs\google-play\FICHA-IDIOMAS.md"`). En "Novedades de esta versión" usa el texto de ese mismo archivo.
4. **Enviar a la Store**. La certificación suele tardar de horas a 3 días.

**Cómo saber que quedó bien:** en Partner Center, el envío pasa a "En la Store". En tu PC, abre la Store en tu biblioteca y busca actualizaciones:

```powershell
Start-Process "ms-windows-store://downloadsandupdates"
```

---

## 11. Después de publicar

### 11.1 Encender el código del correo (cuando la 5.3.1 ya esté en Google Play)

**Cuándo:** después del paso 5.5 (la web dice 5.3.1) **y** del paso 7.4 (Google Play dice "Disponible en Google Play"). Mejor aún, 2 o 3 días después, para que los celulares se actualicen solos. Si lo enciendes antes, quien tenga la app vieja de Android no podrá terminar de crear una cuenta con correo (con Google, Microsoft o Discord sí). Todo el detalle está en `docs/VERIFICAR-CORREO.md`.

```powershell
Start-Process "https://supabase.com/dashboard"
```

Entra a tu proyecto y haz esto **en este orden**:

1. **La plantilla del correo (primero).** **Authentication → Emails → Templates → Confirm sign up.**
   - **Asunto:** `Tu código de FrostPom / Your FrostPom code`
   - **Contenido** (pestaña de código o "Source"): borra lo que hay y pega esto:

     ```html
     <h2>FrostPom</h2>
     <p>Tu código para confirmar tu correo es:</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
     <p>Escríbelo en la app para terminar de crear tu cuenta. Vence en 1 hora.</p>
     <p>Si no estás creando una cuenta en FrostPom, ignora este correo: sin el código, nadie puede usar tu dirección.</p>
     <hr>
     <p>Your code to confirm your email is <b>{{ .Token }}</b>. Type it in the app to finish creating your account. It expires in 1 hour. If you aren't creating a FrostPom account, ignore this email: without the code, nobody can use your address.</p>
     ```

   - **Save.** No pongas el enlace `{{ .ConfirmationURL }}`: la app usa el código.
   - **Quedó bien si:** al recargar, la plantilla tiene `{{ .Token }}`.
2. **El CAPTCHA sigue encendido.** **Authentication → Attack Protection**: *Enable Captcha protection* encendido con Cloudflare Turnstile. Así lo dejaste en su momento; solo revísalo.
3. **Más correos por hora.** **Authentication → Rate Limits → Rate limit for sending emails:** ponlo en **60** → **Save**. Ahora cada cuenta nueva gasta un correo.
4. **El código.** **Authentication → Sign In / Providers → Email:** *Email OTP Length* en **6** y *Email OTP Expiration* en **3600** (1 hora, como dice la plantilla).
5. **Encender.** En esa misma página: **Confirm email** encendido. Revisa que *Enable Email provider* y *Allow new users to sign up* sigan encendidos → **Save**. **Quedó bien si:** al recargar, "Confirm email" sigue encendido.
6. **Probarlo de verdad.** Abre la web en una ventana de incógnito (**Ctrl + Shift + N**):

   ```powershell
   Start-Process "https://sebasurregor.github.io/FrostPom-Pomodoro-Timer/"
   ```

   Crea una cuenta con un alias de tu Gmail (`tucorreo+prueba1@gmail.com`, que llega a tu mismo buzón).
   - Debe abrirse **"Revisa tu correo"** y llegarte el código en menos de un minuto (mira también en spam y en promociones).
   - Prueba un código equivocado: debe decir que no es correcto.
   - Con el correcto, la app sigue con la foto de perfil.
   - En Supabase → **Authentication → Users**, esa cuenta ya no debe decir "Waiting for verification".
   - Al terminar, bórrala: en la app, Ajustes → Tu cuenta → **Eliminar cuenta**.

**Si algo sale mal**, apaga "Confirm email" (punto 5): la 5.3.1 vuelve a funcionar como antes al instante. La tabla de problemas está en `docs/VERIFICAR-CORREO.md`, sección 5.

### 11.2 Borrar las cuentas creadas con correos ajenos (puedes hacerlo ya)

1. **Encontrarlas (solo lee).** Supabase → **SQL Editor → New query** → pega esto → **Run**:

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

   Busca las dos que sabes que son falsas: deben decir `email` en `entra_con`. Las de Google, Microsoft o Discord no pueden ser de un correo ajeno. Los resultados tienen correos de tus usuarios: **no los pegues en el chat** ni en capturas que compartas.
2. **Borrarlas.** **Authentication → Users** → busca el correo → los **⋯** de esa fila → **Delete user** → confirma.
   - Se borra la cuenta y todo lo suyo: ranking, progreso y minutos.
   - **No se puede deshacer:** revisa dos veces el correo antes de confirmar.
   - Si algún día el dueño real quiere usar FrostPom, podrá crear su cuenta normalmente, con su código.

### 11.3 Lo de siempre después de publicar

1. **Avísale al tester** que reportó la notificación (5.1.0) y a tus testers de la prueba cerrada: que actualicen y te cuenten si ven algo raro en su idioma.
2. **Revisa Play Console → Calidad → Android Vitals** a los 2 o 3 días: los fallos (ANR y cierres) deben seguir igual o más bajos.
3. **Revisa AdMob** a la semana: las impresiones de países nuevos (por ejemplo, Brasil, Indonesia o Turquía) deberían empezar a aparecer.
4. **Traducciones:** si alguien te dice que una frase suena rara en su idioma, la corriges en `js/i18n/<idioma>.js` (la llave es la frase en español; cambias solo el texto de la derecha). Para encontrarla rápido:

   ```powershell
   Select-String -Path "$P\js\i18n\fr.js" -Pattern "texto que suena raro" | Select-Object LineNumber, Line
   ```

   Después corre `npm test`: te avisa si borraste por error algún `{dato}`.
5. **Copia de seguridad final** (ya publicada):

   ```powershell
   robocopy "$P" "$COPIAS\FrostPom-5.3.1-publicada_$(Get-Date -Format yyyy-MM-dd)" /E /XD node_modules "$P\android\app\build" "$P\android\.gradle" "$P\www" /NFL /NDL /NP
   "Código de robocopy: $LASTEXITCODE"
   ```

   **Qué debe salir:** un código entre 0 y 7.

---

## 12. Si algo sale mal (y cómo volver atrás)

### 12.1 Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `npm` dice "la ejecución de scripts está deshabilitada" | Paso 0.2. |
| `npm test` falla | Lee el nombre de la prueba que falla: casi siempre es un archivo que no se copió. Repite el paso 3.2. |
| La web sigue en la versión anterior | Espera 5 minutos y repite el comando del paso 5.4. En el navegador: F12 → **Application** → **Service Workers** → **Unregister**, y recarga. |
| Un idioma sale en inglés en vez del elegido | Ese navegador abrió la app sin internet la primera vez que usó ese idioma: cada idioma se descarga una vez y luego queda guardado. Con internet, recarga. En la app de Android no pasa (todo viene dentro). |
| El árabe se ve raro en una pantalla | Haz captura y anótala: el resto de la app ya está volteada de derecha a izquierda; se corrige en la siguiente versión. |
| `adb devices` no muestra el celular | Cambia el cable o el puerto USB, acepta "¿Permitir depuración USB?" en el celular y ejecuta `& $ADB kill-server; & $ADB devices`. |
| Play Console rechaza el `.aab` por la versión | Revisa con `Select-String -Path "$P\android\app\build.gradle" -Pattern versionCode` que diga 50301. Si ya subiste un 50301 antes, cambia a 50302 en ese archivo, `npm run android:actualizar` y repite el paso 6.4. |
| Play Console no deja poner notas en un idioma | Ese idioma todavía no está en tu ficha: haz primero el paso 7.1, o borra ese bloque de las notas. |
| AdMob marca "app-ads.txt no encontrado" | Repite el comando del paso 8.1. Si no carga, revisa el repositorio `sebasurregor.github.io` y que Pages esté activo en él. AdMob puede tardar hasta 24 horas en volver a revisarlo. |
| No llega el código del correo, o llega un enlace en vez de un código | La plantilla "Confirm sign up" no tiene `{{ .Token }}` (paso 11.1, punto 1), o el correo está en spam. Más casos en `docs/VERIFICAR-CORREO.md`, sección 5. |
| Después de encender "Confirm email" nadie puede crear cuentas | Apaga "Confirm email" (paso 11.1, punto 5) y revisa la plantilla y Brevo → **Transactional → Logs**. |
| Partner Center rechaza el paquete | La versión del paquete debe ser mayor que la publicada (5.3.1.0) y la identidad debe ser exactamente la de Partner Center (paso 10.1, punto 5). |

### 12.2 Volver a tu versión anterior ANTES de hacer el commit (paso 5.3)

Si aplicaste el `.zip` y algo no te convence, puedes deshacer todo con Git (tu historial tiene tu versión anterior tal como la subiste):

```powershell
cd $P
git restore .
git clean -n
```

`git restore .` devuelve los archivos modificados a como estaban. `git clean -n` **solo muestra** los archivos nuevos que se borrarían (no borra nada todavía). Si la lista es solo de cosas de la 5.3.1 (`js/i18n/`, `assets/flags/`, `assets/sprites/basura-*`, `values-xx`…), bórralos con:

```powershell
git clean -fd
```

Luego vuelve a poner tus claves (paso 3.3).

### 12.3 Volver a tu versión anterior DESPUÉS de hacer el commit

```powershell
cd $P
git revert --no-edit HEAD
git push
```

Esto crea un commit nuevo que deshace el de la 5.3.1, sin borrar historial. La web vuelve a tu versión anterior en unos minutos. (En Google Play no se puede "bajar" de versión: si la 5.3.1 ya salió, se corrige subiendo una 5.3.2.)

### 12.4 Último recurso: restaurar la copia de seguridad

```powershell
Get-ChildItem $COPIAS -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 5 Name
```

Elige la copia `FrostPom-5.1.0_…` que quieres y cópiala de vuelta (reemplaza el nombre):

```powershell
robocopy "$COPIAS\FrostPom-5.1.0_AAAA-MM-DD_HHMM" "$P" /E /NFL /NDL /NP
"Código de robocopy: $LASTEXITCODE"
```

Después ejecuta `npm ci` y `npm test` para confirmar que todo quedó como antes.

---

## Fuentes

- Google Play Console: traducir la ficha y los productos (traducción automática gratuita y traducciones propias): https://support.google.com/googleplay/android-developer/answer/9844778
- AdMob: crear el mensaje de reglamentos europeos (idioma predeterminado e idiomas adicionales): https://support.google.com/admob/answer/10113207
- Supabase: plantillas de correo y `{{ .Token }}`: https://supabase.com/docs/guides/auth/auth-email-templates
- Supabase: "Confirm email" y "Allow new users to sign up": https://supabase.com/docs/guides/auth/general-configuration
- Detalles anteriores que siguen valiendo: `docs/GOOGLE-PLAY.md`, `docs/ANUNCIOS.md`, `docs/COBRO-PREMIUM.md`, `docs/MICROSOFT-STORE.md`, `docs/google-play/PRODUCCION.md`, `native/frostpom-timer/LEEME.md`.
