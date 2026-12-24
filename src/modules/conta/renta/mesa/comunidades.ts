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
