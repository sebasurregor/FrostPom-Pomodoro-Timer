/**
 * FrostPom — (v6.0.0) Un solo juego de íconos de línea (estilo Lucide: trazo de 2, puntas
 * redondeadas, rejilla de 24). Para la interfaz: botones, filas y avisos. Los dibujos del autor
 * (gemas, fuego, compañeros) siguen siendo sus imágenes; esto reemplaza a los emojis sueltos.
 */
import { svg } from './dom.js';

const PATHS = {
  'user-plus': ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M19 8v6', 'M22 11h-6'],
  mail: ['M4 6h16v12H4z', 'M4 7l8 6 8-6'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
  check: ['M20 6 9 17l-5-5'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  calendar: ['M4 5h16v16H4z', 'M16 3v4', 'M8 3v4', 'M4 11h16'],
  'credit-card': ['M2 6h20v12H2z', 'M2 10h20'],
  unlock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 7.9-1'],
  timer: ['M10 2h4', 'M12 14l3-3', 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z'],
  palette: ['M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1 3.7A1.6 1.6 0 0 1 12 22z', 'M7.5 10.5h.01', 'M12 7.5h.01', 'M16.5 10.5h.01'],
  'shield-off': ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M4 4l16 16'],
  'rotate-ccw': ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
  'chevron-right': ['M9 18l6-6-6-6'],
  smartphone: ['M7 2h10v20H7z', 'M11 18h2'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  layers: ['M12 2 2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
};

/** Un ícono de línea. name: una clave de PATHS. size en px. */
export function icon(name, size = 22, cls = '') {
  const paths = PATHS[name] || [];
  return svg('svg', {
    viewBox: '0 0 24 24', width: size, height: size, class: `ico ico--${name} ${cls}`.trim(),
    fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, ...paths.map((d) => svg('path', { d })));
}
