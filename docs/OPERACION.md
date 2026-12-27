# Operación de FrostPom

Quién hace qué cuando algo falla, cuánto debe aguantar el servicio y cómo se cambian las claves. Una sola persona opera FrostPom (Sebastián), así que los responsables van por **rol**: si algún día hay alguien más, se reparte sin reescribir esto.

> Lo marcado como **propuesta** es un punto de partida: falta que Sebastián lo acepte o lo cambie.

## 1. Objetivos (propuesta, control Q09)

| Qué | Objetivo | Cómo se mira |
|---|---|---|
| El reloj y el progreso en el aparato | Siempre, también sin internet | `tests/e2e_sin_red.py` |
| Cuentas y ranking | 99 % del mes (unas 7 h de margen) | Supabase → Reports |
| Datos que se pueden perder en un desastre | 7 días como máximo | Una copia por semana: `docs/COPIA-DE-SEGURIDAD.md` |
| Volver a estar en línea tras un desastre | 4 horas | El ensayo de restauración (sección 5) |
| Costo | El del plan actual de Supabase. Avisar al 80 % de cualquier límite | Supabase → Usage |

**Volver a la versión anterior de la web:** `docs/PUBLICAR.md`, sección 2. La base no necesita volver atrás: el esquema conserva los nombres y las respuestas que usa la app ya publicada.

## 2. Alertas (propuesta, control X18)

| Aviso | Cuándo | Llega a | Dónde se enciende |
|---|---|---|---|
| Uso | 80 % de usuarios, base, Realtime o Edge Functions | Operación, por correo | Supabase → Organization → Billing / Usage |
| Servicio caído | Un incidente en Supabase | Operación, por correo | status.supabase.com → Subscribe |
| Avisos de compra que fallan | RevenueCat no recibe 200 | Pagos, por correo | RevenueCat → Integrations → Webhooks |
| Android | Errores o cierres por encima del umbral de Play | Operación, por correo | Play Console → Android vitals → Notificaciones |

**Prueba sin molestar a nadie:** RevenueCat → Webhooks → **Send test event**. En Supabase → Edge Functions → `rc-webhook` → Logs debe salir un 200, y la tabla `private.billing_events` guarda un `TEST`. No toca ninguna cuenta.

## 3. Claves (controles S12, X13, D07 y D11)

Nunca se escribe el valor aquí, en un chat ni en una captura.

| Nombre | Dónde vive | Para qué | Responsable | Cada cuánto |
|---|---|---|---|---|
| `sb_secret_…` | La pone Supabase en las Edge Functions | Escribir Premium y gemas | Operación | 12 meses |
| `RC_SECRET_KEY` | Supabase → Edge Functions → Secrets | Preguntarle a RevenueCat | Pagos | 12 meses |
| `RC_WEBHOOK_AUTH` | Supabase (Secrets) y RevenueCat (Webhooks) | Que solo RevenueCat pueda avisar | Pagos | 12 meses |
| Secreta de Turnstile | Supabase → Authentication → Attack Protection | Comprobar el CAPTCHA | Operación | 12 meses |
| Secretos de Google, Microsoft y Discord | Supabase → Authentication → Providers | Entrar con esas cuentas | Operación | Antes de que venzan (Microsoft: 24 meses) |
| SMTP de Brevo | Supabase → Authentication → SMTP | Enviar los códigos | Operación | 12 meses |
| Llave de subida de Android (`.jks`) | Fuera del repositorio, con copia | Firmar el `.aab` | Publicación | Solo si se filtra: Play Console → Integridad de la app |

Todas se cambian **enseguida** si se filtran. Cada año, y después de cada cambio, borra en Supabase → Secrets y en Project Settings → API Keys lo que no esté en esta tabla. Las funciones solo leen `RC_SECRET_KEY`, `RC_WEBHOOK_AUTH` y lo que pone Supabase.

**Cambiar `RC_WEBHOOK_AUTH` sin perder compras** (ensayado con claves ficticias en `tests/billing-server.test.js`):

1. Crea una clave nueva, larga y al azar. Guarda la anterior hasta terminar.
2. Supabase → Edge Functions → Secrets: cámbiala. Desde aquí los avisos rebotan con 401 y RevenueCat los reintenta.
3. RevenueCat → Webhooks: pon la misma, enseguida.
4. **Send test event** debe dar 200. Si no, vuelve a poner la anterior en los dos lados.
5. RevenueCat → Webhooks → eventos recientes: reenvía los que hayan quedado en 401. Un aviso repetido no suma dos veces.

**Verificación en dos pasos (X02):** GitHub, Supabase, Google (Play y AdMob), RevenueCat, Cloudflare y Brevo. En cada uno: **Security → Two-factor**, con una app de códigos y los códigos de recuperación guardados fuera del computador.

## 4. Limpieza mensual (control X17)

La política de privacidad promete borrar cuentas anónimas a los 90 días sin actividad y sesiones, reportes y avisos de compra a los 400. Lo hace `private.cleanup(90)`, pero **alguien tiene que correrla**. `server/supabase/programar-limpieza.sql` la programa el día 1 de cada mes.

Como corre una vez al mes, algo puede quedarse hasta unos 30 días más de lo prometido. Si quieres cumplir el plazo exacto, cambia el horario a diario (`15 8 * * *`).

Antes de encenderla, mira cuánto se borraría (solo lee):

```sql
select
  (select count(*) from auth.users u join private.profiles p on p.user_id = u.id
    where coalesce(u.is_anonymous, false) and p.last_active < now() - interval '90 days') as anonimas_sin_actividad,
  (select count(*) from auth.users u where coalesce(u.is_anonymous, false) and u.created_at < now() - interval '7 days'
    and not exists (select 1 from private.profiles p where p.user_id = u.id)) as anonimas_que_no_se_unieron,
  (select count(*) from private.study_sessions where started_at < now() - interval '400 days') as sesiones_viejas,
  (select count(*) from private.billing_events where received_at < now() - interval '400 days') as avisos_viejos;
```

## 5. Restaurar (control D17)

El ensayo local va dentro de `server/supabase/test/run_local.sh`: copia una base con datos ficticios, la restaura en otra vacía y compara cada tabla. Eso prueba el procedimiento, **no** la copia de producción. Una vez al trimestre: haz la copia de `docs/COPIA-DE-SEGURIDAD.md`, restáurala en un proyecto de Supabase vacío y anota aquí la fecha, el tamaño y los minutos.

## 6. Si pasa algo (control D23)

**Primero, los cinco pasos de siempre:** anota la hora y qué viste → corta el daño → cambia la clave que toque → comprueba que se recuperó → avisa y escribe qué pasó.

| Qué pasó | Corta el daño | Clave que va primero | Se recuperó cuando |
|---|---|---|---|
| Se filtró `sb_secret_…` | Supabase → API Keys: revócala | `sb_secret_…`, y luego `RC_SECRET_KEY` | `premium-sync` y el aviso de prueba responden 200 con la nueva |
| Se filtró `RC_SECRET_KEY` | RevenueCat → API keys: revócala | `RC_SECRET_KEY` | Restaurar compras funciona |
| Llegan avisos de compra falsos | Nada urgente: el servidor le pregunta siempre a RevenueCat | `RC_WEBHOOK_AUTH` | Los falsos dan 401 |
| Entraron a un panel (GitHub, Supabase…) | Cierra todas las sesiones de esa cuenta | La contraseña y los dos pasos; después, las claves que se ven en ese panel | No hay sesiones ni claves que no reconozcas |
| Trampas o nombres ofensivos en el ranking | Apaga el ranking (abajo) | Ninguna | El ranking responde y el nombre no sale |
| Se filtraron datos de personas | Lo de arriba que aplique | La del camino por donde salieron | Y además: la Ley 1581 pide avisar a la SIC y a las personas. Consúltalo con una persona abogada el mismo día |

**A quién avisar:** a la gente, en la app y en la ficha de Play. Al proveedor, desde su soporte. A la SIC, si hay datos personales.

**Apagar el ranking** (la app sigue: el reloj, el progreso y Premium no dependen de él):

```sql
revoke execute on function public.get_leaderboard(text, int) from anon, authenticated;
```

**Encenderlo otra vez:**

```sql
grant execute on function public.get_leaderboard(text, int) to anon, authenticated;
```

Para confirmarlo, abre Ranking sin iniciar sesión: debe mostrar la lista.

### Ensayo de mesa, 27 de diciembre de 2026

Caso: «alguien publica `RC_WEBHOOK_AUTH`». Se hizo leyendo el código y con claves ficticias, sin tocar producción.

- Con esa clave se puede llamar a `rc-webhook`, pero no regalar Premium: la función le pregunta a RevenueCat. **Daño posible: bajo.**
- El cambio de clave rechaza la vieja, acepta la nueva y recupera el aviso que rebotó.
- Apagar y encender el ranking se probó en la base local.
- **Falta por definir:** dónde se guardan las copias de recuperación de los dos pasos, y quién responde si Sebastián no está.
