# FrostPom: reglas para Claude

## Reglas de diseño (siempre, en cada pantalla que se construya o se cambie)

1. Cada zona que se toca mide al menos 44 px (44 pt en el teléfono).
2. El texto de cuerpo y los campos de texto miden al menos 16 px.
3. La etiqueta va pegada encima de su propio campo; entre campos hay más espacio, y entre grupos más todavía.
4. Todo lo que tarde más de 400 ms muestra que está avanzando, de inmediato.
5. Ninguna lista o menú de más de unos siete elementos sin agruparlo.
6. El texto tiene un contraste de al menos 4,5:1 con lo que tiene detrás.
7. Los ajustes relacionados van juntos, en un mismo contenedor.
8. Lo más importante va primero o al final.
9. La app carga con la complejidad: valores por defecto inteligentes y nada de trabajo de más para la persona.
10. Los procesos con pasos muestran cuánto falta para terminar.

## Además (guía de diseño, diciembre de 2026)

- El dorado es solo para el botón principal de cada pantalla (efecto Von Restorff); lo demás va en blanco o cristal con tinta.
- Nada de degradados ni brillos en tableros y precios: colores planos de la paleta (`css/tokens.css`).
- Un solo juego de íconos de línea para la interfaz (`js/ui/icons.js`); los dibujos del autor (gemas, fuego, compañeros) siguen siendo sus imágenes.
- Solo se anima lo que cambia. Nada que se repita para siempre en un tablero. Con «Menos animaciones» todo queda en su estado final.
- Las vibraciones van solo donde pasa algo: un toque ligero al recargar, un «tic» en los interruptores y un «listo» cuando algo termina (`FX.haptic`).
- Lo raro se celebra en grande (el primer pomodoro, completar las misiones del día); lo de todos los días, con un gesto tranquilo.

## Reglas del proyecto que ya existían

- Solo `style` por CSSOM (`el.style.x`, `setProperty`): la política de seguridad no deja `style="…"`.
- Cada texto nuevo lleva su clave en los 15 idiomas (`js/i18n-en.js` y `js/i18n/*.js`); el árabe va de derecha a izquierda.
- Cada archivo JS nuevo va en `PRECACHE` de `service-worker.js`.
- Claude no hace commits ni aparece como colaborador: los commits los hace Sebastián con su cuenta.
