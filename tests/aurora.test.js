// FrostPom v6.0.0 — rediseño Aurora Editorial: lo que no debe romperse entre fases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const CSS = readdirSync(join(ROOT, 'css')).filter((f) => f.endsWith('.css'));

test('aurora fase 1: las letras nuevas existen y llevan su licencia', () => {
  const base = read('css/base.css');
  const urls = [...base.matchAll(/url\("\.\.\/(assets\/fonts\/[^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 10, 'base.css declara las letras');
  for (const u of urls) assert.ok(existsSync(join(ROOT, u)), `${u} existe`);
  for (const fam of ['Archivo', 'Plus Jakarta Sans']) {
    assert.match(base, new RegExp(`font-family: "${fam}"`), `${fam} tiene @font-face`);
  }
  assert.ok(existsSync(join(ROOT, 'assets/fonts/OFL-Archivo.txt')), 'licencia de Archivo');
  assert.ok(existsSync(join(ROOT, 'assets/fonts/OFL-PlusJakartaSans.txt')), 'licencia de Plus Jakarta Sans');
  // (pedido del autor) El reloj de Enfocar vuelve a su letra original
  assert.match(base, /font-family: "Lilita One"[\s\S]*lilita-one-latin\.woff2/, 'Lilita One, para el reloj');
  assert.ok(existsSync(join(ROOT, 'assets/fonts/OFL-LilitaOne.txt')), 'licencia de Lilita One');
  const html = read('index.html');
  for (const m of html.matchAll(/rel="preload" href="([^"]+\.woff2)"/g)) {
    assert.ok(existsSync(join(ROOT, m[1])), `${m[1]} (precarga) existe`);
  }
});

test('aurora fase 1: las pilas de letras caen en Nunito y en el sistema', () => {
  const tokens = read('css/tokens.css');
  // la última definición es la que vale
  const last = (name) => [...tokens.matchAll(new RegExp(`${name}:\\s*([^;]+);`, 'g'))].pop()[1];
  assert.match(last('--font-display'), /^"Archivo", "Nunito", system-ui/);
  assert.match(last('--font-body'), /^"Plus Jakarta Sans", "Nunito", system-ui/);
});

test('aurora fase 1: los tokens --ae- están y no quedan marcadores del paquete', () => {
  const tokens = read('css/tokens.css');
  for (const t of ['--ae-ink-2', '--ae-lq-bg', '--ae-liquid-bg', '--ae-lens-bg', '--ae-ease-out', '--ae-sky-noche', '--ae-ink-2-on-glass']) {
    assert.ok(tokens.includes(`${t}:`), `${t} en tokens.css`);
  }
  for (const f of CSS) {
    const css = read(`css/${f}`);
    assert.doesNotMatch(css, /MODO-LIGERO|ESCRIBIENDO/, `${f} usa las clases reales (perf-lite, is-typing)`);
  }
  const comp = read('css/components.css');
  for (const c of ['.ae-display', '.ae-glass', '.ae-liquid', '.ae-lens', '.ae-lq', '.ae-lq-thick', '.ae-lq-clear']) {
    assert.ok(comp.includes(`${c} {`), `${c} existe`);
  }
  assert.match(comp, /html\.perf-lite \.ae-lq/, 'el modo liviano vuelve sólido el cristal');
});

test('aurora fase 1: todo lo que usa la letra de títulos dice su peso', () => {
  for (const f of CSS) {
    const css = read(`css/${f}`);
    for (const m of css.matchAll(/font-family: var\(--font-display\);(.{0,80})/g)) {
      assert.match(m[1], /^ font-weight: var\(--ae-display(-ui)?-weight\)/, `${f}: «${m[0].slice(0, 70)}…» lleva peso`);
    }
  }
});

test('aurora fase 2: el paisaje tiene las 4 horas y la noche ártica, sin estilos en línea', () => {
  const sc = read('js/ui/scenery.js');
  const css = read('css/scenery.css');
  // la política de seguridad (style-src 'self') bloquea el atributo style: solo CSSOM
  assert.doesNotMatch(sc, /\bstyle: `|\bstyle: '/, 'scenery.js no escribe el atributo style');
  for (const p of ['dawn', 'day', 'dusk', 'night']) assert.match(css, new RegExp(`\\.sc-sky--${p} \\{ background: linear-gradient`), `cielo de ${p}`);
  for (const c of ['#7FB2EC', '#8FAFE3', '#5C64AE', '#060C24', '#34497C', '#C3C9EA', '#B7A6CF']) assert.ok(css.includes(c) || sc.includes(c), `color del tablero ${c}`);
  for (const cls of ['scenery__sky', 'scenery__celestial', 'scenery__night', 'scenery__bergs', 'sc-aurora--green', 'sc-aurora--violet', 'sc-shoot', 'sc-twinkle', 'sc-sea', 'sc-berg']) {
    assert.ok(sc.includes(cls), `scenery.js arma ${cls}`);
  }
  // los caminantes, la fogata con el oso y el zorro, y la contaminación siguen
  for (const keep of ['WALKERS', 'oso-malvavisco', 'zorro-malvavisco', 'fogata-lenos', 'sc-smog', 'sc-factory', 'sc-trash']) assert.ok(sc.includes(keep), `sigue ${keep}`);
  // «Menos animaciones», el sistema y el modo liviano detienen lo nuevo
  assert.match(css, /\.reduce-motion \.sc-shoot \{ display: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.sc-shoot/);
  assert.match(css, /\.perf-lite :is\(\.sc-aurora, \.sc-twinkle\) \{ animation: none !important;/);
  assert.match(css, /html\[data-theme="dark"\] \.scenery::after \{[^}]*opacity: calc\(var\(--p\) \* 0\.42\)/, 'el tema oscuro solo apaga el paisaje con contaminación, como en la v5.3.1');
  // tema oscuro: noche ártica teñida por la hora (tableros HOR-11, HOR-12 y HOR-13)
  for (const [p, cielo] of [['dawn', '#070D27, #1A2560 55%, #5B4A86'], ['day', '#0B1B47, #1E3E80 55%, #5C86C6'], ['dusk', '#080C26, #2A2468 55%, #7A4F8E']]) {
    assert.ok(css.includes(`linear-gradient(180deg, ${cielo})`), `cielo oscuro de ${p}`);
  }
});

test('aurora fase 3: HUD en dos cápsulas, pestañas con lente y hojas de cristal, con los mismos ids', () => {
  const html = read('index.html');
  for (const id of ['hudAvatar', 'hudNick', 'hudRank', 'hudEmblem', 'hudXpBar', 'hudXpFill', 'hudXpText', 'hudStreak', 'hudStreakN', 'hudCrown', 'hudCrownLabel', 'hudGems', 'hudGemsN', 'toasts', 'dlg']) {
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, `#${id} sigue (una vez)`);
  }
  assert.match(html, /class="hud__card hud__card--me ae-lq"/);
  assert.match(html, /class="hud__card hud__stats ae-lq" role="group" aria-label="Racha, gemas y Premium"/);
  assert.match(html, /<nav class="tabs ae-liquid" aria-label="Secciones">/);
  assert.equal((html.match(/class="tab" href="#\/\w+" data-route="\w+"/g) || []).length, 4, 'las 4 pestañas con su data-route');
  const comp = read('css/components.css');
  assert.match(html, /<nav class="tabs ae-liquid" aria-label="Secciones">\s*<span class="tabs__lens" aria-hidden="true"><\/span>/, 'una sola lente para las cuatro pestañas');
  assert.match(comp, /\.tabs__lens \{[^}]*background: var\(--ae-lens-bg\)[^}]*var\(--tab, 0\)/, 'la lente se mueve con --tab');
  assert.match(comp, /\.reduce-motion \.tabs\.is-live \.tabs__lens \{ transition: none; \}/, 'con menos animaciones no viaja');
  assert.match(read('css/tokens.css'), /--ae-lens-bg: var\(--gold\);/, 'la lente es del amarillo pastel');
  assert.match(comp, /\.sheet-full \.shell::before \{[^}]*backdrop-filter: blur\(14px\) saturate\(1\.25\)/, 'transición de cristal');
  assert.match(comp, /:is\(\.reduce-motion, \.perf-lite\)\.sheet-full \.shell::before \{[^}]*backdrop-filter: none/, 'sin desenfoque con menos animaciones o modo liviano');
  assert.match(read('js/ui/feedback.js'), /class: `toast toast--\$\{tone\} ae-lq`/, 'los avisos son de cristal');
  // el texto nuevo está en los 15 idiomas
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    assert.match(read(f), /['"]Racha, gemas y Premium['"]:/, `${f} traduce «Racha, gemas y Premium»`);
  }
});

test('aurora: todos los archivos de js/ se pueden leer (sin errores de sintaxis)', async () => {
  const { execFileSync } = await import('node:child_process');
  const files = ['js', 'js/ui', 'js/i18n'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => join(ROOT, d, f)));
  for (const f of files) execFileSync(process.execPath, ['--check', f]);
});

test('aurora fase 4: Enfocar con reloj Aurora, sonidos en chips y el reproductor, con los mismos ids', () => {
  const html = read('index.html');
  for (const id of ['ring', 'ringArc', 'ringKnob', 'ringTicks', 'modeLabel', 'clock', 'cycleDots', 'buddy', 'shopBtn', 'pinBtn', 'mainBtn', 'finishBtn', 'skipBtn', 'resetBtn',
    'xpHint', 'durationChip', 'durationChipText', 'ambientBtn', 'todayMin', 'todaySessions', 'weatherLine', 'polePill', 'poleFill', 'polePct', 'foodTray', 'durationPanel', 'presets', 'customizeBtn', 'customPanel']) {
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, `#${id} sigue (una vez)`);
  }
  // (pedido del autor) El reloj y los controles originales: anillo grueso, chinche junto al reloj, botones con texto y la tarjeta con «Tu polo»
  for (const id of ['ambientChips', 'soundBtn', 'focusControls', 'focusStatus']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  assert.match(html, /<section class="controls"[^>]*aria-label="Controles de la sesión"/);
  assert.doesNotMatch(html, /id="playerPhase"|id="poloToday/, 'sin el reproductor del rediseño');
  // (revisión del 21 de diciembre) Sin menú de «Opciones»: Reiniciar y Saltar siempre a la vista
  assert.doesNotMatch(html, /id="optionsBtn"|id="playerMenu"/, 'ya no hay menú de opciones');
  const focus = read('js/ui/focus.js');
  assert.match(focus, /const RING_R = 120;/);
  assert.match(focus, /\$\('#resetBtn'\)\.disabled = idle;/);
  assert.doesNotMatch(focus, /togglePlayerMenu|optionsBtn/);
  assert.match(read('js/ui/sound.js'), /row\.replaceChildren\(btn, \.\.\.chips\)/, 'los sonidos en chips');
  const comp = read('css/components.css');
  assert.match(comp, /\.preset\[aria-checked="true"\] \{ background: var\(--ink\) !important;/);
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    const d = read(f);
    for (const k of ['Sonido ambiente', 'Controles de la sesión', 'Opciones de sesión: guardar, saltar o reiniciar', 'Opciones', 'hoy', '{mode} · sesión {n} de {m}', 'Estudio + descanso, en minutos', 'Hoy llevas {min} en {n}. Abrir Progreso']) {
      assert.ok(d.includes(`'${k}':`) || d.includes(`"${k}":`), `${f}: «${k}»`);
    }
  }
});

test('Fase 5: Progreso, Ranking y Perfil con tarjetas de cristal y botones en píldora', () => {
  const tok = read('css/tokens.css');
  assert.match(tok, /--card: rgba\(255, 255, 255, 0\.82\);/, 'tarjetas de cristal claras');
  assert.match(tok, /--card: rgba\(20, 32, 55, 0\.82\);/, 'tarjetas de cristal de noche');
  const comp = read('css/components.css');
  assert.match(comp, /Aurora: Progreso, Ranking y Perfil \(v6\.0\.0\)/);
  assert.match(comp, /\.btn \{[^}]*border-radius: var\(--r-pill\);/, 'botones en píldora');
  assert.match(comp, /\.btn \{[^}]*min-height: 48px;/);
  assert.match(comp, /\.btn--sm \{ min-height: 44px;/, 'los botones pequeños siguen midiendo 44 px');
  assert.match(comp, /\.seg__btn\[aria-selected="true"\] \{ background: var\(--ink\);/);
  assert.match(comp, /html\[data-theme="dark"\] \.sheet-tile, html\[data-theme="dark"\] \.sheet-tile \.sheet-tile__text b \{ color: var\(--ink\); \}/, 'mosaicos pastel legibles de noche');
  assert.match(comp, /\.btn--crown \{[^}]*--btn-fg: var\(--ink\);/);
  // Los ids que usa el JS de estas vistas siguen en su sitio
  const html = read('index.html');
  for (const id of ['view-progreso', 'view-ranking', 'view-perfil']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
});

test('Fase 5b y 6: Progreso, Ranking, Perfil y Ajustes como los tableros (AE-*, AV-ajustes-*)', () => {
  const html = read('index.html');
  // Progreso: píldora de la semana, gráfica y la ventana de los rangos
  for (const id of ['weekPill', 'weekRange', 'dayChart', 'dayChartPlot', 'ladderList', 'showcase', 'missionList', 'historyList', 'calGrid']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  assert.match(html, /data-sheet="Rangos"/);
  assert.doesNotMatch(html, /id="progTiles"|id="profileTiles"/, 'ya no hay botones genéricos: cada bloque abre su ventana');
  // Ranking: la (i) con las reglas y el tiempo que falta
  for (const id of ['boardInfoBtn', 'boardInfo', 'boardNotice', 'boardLeft', 'podium', 'board', 'boardSoon', 'seasonTab']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  // Perfil: Premium, engranaje y las vistas previas
  for (const id of ['profilePremiumBtn', 'profileSettingsBtn', 'profilePreviews', 'profileCard', 'companionGrid', 'badgeGrid', 'skinGrid', 'seasonList', 'statsGrid']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  assert.match(html, /data-sheet="Resumen"/);
  // Ajustes: «‹ Perfil», apariencia en tres botones, un interruptor para «lo siguiente empieza solo» y las píldoras de sonido
  for (const id of ['settingsBack', 'setTheme', 'setAutoNext', 'ambientPill', 'tonePill', 'ambientGrid', 'toneGrid', 'accCloudRow', 'accMailRow', 'capStepper', 'setBoard']) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  assert.match(html, /data-theme-opt="auto"[\s\S]*data-theme-opt="light"[\s\S]*data-theme-opt="dark"/);
  assert.doesNotMatch(html, /name="afterStudy"/, 'ya no hay dos botones de radio para el mismo ajuste');
  // JS: la ventana se abre desde cualquier data-opens-sheet
  assert.match(read('js/ui/sheets.js'), /closest\('\[data-opens-sheet\]'\)/);
  assert.match(read('js/ui/progress.js'), /function renderChart\(\)/);
  assert.match(read('js/ui/ranking.js'), /podium__leader/);
  assert.match(read('js/ui/profile.js'), /function renderPreviews\(\)/);
  // CSS: la barra de arriba no va en estas vistas del celular; diálogos como hoja de abajo
  const comp = read('css/components.css');
  assert.match(comp, /body:is\(\[data-route="progreso"\], \[data-route="ranking"\], \[data-route="perfil"\], \[data-route="ajustes"\]\) \.hud \{ display: none; \}/);
  assert.match(comp, /\.dlg--sheet \{ width: calc\(100vw - 16px\);/);
  assert.match(read('js/ui/premium.js'), /className: 'dlg--premium dlg--sheet'/);
  // Los textos nuevos están en los 15 idiomas
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    const d = read(f);
    for (const k of ['Minutos por día', 'Líder de la semana', 'Región, idioma y apariencia', 'Te avisamos al llegar', 'Aún no hay sesiones', 'No pudimos cargar el ranking', 'Ver los {n}']) {
      assert.ok(d.includes(`'${k}':`) || d.includes(`"${k}":`), `${f}: «${k}»`);
    }
  }
});

test('Fase 7: pantallas de acceso como AV-iniciar-sesion, AV-crear-cuenta, AV-codigo, AV-hola-de-nuevo y AV-foto', () => {
  const fb = read('js/ui/feedback.js');
  assert.match(fb, /kicker = '', sub = '', art = null, topAction = null, footer = null/, 'openDialog sabe dibujar la cabecera de acceso');
  assert.match(fb, /class: 'gate-top'/);
  assert.match(fb, /export const gateArt/);
  const acc = read('js/ui/account.js');
  assert.match(acc, /className: 'dlg--onb dlg--gate gate--center'/, '¡Hola de nuevo! con el dibujo al centro');
  assert.match(acc, /title: 'Ponle cara a tu perfil'/);
  assert.match(acc, /topAction: \{ label: tr\('Ahora no'\), value: 'skip' \}/);
  assert.match(acc, /id: 'loginUser'/, 'el nombre de usuario sigue en el formulario (para los gestores de contraseñas)');
  const cloud = read('js/ui/cloud-ui.js');
  assert.match(cloud, /kicker: 'Qué bueno verte'/);
  assert.match(cloud, /codeBoxes\(code, \{ onFull/, 'el código se confirma solo al llenar las 6 cajitas');
  assert.match(read('js/ui/code-boxes.js'), /export function codeBoxes/);
  assert.match(read('service-worker.js'), /'\.\/js\/ui\/code-boxes\.js'/);
  // Turnstile, OAuth, tutor y menores siguen en su sitio
  assert.match(acc, /guardianField/);
  assert.match(acc, /oauthButtons\(pickOAuth/);
  assert.match(acc, /BOARD\.oldEnough/);
  const comp = read('css/components.css');
  assert.match(comp, /\.gate-open \.gate-scene__art \{ display: none; \}/, 'sin el dibujo del gate (aurora clara / noche)');
  assert.match(comp, /\.btn__go \{/);
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    const d = read(f);
    for (const k of ['Qué bueno verte', 'Te enviamos un código', 'Guardar y empezar', '¡Te extrañé!']) assert.ok(d.includes(`'${k}':`) || d.includes(`"${k}":`), `${f}: «${k}»`);
  }
});

test('Fase 8: celebraciones y animaciones (AN-llama, AN-racha, AV-animacion-premios, AE-Completada, AN-premium, AN-conectar)', () => {
  const fb = read('js/ui/feedback.js');
  assert.match(fb, /if \(\/\\bdlg--\(rankup\|welcome\)\\b\/\.test\(className\)\) dlg\.prepend\(nightSky\(\)\)/, 'las celebraciones van sobre la noche ártica');
  const flame = read('js/ui/flame.js');
  assert.match(flame, /export function flame\(/);
  assert.match(flame, /export function flameIcon\(/);
  assert.doesNotMatch(flame, /style=/, 'sin style="…" (la política de seguridad solo deja CSSOM)');
  const streak = read('js/ui/streak.js');
  assert.match(streak, /flame\(\{ mode: 'ignite'/);
  assert.match(streak, /weekDots\(\)/);
  assert.match(read('js/ui/hud.js'), /flameIcon\(streak\.activeToday/);
  // «Sesión completada»: solo cuando el descanso espera, y con las acciones que ya existían
  const focus = read('js/ui/focus.js');
  assert.match(focus, /if \(live && !autoNext && rec\.mode === 'study'/);
  assert.match(focus, /if \(v === 'break'\) startOrToggle\(\);/);
  assert.match(focus, /else if \(v === 'skip'\) skip\(\);/);
  assert.match(read('js/ui/oauth-ui.js'), /export function connectOrbit/);
  // Los fuegos artificiales salen en toda ventana de Premium, también con Premium ya activo
  assert.match(read('js/ui/feedback.js'), /dlg--premium\|dlg--gift\|has-fireworks/);
  const sw = read('service-worker.js');
  for (const f of ['flame', 'session-done', 'fireworks']) assert.match(sw, new RegExp(`'\\./js/ui/${f}\\.js'`));
  const comp = read('css/components.css');
  for (const k of ['ae-orbit-a', 'ae-band-sweep', 'fp-tall-ig', 'fp-sway']) assert.match(comp, new RegExp(`@keyframes ${k}\\s*\\{`), k);
  assert.match(read('js/ui/fireworks.js'), /if \(calm\(\)\) \{/, 'con menos animaciones, los fuegos quedan quietos');
  assert.match(comp, /html\.perf-lite \.night-sky__aurora/, 'modo ligero: sin desenfoque en la aurora');
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    const d = read(f);
    for (const k of ['¡Racha en llamas!', '{n} días seguidos', 'Sesión completada', 'Empezar descanso · {n} min', 'Seguir estudiando']) assert.ok(d.includes(`'${k}':`) || d.includes(`"${k}":`), `${f}: «${k}»`);
  }
});


test('Propuestas aprobadas y guía de diseño: entrada, 2 pasos, cuenta creada, bienvenida, widget, cofre, teclado, notificaciones, paywall y precios', () => {
  const acc = read('js/ui/account.js');
  assert.match(acc, /async function entryScreen\(\)/, 'la entrada con Google, Microsoft o Discord');
  assert.match(acc, /'Último uso'/, 'la etiqueta «Último uso»');
  assert.match(acc, /noteLastLogin\(\)/, 'se anota cómo entró la última vez');
  assert.match(acc, /id: 'onbStep1'/);
  assert.match(acc, /id: 'onbStep2'/);
  assert.match(acc, /acc\.validateStep1\(\)/, 'el paso 1 revisa nombre y contraseña');
  assert.match(acc, /accRec = await acc\.validate\(\);/, '«Crear cuenta» revisa todo otra vez (misma validación)');
  assert.match(acc, /async function accountCreated\(/, '«¡Cuenta creada!» (AN-exito)');
  const w = read('js/ui/welcome.js');
  assert.match(w, /export async function welcomeTour\(/);
  assert.match(w, /export async function widgetTour\(/);
  assert.match(read('js/ui/settings.js'), /\$\('#widgetTourBtn'\)\.hidden = !isAndroid\(\)/, 'el tutorial del widget es solo de Android');
  // El cofre: reglas que se pueden probar
  const R = read('js/ad-rules.js');
  assert.match(R, /export function chestDue\(/);
  assert.match(R, /export function chestRarity\(/);
  assert.match(R, /chests: ok \? Math\.max\(0, c\.chests \| 0\) : 0/);
  const ch = read('js/ui/chest.js');
  assert.match(ch, /const res = await rewardedAd\(btn\);/, 'se abre solo con el anuncio visto completo');
  assert.match(ch, /mutate\(\(s\) => E\.adGems\(s, opened\.gems\)\)/, 'las gemas pasan por el motor (máximo 100)');
  assert.match(read('js/ui/ads-ui.js'), /if \(ADS\.maybeChest\(\)\) chestAppeared\(\);/);
  // Teclado: usa los límites reales
  const kp = read('js/ui/keypad.js');
  assert.match(kp, /C\.durationLimits\(false\)/);
  assert.match(kp, /C\.durationLimits\(true\)/);
  assert.match(read('js/ui/focus.js'), /E\.setCustomMinutes\(s, 'customStudyMin', r\.study, today\(\)\)/);
  // Notificaciones: primero la tarjeta y después el sistema
  assert.match(read('js/ui/native-ui.js'), /\(await askNotificationsCard\(\)\)\) await N\.requestNotifications\(\)/);
  // Paywall: dos planes, un ahorro calculado con los precios reales, prueba en línea de tiempo y el aviso de verdad
  const pr = read('js/ui/premium.js');
  assert.match(pr, /const plans = all;/, 'AV-planes-android: anual, mensual y de por vida, cada uno en su tarjeta');
  assert.match(pr, /o\.savings && plans\.some/);
  assert.match(pr, /function paintTimeline\(/);
  assert.match(pr, /if \(r === 'buy' && result && pick\.trial\) scheduleTrialNotice\(pick\);/);
  assert.match(pr, /Restaurar compras/);
  assert.match(pr, /'Ahora no'/, 'cada botón dice lo que pasa');
  assert.match(read('js/native.js'), /export async function scheduleTrialReminder\(/);
  // Detalles: números que ruedan, a dónde fue, vibraciones
  const fx = read('js/ui/effects.js');
  for (const f of ['flyTo', 'rollText', 'haptic']) assert.match(fx, new RegExp(`function ${f}\\(`), f);
  assert.match(read('CLAUDE.md'), /Cada zona que se toca mide al menos 44 px/);
  const sw = read('service-worker.js');
  for (const f of ['chest', 'keypad', 'notify-ask', 'welcome', 'icons']) assert.match(sw, new RegExp(`'\\./js/ui/${f}\\.js'`), f);
  assert.match(sw, /cofre-tapa\.webp/);
});

test('Fase 8b: fondos de noche ártica (FONDOS-NOCHE.md, niveles A y C′)', () => {
  const night = read('js/ui/night.js');
  assert.match(night, /export function mountGateNight/);
  assert.doesNotMatch(night, /style=/, 'sin style="…" (la política de seguridad solo deja CSSOM)');
  assert.match(read('service-worker.js'), /'\.\/js\/ui\/night\.js'/);
  const tokens = read('css/tokens.css');
  for (const k of ['sky', 'soft', 'veil', 'stars', 'flakes']) assert.ok(tokens.includes(`--night-${k}:`), `--night-${k}`);
  const sc = read('css/scenery.css');
  assert.match(sc, /\.gate-scene__art::after \{[^}]*var\(--night-veil\)/, 'el velo del nivel A');
  assert.match(sc, /\.campfire \{[^}]*z-index: 1/, 'la fogata va encima del velo');
  assert.match(sc, /\.reduce-motion :is\(\.campfire__spark, \.campfire__smoke\) \{ display: none; \}/, 'menos animaciones: sin chispas ni humo');
  assert.match(sc, /\.perf-lite \.gate-live \{ display: none; \}/, 'modo liviano: sin aurora viva');
  assert.match(sc, /\.reduce-motion \.night-sky__flakes, \.perf-lite \.night-sky__flakes \{ display: none; \}/, 'sin nieve con menos animaciones o en modo liviano');
  assert.match(sc, /\.gate-scene::before \{[^}]*rgba\(4, 10, 24, 0\.38\)/, 'la capa oscura ligera sobre los animales y la nieve de la entrada');
  for (const f of ['js/ui/night.js', 'js/ui/hud.js', 'js/ui/scenery.js', 'css/scenery.css', 'css/components.css']) assert.doesNotMatch(read(f), /night-calm/, `el polo con sus animales se ve en todas las pestañas: ${f}`);
});

test('Velocidad: la precarga está al día, el inglés solo se baja si hace falta y nada pesado al abrir', async () => {
  const { preloadBlock, startupModules } = await import('../tools/precarga.mjs');
  const html = read('index.html');
  assert.ok(html.includes(preloadBlock()), 'la lista de index.html quedó vieja: corre «node tools/precarga.mjs»');
  const sw = read('service-worker.js');
  for (const f of startupModules()) assert.ok(sw.includes(`'./${f}'`), `${f} va en PRECACHE`);
  assert.ok(!startupModules().includes('js/i18n-en.js'), 'en español no se baja el diccionario de inglés');
  assert.match(sw, /'\.\/assets\/icons\/icon-carga\.webp'/);
  assert.doesNotMatch(html, /<img[^>]+icon-512\.png/, 'el logo de la carga no baja el ícono de 270 KB');
  assert.match(read('js/main.js'), /\$\('#bootLoad'\)\?\.remove\(\)/, 'la pantalla de carga se quita (sus animaciones seguían gastando procesador escondidas)');
  const css = read('css/components.css');
  const cards = css.match(/^(?:\.hero|\.day-chart|\.streak-row|\.board > \.row|\.profile-card|\.pstats|\.pbadges|\.pskins|#view-ajustes \.panel|\.view--paper \.hero[^{]*\.hero__row) \{[^}]*\}/gm);
  assert.ok(cards.length >= 6, 'encuentra las tarjetas');
  assert.doesNotMatch(cards.join('\n'), /backdrop-filter: blur/, 'las tarjetas van casi opacas, sin desenfoque: es lo que más frena el desplazamiento');
});

test('Probadores: lo que encontraron las cuatro personas simuladas no vuelve', () => {
  const css = read('css/components.css');
  const base = read('css/base.css');
  const desk = read('css/desktop.css');
  assert.match(css, /html \.ambient-row \.ambient-chip\.ae-lq\.is-on \{ background: var\(--ink\); \}/, '«Silencio» se lee con el cristal sólido');
  assert.match(css, /\.dlg--gate \.gate-box > \* \{ flex-shrink: 0; \}/, 'en el acceso nada se encoge ni se monta');
  assert.match(css, /\.dlg--onb-photo:not\(\.dlg--gate\) \.dlg__actions \.btn/, '«Guardar y empezar» no se estira');
  // Teclado
  for (const t of ['--focus: #1E4F96;', '--focus: #FFE6AE;']) assert.ok(read('css/tokens.css').includes(t), t);
  assert.match(base, /:focus-visible \{\s*outline: 3px solid var\(--focus\);/);
  assert.match(desk, /#settingsBack \{ display: none; \}/, 'sin paradas de teclado invisibles');
  assert.match(read('js/ui/widgets.js'), /role: 'listbox', 'aria-label': 'Países', tabindex: '-1'/);
  assert.match(read('js/ui/feedback.js'), /e\.key !== 'Enter' \|\| e\.defaultPrevented/, 'Enter en un campo = el botón principal');
  // Árabe
  assert.match(base, /\[dir="rtl"\] select \{ background-position: 14px 50%/);
  assert.match(css, /\[dir="rtl"\] \.dlg--welcome \.dlg__actions \.btn::after \{ transform: scaleX\(-1\); \}/);
  // Textos y avisos
  assert.match(read('js/ui/account.js'), /isSpanish \? 'Continuar' : tr\('Seguir'\)/, 'en inglés dice «Continue», no «Resume»');
  assert.match(read('js/ui/progress.js'), /'Empezar a estudiar' : 'Volver al reloj'/);
  assert.match(read('js/ui/progress.js'), /class: 'hero hero--compact', vars: \{ '--rank-a'/, 'el rango se lee en un perfil nuevo con tema oscuro');
  assert.match(read('js/ui/cloud-ui.js'), /store\.pref\.set\('connect_day', today\(\)\)/, '«Ahora no» se respeta el resto del día');
});

test('Árabe: los números con signo o unidad quedan en su orden', async () => {
  const { isolateNumbers } = await import('../js/i18n.js');
  const see = (s) => isolateNumbers(s).replace(/\u2066/g, '[').replace(/\u2069/g, ']').replace(/\u2068/g, '<');
  assert.equal(see('جلسة: +33 XP'), 'جلسة: [+33 XP]');
  assert.equal(see('1 من 4'), '1 من 4', 'un número solo no necesita nada');
  assert.equal(see('الحد 4 h و 70 %'), 'الحد [4 h] و [70 %]');
  assert.equal(see('21–27 ديسمبر'), '[21–27] ديسمبر');
  assert.equal(see('اليوم في 13:29.'), 'اليوم في 13:29.');
  assert.equal(isolateNumbers('مرحبًا \u2068layla_2\u2069'), 'مرحبًا \u2068layla_2\u2069', 'lo ya aislado no se toca');
});
