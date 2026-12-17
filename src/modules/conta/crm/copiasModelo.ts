// src/modules/conta/crm/copiasModelo.ts
//
// CRM P4 · CC, CCO y «Responder a todos» al contestar un correo, como Gmail (tests/unit/modules/conta/crm/copiasModelo.test.ts).
// Sin pintar nada: lo que se escribe en CC o CCO hecho lista, la primera dirección mala (lo mismo que mira la base en
// _conta_crm_correos_limpios) y a quién más hay que contestar en «a todos» (los del Para y el CC del último correo que
// llegó, menos el contacto y nuestras propias direcciones).

export const MAX_COPIAS = 20
const CORREO = /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/
const EN_CABECERA = /[^\s<>",;:()]+@[^\s<>",;:()]+\.[^\s<>",;:()]+/g

/** «Ana <ana@x.es>, luis@y.es; ...» → ['ana@x.es', 'luis@y.es']: en minúsculas, sin huecos ni repetidas. */
export function partirDirecciones(texto: string | null | undefined): string[] {
  const r: string[] = []
  for (const trozo of (texto ?? '').split(/[,;\s]+/)) {
    const d = trozo.replace(/^.*</, '').replace(/>.*$/, '').trim().toLowerCase()
    if (d && !r.includes(d)) r.push(d)
  }
  return r
}

/** Por qué no se pueden mandar estas copias (null si se puede). */
export function errorCopias(cc: string[], cco: string[]): string | null {
  for (const [que, lista] of [['CC', cc], ['CCO', cco]] as const) {
    const mala = lista.find((d) => !CORREO.test(d))
    if (mala) return `En ${que}, «${mala}» no es una dirección de correo.`
    if (lista.length > MAX_COPIAS) return `En ${que} caben como mucho ${MAX_COPIAS} direcciones.`
  }
  return null
}

/** Las direcciones que aparecen en las cabeceras Para y CC de un correo (puede llevar nombres: «Ana <ana@x.es>»). */
export function deCabeceras(...cabeceras: (string | null | undefined)[]): string[] {
  const r: string[] = []
  for (const h of cabeceras) for (const d of (h ?? '').match(EN_CABECERA) ?? []) {
    const x = d.toLowerCase()
    if (!r.includes(x)) r.push(x)
  }
  return r
}

/** «Responder a todos»: los demás del Para y el CC del correo, sin el contacto (ya va en Para) ni lo nuestro. */
export function aTodos(para: string | null | undefined, cc: string | null | undefined, contacto: string, nuestras: (string | null | undefined)[]): string[] {
  const fuera = new Set([contacto, ...nuestras].filter((x): x is string => !!x).map((x) => x.trim().toLowerCase()))
  return deCabeceras(para, cc).filter((d) => !fuera.has(d))
}

/** Para el aviso de envío: «, con copia a 2 personas» (las ocultas no se cuentan aparte: también son copias). */
export function textoCopias(cc: string[], cco: string[]): string {
  const n = cc.length + cco.length
  return n === 0 ? '' : n === 1 ? ', con copia a 1 persona' : `, con copia a ${n} personas`
}
