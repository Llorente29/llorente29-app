// supabase/functions/conta-msnotifica/envio.ts
//
// MSN1 · Lo puro de un envío de MsNotifica (lo prueban las unitarias). El ejemplo de https://msnotifica.com/integraciones/ (una
// simulación de 2024) es {"mensaje": {"ID", "Emisor", "Notificado", "Asunto", "Cuerpo", "Fecha", "Estado", "Plataforma"},
// "adjunto": {"Base64", "Extension": "zip"}}. Los campos del mensaje los lee la base (conta_msnotifica_apuntar). Aquí el ZIP se
// reconoce por cómo empieza y los NIF por su forma, estén donde estén: si un envío real trae algo más, no se pierde.

/** Un ZIP en base64 empieza siempre así: «PK\x03\x04», o «PK\x05\x06» si está vacío. */
const ZIP_B64 = /^(data:[^,]{0,100},)?\s*UEs(DB|FB)/
const NIF = /^([0-9]{8}[A-Z]|[XYZKLM][0-9]{7}[A-Z]|[A-HJNP-SUVW][0-9]{7}[0-9A-J])$/
export const MARCA_ZIP = '(ZIP guardado aparte)'

export interface Envio { cuerpo: unknown; zips: string[]; nifs: string[]; sueltos: { nombre: string; base64: string }[] }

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
  // Un adjunto que no es un ZIP («Extension»: "pdf"): es el documento mismo.
  const sueltos: Envio['sueltos'] = []
  const adjunto = (cuerpo as { adjunto?: { Base64?: unknown; Extension?: unknown } } | null)?.adjunto
  if (typeof adjunto?.Base64 === 'string' && adjunto.Base64 && adjunto.Base64 !== MARCA_ZIP) {
    const ext = String(adjunto.Extension ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
    sueltos.push({ nombre: ext ? `documento.${ext}` : 'documento', base64: adjunto.Base64.replace(/\s/g, '') })
    adjunto.Base64 = '(guardado aparte)'
  }
  return { cuerpo, zips, nifs: [...nifs], sueltos }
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

/** Lo que identifica un envío: todo menos los documentos, si trae el ID del mensaje (reenviado a mano, el ZIP puede venir hecho otra vez). */
export function identidad(cuerpo: unknown): string | null {
  const id = (cuerpo as { mensaje?: { ID?: unknown } } | null)?.mensaje?.ID
  return (typeof id === 'number' || (typeof id === 'string' && id.trim())) ? JSON.stringify((cuerpo as { mensaje: unknown }).mensaje) : null
}
