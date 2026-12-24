// src/modules/conta/renta/mesa/comunidades.ts
//
// REN3 · La comunidad en la que se vive el 31 de diciembre. Navarra y el País Vasco no hacen esta renta: tienen la suya.
export const MADRID = 'madrid'
export const COMUNIDADES: readonly { clave: string; nombre: string }[] = [
  { clave: 'andalucia', nombre: 'Andalucía' }, { clave: 'aragon', nombre: 'Aragón' }, { clave: 'asturias', nombre: 'Asturias' }, { clave: 'baleares', nombre: 'Illes Balears' },
  { clave: 'canarias', nombre: 'Canarias' }, { clave: 'cantabria', nombre: 'Cantabria' }, { clave: 'castilla_la_mancha', nombre: 'Castilla-La Mancha' }, { clave: 'castilla_y_leon', nombre: 'Castilla y León' },
  { clave: 'cataluna', nombre: 'Cataluña' }, { clave: 'ceuta', nombre: 'Ceuta' }, { clave: 'extremadura', nombre: 'Extremadura' }, { clave: 'galicia', nombre: 'Galicia' },
  { clave: MADRID, nombre: 'Madrid' }, { clave: 'melilla', nombre: 'Melilla' }, { clave: 'murcia', nombre: 'Murcia' }, { clave: 'la_rioja', nombre: 'La Rioja' }, { clave: 'valenciana', nombre: 'Comunitat Valenciana' },
]
export const nombreComunidad = (clave: string | null) => COMUNIDADES.find((c) => c.clave === clave)?.nombre ?? clave

// ── Dónde vive ──
/** La comunidad de cada provincia, por los dos primeros números del código postal. Álava, Gipuzkoa, Navarra y Bizkaia no hacen esta renta. */
const DE_PROVINCIA: Readonly<Record<string, string>> = Object.fromEntries(([
  ['andalucia', '04 11 14 18 21 23 29 41'], ['aragon', '22 44 50'], ['asturias', '33'], ['baleares', '07'], ['canarias', '35 38'], ['cantabria', '39'],
  ['castilla_la_mancha', '02 13 16 19 45'], ['castilla_y_leon', '05 09 24 34 37 40 42 47 49'], ['cataluna', '08 17 25 43'], ['ceuta', '51'], ['extremadura', '06 10'],
  ['galicia', '15 27 32 36'], ['madrid', '28'], ['melilla', '52'], ['murcia', '30'], ['la_rioja', '26'], ['valenciana', '03 12 46'],
] as const).flatMap(([c, ps]) => ps.split(' ').map((p) => [p, c])))
/** Por el código postal; sin él, solo si la provincia viene como número o es Madrid. Null si no se sabe. */
export function comunidadDe(codigoPostal: string | null, provincia: string | null): string | null {
  const cp = codigoPostal?.trim() ?? ''
  if (/^\d{5}$/.test(cp)) return DE_PROVINCIA[cp.slice(0, 2)] ?? null
  const p = provincia?.trim() ?? ''
  return /^\d{1,2}$/.test(p) ? DE_PROVINCIA[p.padStart(2, '0')] ?? null : /^(comunidad de )?madrid$/i.test(p) ? 'madrid' : null
}
/** Ceuta y Melilla tienen su propia deducción, que el motor no hace. */
export const calculaSumied = (comunidad: string | null) => comunidad !== 'ceuta' && comunidad !== 'melilla'
