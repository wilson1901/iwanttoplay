/** Catálogo de deportes de la v1 (CU-06). En producción vive en la tabla `sports`; esto es la semilla y el fallback del cliente. */
export interface Sport {
  code: string;
  name: string;
  icon: string;
  synonyms: string[];
}

export const SPORTS: Sport[] = [
  { code: 'futbol', name: 'Fútbol', icon: '⚽', synonyms: ['pichanga', 'fulbito', 'futsal', 'soccer', 'fulbo'] },
  { code: 'voley', name: 'Vóley', icon: '🏐', synonyms: ['voleibol', 'volley', 'voley playa'] },
  { code: 'basquet', name: 'Básquet', icon: '🏀', synonyms: ['basket', 'baloncesto', 'basketball'] },
  { code: 'tenis', name: 'Tenis', icon: '🎾', synonyms: ['tennis'] },
  { code: 'padel', name: 'Pádel', icon: '🏓', synonyms: ['paddle'] },
  { code: 'running', name: 'Running', icon: '🏃', synonyms: ['correr', 'trote', 'carrera'] },
  { code: 'ciclismo', name: 'Ciclismo', icon: '🚴', synonyms: ['bici', 'bicicleta', 'mtb'] },
  { code: 'otro', name: 'Otro', icon: '✨', synonyms: [] },
];

/** Quita tildes, pasa a minúsculas y recorta espacios (RF-06.1). */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Devuelve los deportes que coinciden con lo escrito, por nombre, código o sinónimo. */
export function matchSports(query: string, catalog: Sport[] = SPORTS): Sport[] {
  const q = normalize(query);
  if (!q) return [];
  return catalog.filter(
    (s) =>
      normalize(s.name).includes(q) ||
      s.code.includes(q) ||
      s.synonyms.some((syn) => normalize(syn).includes(q) || q.includes(normalize(syn))),
  );
}
