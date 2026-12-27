# Publicar la web (v6.0.0)

El código se escribe y se prueba igual que siempre, sin compilar. Lo nuevo es que, **al publicar**, `npm run publicar` arma la carpeta `dist/` con todo empaquetado: un solo archivo de JavaScript y uno de estilos. La primera visita baja mucho menos.

`dist/` no se sube a GitHub: la arma GitHub (o Cloudflare) cada vez.

## 1. Probarla en tu computador

```powershell
npm install
npm run publicar
npm run publicar:ver
```

Abre `http://localhost:8010/`. Para cerrar, Ctrl + C.

## 2. GitHub Pages (tu dirección de hoy)

1. En GitHub, entra al repositorio → **Settings → Pages**.
2. En **Build and deployment → Source**, cambia "Deploy from a branch" por **GitHub Actions**. Hazlo **justo antes** de unir la rama a `main`: hasta que corra la primera publicación, la web sigue como está.
3. Al subir a `main`, el archivo `.github/workflows/publicar.yml` corre las pruebas, arma `dist/` y la publica. Se ve en la pestaña **Actions** (1 o 2 minutos).

Al armar `dist/`, se anota la huella de cada archivo. Así, quien ya tiene FrostPom baja solo lo que cambió en cada versión, y no los 4 MB completos.

Si algo sale mal, vuelve a "Deploy from a branch" → `main` → `/ (root)`: el código también funciona sin empaquetar.

## 3. Cloudflare Pages (para los encabezados de seguridad)

GitHub Pages no deja poner encabezados propios (`X-Content-Type-Options`, `frame-ancestors`…). Cloudflare Pages sí lee nuestro archivo `_headers`, y es gratis para este tamaño.

1. En [dash.cloudflare.com](https://dash.cloudflare.com) (la misma cuenta de Turnstile): **Workers & Pages → Create → Pages → Connect to Git** y elige el repositorio.
2. **Production branch:** `main`. **Build command:** `npm ci --ignore-scripts && npm run publicar`. **Build output directory:** `dist`. En **Environment variables**, `NODE_VERSION` = `22`.
3. **Save and Deploy.** Te da una dirección como `https://frostpom.pages.dev`.
4. Compruébalo en PowerShell. Deben salir `Content-Security-Policy`, `X-Content-Type-Options: nosniff` y `Strict-Transport-Security`:

```powershell
curl.exe -I https://TU-PROYECTO.pages.dev/
```

5. Para que las cuentas funcionen ahí:
   - **Cloudflare → Turnstile →** tu widget → **Hostnames:** agrega `TU-PROYECTO.pages.dev`.
   - **Supabase → Authentication → URL Configuration → Redirect URLs:** agrega `https://TU-PROYECTO.pages.dev/`.

**Antes de mudar a la gente a la dirección nueva, piénsalo:** lo que se guarda en el navegador no pasa de una dirección a otra. Quien tiene cuenta en línea solo inicia sesión y recupera su progreso; una cuenta de **menor de 13** vive solo en su navegador y **no** aparecería en la dirección nueva. Por eso, no apagues la de GitHub Pages: las dos pueden seguir a la vez. Si decides que la nueva sea la principal, cambia `publicUrl` en `js/config.js`. No cambies `hostname` en `capacitor.config.json`: la app de Android perdería lo que guarda en el teléfono.
