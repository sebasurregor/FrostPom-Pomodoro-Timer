/*
 * FrostPom — idiomas (v5.2.0: 15 idiomas).
 *
 * Cómo funciona:
 *  - El texto original del código está en español y sirve de "llave".
 *  - js/i18n-en.js tiene la traducción al inglés de cada frase, y js/i18n/<idioma>.js la de los
 *    demás idiomas (alemán, francés, japonés…). Solo se descarga el archivo del idioma activo.
 *  - t('Te faltan {n} XP', { n: 40 }) devuelve la frase en el idioma activo con los datos puestos.
 *  - h() (dom.js) traduce solo los textos que crea, y translateDom() traduce el HTML fijo.
 *  - Si una frase no está en el diccionario de un idioma, se muestra en inglés (y si tampoco está
 *    en inglés, en español). Nunca se rompe nada.
 *
 * Idioma: el que la persona eligió en Ajustes; si no eligió, el del sistema (si FrostPom habla ese
 * idioma); y si no, inglés.
 */
const KEY = 'st2_lang';
// (v5.2.0) En el orden en que salen en Ajustes. name = como se escribe en ese idioma.
export const LANGS = Object.freeze([
  { id: 'es', name: 'Español', locale: 'es-CO' },
  { id: 'en', name: 'English', locale: 'en-US' },
  { id: 'de', name: 'Deutsch', locale: 'de-DE' },
  { id: 'fr', name: 'Français', locale: 'fr-FR' },
  { id: 'ja', name: '日本語', locale: 'ja-JP' },
  { id: 'ko', name: '한국어', locale: 'ko-KR' },
  { id: 'pt-BR', name: 'Português (BR)', locale: 'pt-BR' },
  { id: 'ru', name: 'Русский', locale: 'ru-RU' },
  { id: 'it', name: 'Italiano', locale: 'it-IT' },
  { id: 'id', name: 'Indonesia', locale: 'id-ID' },
  { id: 'ar', name: 'عربي', locale: 'ar-u-nu-latn', dir: 'rtl' }, // números 0-9, como en el resto de la app
  { id: 'tr', name: 'Türkçe', locale: 'tr-TR' },
  { id: 'vi', name: 'Tiếng Việt', locale: 'vi-VN' },
  { id: 'zh-CN', name: '简体中文', locale: 'zh-CN' },
  { id: 'zh-TW', name: '繁體中文', locale: 'zh-TW' },
].map(Object.freeze));
const IDS = new Set(LANGS.map((l) => l.id));

/** El idioma de FrostPom que corresponde a un idioma del sistema ("pt-PT" → 'pt-BR', "zh-HK" → 'zh-TW'). */
export function matchLang(tag) {
  const t = String(tag || '').trim();
  if (!t) return null;
  if (IDS.has(t)) return t;
  const [base] = t.toLowerCase().split(/[-_]/);
  if (base === 'zh') return /hant|tw|hk|mo/i.test(t) ? 'zh-TW' : 'zh-CN';
  if (base === 'pt') return 'pt-BR';
  if (base === 'in') return 'id'; // Android antiguo llama "in" al indonesio
  return IDS.has(base) ? base : null;
}

function saved() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function detect() {
  if (typeof window === 'undefined') return 'es'; // pruebas en Node: siempre español
  const s = saved();
  if (IDS.has(s)) return s;
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
  for (const l of list) {
    const id = matchLang(l);
    if (id) return id;
  }
  return 'en'; // para abrirse al mundo: un idioma que FrostPom aún no habla ve la app en inglés
}

export const lang = detect();
const INFO = LANGS.find((l) => l.id === lang) || LANGS[0];
export const locale = INFO.locale;
export const dir = INFO.dir || 'ltr';
export const isEnglish = lang === 'en';
export const isSpanish = lang === 'es';

// (v5.2.0) El diccionario del idioma activo (si no es español ni inglés). Se pide antes de que arranque
// la app (los módulos que importan este esperan), así la primera pantalla ya sale en ese idioma.
// Sin conexión y sin copia guardada: inglés.
// El inglés también se pide solo si hace falta: en español no se usa, y son unos 35 KB menos al abrir.
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const load = (file) => import(file).then((m) => m.default, () => null);
const [EN, DICT] = lang === 'es' ? [{}, null] : await Promise.all([
  load('./i18n-en.js').then((d) => d || {}),
  lang === 'en' ? null : load(`./i18n/${lang}.js`),
]);

/** La traducción tal cual está en el diccionario (con todas sus formas de plural, si las tiene). */
export function trRaw(text) {
  if (lang === 'es' || typeof text !== 'string') return text;
  if (DICT && has(DICT, text)) return DICT[text];
  return has(EN, text) ? EN[text] : text;
}
// (v5.2.0) Palabras con varias formas de plural ('one:день|few:дня|many:дней|other:дня'): fuera de
// U.plural() se usa la forma general ("other").
const FORMS = /^(zero|one|two|few|many|other):/;
/** Traduce una frase exacta (sin datos). Si no hay traducción, la deja igual. */
export function tr(text) {
  const out = trRaw(text);
  if (typeof out !== 'string' || !FORMS.test(out)) return out;
  const other = out.split('|').find((f) => f.startsWith('other:'));
  return (other || out.split('|')[0]).replace(FORMS, '');
}

/** Traduce y llena los datos: t('Hola, {nombre}', { nombre: 'Ana' }). */
export function t(text, vars) {
  const out = tr(text);
  if (!vars) return out;
  const filled = out.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? isolateData(String(vars[k])) : m));
  return dir === 'rtl' ? isolateNumbers(filled) : filled;
}

// En árabe (de derecha a izquierda), los nombres en letra latina y los números con unidad se desordenan:
// «+33 XP» se leía «XP 33+» y «25 + 5», «5 + 25». Los aisladores de Unicode los dejan en su orden.
const LTR = '\u2066'; // aquí empieza algo que va de izquierda a derecha
const AUTO = '\u2068'; // aquí empieza un dato: su dirección la decide su primera letra
const END = '\u2069';
/** Un número con su unidad o una cuenta corta («5 h 12 min», «25 + 5»): en árabe se lee igual que en los demás. */
export const isolateLtr = (text) => (dir === 'rtl' ? LTR + text + END : text);
const isolateData = (text) => (dir === 'rtl' && /[A-Za-z]/.test(text) && !text.includes(LTR) ? AUTO + text + END : text);
// Lo que se desordena: con signo («+33 XP»), rangos y fechas («21–27», «1/2») y con unidad («5 h»). Un número solo se lee bien.
const UNIT = '\\s?(?:XP|min|h|s|%)(?![A-Za-z])';
const NUM = '\\d+(?:[.,:]\\d+)*';
const TANGLED = new RegExp(`[+\u2212-]${NUM}(?:${UNIT})?|${NUM}(?:[–/-]${NUM})+(?:${UNIT})?|${NUM}${UNIT}`, 'g');
/** Aísla los números que se desordenan en una frase. Lo que ya está aislado no se toca. */
export const isolateNumbers = (text) => text.split(/([\u2066\u2068][^\u2069]*\u2069)/)
  .map((part, i) => (i % 2 ? part : part.replace(TANGLED, (n) => LTR + n + END)))
  .join('');

/** Cambia el idioma y recarga la app para que todo salga en el idioma nuevo. */
export function setLang(id) {
  if (!IDS.has(id)) return;
  try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento: solo para esta vez */ }
  location.reload();
}
export const chosenLang = () => saved();

const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];

/** Traduce el HTML fijo (textos y atributos) una sola vez, al arrancar. */
export function translateDom(root = document.body) {
  document.documentElement.lang = lang;
  document.documentElement.dir = dir; // (v5.2.0) árabe: de derecha a izquierda
  if (lang === 'es' || !root) return;
  document.title = tr(document.title);
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute('content', tr(meta.getAttribute('content')));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const raw = n.nodeValue;
    const key = raw.trim();
    if (!key) continue;
    const out = tr(key);
    if (out !== key) n.nodeValue = raw.replace(key, () => out);
  }
  for (const el of root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v) el.setAttribute(a, tr(v));
    }
  }
}
