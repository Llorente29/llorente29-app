// supabase/functions/conta-msnotifica/envio.ts
//
// MSN1 · Lo puro de un envío de MsNotifica (lo prueban las unitarias). MsNotifica dice que manda un JSON con metadatos y un ZIP en
// base64 (https://msnotifica.com/integraciones/), pero no publica los nombres de los campos. Por eso nada depende de un nombre: el
// ZIP se reconoce por cómo empieza y los NIF por su forma. Cuando haya un envío de ejemplo, se leerán sus campos por su nombre.

/** Un ZIP en base64 empieza siempre así: «PK\x03\x04», o «PK\x05\x06» si está vacío. */
const ZIP_B64 = /^(data:[^,]{0,100},)?\s*UEs(DB|FB)/
const NIF = /^([0-9]{8}[A-Z]|[XYZKLM][0-9]{7}[A-Z]|[A-HJNP-SUVW][0-9]{7}[0-9A-J])$/
export const MARCA_ZIP = '(ZIP guardado aparte)'

export interface Envio { cuerpo: unknown; zips: string[]; nifs: string[] }

/** Separa los ZIP del resto del JSON y recoge los valores que tienen forma de NIF. */
export function leerEnvio(datos: unknown): Envio {
  const zips: string[] = []
  const nifs = new Set<string>()
  const ver = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (ZIP_B64.test(v)) { zips.push(v.replace(/^data:[^,]*,/, '').replace(/\s/g, '')); return MARCA_ZIP }
      if (v.length <= 20) {
        const n = v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=.{9}$)/, '')
        if (NIF.test(n)) nifs.add(n)
      }
      return v
    }
    if (Array.isArray(v)) return v.map(ver)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ver(x)]))
    return v
  }
  const cuerpo = ver(datos)
  return { cuerpo, zips, nifs: [...nifs] }
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf', xml: 'application/xml', html: 'text/html', htm: 'text/html', txt: 'text/plain', zip: 'application/zip',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
}
export const tipoMime = (nombre: string): string => MIME[nombre.toLowerCase().split('.').pop() ?? ''] ?? 'application/octet-stream'

/** El nombre de un documento sin sus carpetas, para enseñarlo. */
export const nombreVisible = (ruta: string): string => (ruta.split(/[\\/]/).pop() ?? '').trim().slice(-200) || 'documento'

/** La ruta en el bucket: siempre la misma para el mismo envío (un reintento pisa lo suyo) y sin letras que el almacén no admite. */
export function rutaDocumento(cuenta: string, huella: string, orden: number, nombre: string): string {
  const seguro = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(-100)
  return `${cuenta}/msnotifica/${huella}/${orden}-${seguro}`
}
