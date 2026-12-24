// supabase/functions/conta-dehu/lema.ts
//
// DEH1 · El servicio web de la DEHú para quien recoge por muchos NIF (LEMA, especificación 4.x de la AEAD): cómo se pregunta y cómo se lee.
// SOLO «localiza», que lista lo pendiente sin abrir nada. La otra operación, la que abre una notificación y hace correr el plazo, no está
// en este fichero ni en ninguno, y una prueba lo vigila.
//
// La petición va firmada (WS-Security, X.509, RSA-SHA512, canonicalización exclusiva). Los trozos firmados se escriben ya en su forma canónica
// —cada uno declara sus espacios de nombres, en orden, y sin huecos—, así que lo que se firma es, letra a letra, lo que se envía.
// Sin red ni entorno: lo prueba tests/unit/modules/conta/dehu/lema.test.ts.

export const DIRECCION = {
  pruebas: 'https://se-gd-dehuws.redsara.es/ws/v2/lema',
  real: 'https://gd-dehuws.redsara.es/ws/v2/lema',
} as const
export type Entorno = keyof typeof DIRECCION

const SOAP = 'http://schemas.xmlsoap.org/soap/envelope/', LOC = 'http://administracion.gob.es/punto-unico-notificaciones/localiza'
const WSS = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-', DS = 'http://www.w3.org/2000/09/xmldsig#'
const WSU = `${WSS}wssecurity-utility-1.0.xsd`, X509 = `${WSS}x509-token-profile-1.0#X509v3`
const C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#', SHA512 = 'http://www.w3.org/2001/04/xmlenc#sha512'

export interface Llave { clave: CryptoKey; certificado: string }
export interface Envio { id: string; origen: string; concepto: string; descripcion: string; organismo: string; raiz: string; puesta: string; titular: string }
export interface Respuesta { envios: Envio[]; total: number | null; hayMas: boolean }

/** Lo que contesta la DEHú cuando no va bien. «parar»: no es de un cliente, es del certificado o del cupo, y no tiene sentido seguir. */
export class FalloDehu extends Error {
  constructor(readonly codigo: string, mensaje: string, readonly parar: boolean) { super(mensaje) }
}
// La cabecera o la firma, el certificado revocado o distinto, y los topes de peticiones.
const PARAN = new Set(['1005', '1006', '1101', '1102', '1103', '1104', '1105', '1106', '3005', '3006', '4303', '4304'])

const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of new Uint8Array(b as ArrayBuffer)) s += String.fromCharCode(x); return btoa(s) }
const dePem = (pem: string, que: string): Uint8Array<ArrayBuffer> => {
  const m = new RegExp(`-----BEGIN ${que}-----([A-Za-z0-9+/=\\s]+)-----END ${que}-----`).exec(pem.replace(/\\n/g, '\n'))
  if (!m) throw new Error(`Falta el bloque ${que}`)
  return Uint8Array.from(atob(m[1].replace(/\s+/g, '')), (c) => c.charCodeAt(0))
}

/** La clave (PKCS#8, sin contraseña) y la parte pública de quien recoge. La clave entra sin poder volver a sacarse. */
export async function abrirLlave(clavePem: string, certificadoPem: string): Promise<Llave> {
  const clave = await crypto.subtle.importKey('pkcs8', dePem(clavePem, 'PRIVATE KEY'), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' }, false, ['sign'])
  return { clave, certificado: b64(dePem(certificadoPem, 'CERTIFICATE')) }
}

export async function peticion(nif: string, pagina: number, llave: Llave, ahora: Date = new Date(), id: string = crypto.randomUUID()): Promise<string> {
  // Solo letras y números: nada que escapar dentro del XML.
  if (!/^[A-Z0-9]{9}$/.test(nif)) throw new Error('El NIF no tiene nueve letras o números')
  const letras = new TextEncoder(), hora = (d: Date) => d.toISOString()
  const cuerpo = `<soapenv:Body xmlns:soapenv="${SOAP}" xmlns:wsu="${WSU}" wsu:Id="C-${id}"><loc:Localiza xmlns:loc="${LOC}"><loc:nifTitular>${nif}</loc:nifTitular><loc:tipoEnvio>2</loc:tipoEnvio></loc:Localiza>`
    + `<loc:opcionesLocaliza xmlns:loc="${LOC}"><loc:opcion tipo="dehu.paginador.pagina">${pagina}</loc:opcion></loc:opcionesLocaliza></soapenv:Body>`
  const sello = `<wsu:Timestamp xmlns:wsu="${WSU}" wsu:Id="T-${id}"><wsu:Created>${hora(ahora)}</wsu:Created><wsu:Expires>${hora(new Date(ahora.getTime() + 300_000))}</wsu:Expires></wsu:Timestamp>`
  const referencia = async (de: string, trozo: string) => `<ds:Reference URI="#${de}-${id}"><ds:Transforms><ds:Transform Algorithm="${C14N}"></ds:Transform></ds:Transforms>`
    + `<ds:DigestMethod Algorithm="${SHA512}"></ds:DigestMethod><ds:DigestValue>${b64(await crypto.subtle.digest('SHA-512', letras.encode(trozo)))}</ds:DigestValue></ds:Reference>`
  const firmado = `<ds:SignedInfo xmlns:ds="${DS}"><ds:CanonicalizationMethod Algorithm="${C14N}"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha512"></ds:SignatureMethod>`
    + `${await referencia('C', cuerpo)}${await referencia('T', sello)}</ds:SignedInfo>`
  const firma = b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', llave.clave, letras.encode(firmado)))
  return `<soapenv:Envelope xmlns:soapenv="${SOAP}"><soapenv:Header><wsse:Security xmlns:wsse="${WSS}wssecurity-secext-1.0.xsd" xmlns:wsu="${WSU}">`
    + `<wsse:BinarySecurityToken EncodingType="${WSS}soap-message-security-1.0#Base64Binary" ValueType="${X509}" wsu:Id="X-${id}">${llave.certificado}</wsse:BinarySecurityToken>${sello}`
    + `<ds:Signature xmlns:ds="${DS}">${firmado}<ds:SignatureValue>${firma}</ds:SignatureValue><ds:KeyInfo><wsse:SecurityTokenReference><wsse:Reference URI="#X-${id}" ValueType="${X509}"/></wsse:SecurityTokenReference></ds:KeyInfo></ds:Signature>`
    + `</wsse:Security></soapenv:Header>${cuerpo}</soapenv:Envelope>`
}

const claro = (t: string) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, x: string) => x.replace(/&/g, '&amp;')).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()]!).trim()
/** Lo que hay dentro de cada elemento con ese nombre, sea cual sea su prefijo. Ninguno de los que se leen se anida en sí mismo. */
const dentro = (xml: string, nombre: string) => [...xml.matchAll(new RegExp(`<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?(?<!/)>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}\\s*>`, 'g'))].map((m) => m[1])
const texto = (xml: string, nombre: string) => claro(dentro(xml, nombre)[0] ?? '')

export function leerRespuesta(xml: string): Respuesta {
  const fallo = dentro(xml, 'Fault')[0]
  if (fallo !== undefined) {
    const dicho = texto(fallo, 'faultstring') || texto(fallo, 'Text') || 'sin explicación', codigo = /\b\d{4}\b/.exec(dicho)?.[0] ?? ''
    throw new FalloDehu(codigo, `La DEHú contesta: ${dicho}`.slice(0, 300), PARAN.has(codigo))
  }
  const r = dentro(xml, 'RespuestaLocaliza')[0]
  if (r === undefined) throw new FalloDehu('', 'La DEHú ha contestado algo que no se entiende', false)
  const codigo = texto(r, 'codigoRespuesta')
  if (codigo !== '200') throw new FalloDehu(codigo, `La DEHú contesta: ${codigo} ${texto(r, 'descripcionRespuesta')}`.slice(0, 300), PARAN.has(codigo))
  const envios = dentro(dentro(r, 'envios')[0] ?? '', 'item').map((x): Envio => {
    const e = {
      id: texto(x, 'identificador'), origen: texto(x, 'codigoOrigen'), concepto: texto(x, 'concepto'), descripcion: texto(x, 'descripcion'),
      organismo: texto(dentro(x, 'organismoEmisor')[0] ?? '', 'nombreOrganismo'), raiz: texto(dentro(x, 'organismoEmisorRaiz')[0] ?? '', 'nombreOrganismo'),
      puesta: texto(x, 'fechaPuestaDisposicion'), titular: texto(x, 'nifTitular'),
    }
    // Una a medias no se salta: se perdería sin que nadie lo supiera.
    if (!e.id || !e.origen || Number.isNaN(Date.parse(e.puesta))) throw new FalloDehu('', 'La DEHú ha mandado una notificación incompleta', false)
    return e
  })
  const total = /totalResultados\s*"[^>]*>\s*(\d+)/.exec(r)?.[1]
  return { envios, total: total === undefined ? null : Number(total), hayMas: /^(1|true)$/i.test(texto(r, 'hayMasResultados')) }
}

/** Todo lo pendiente de un NIF. O entero, o fallo: con la mitad de las páginas parecería que lo demás ya no está pendiente. */
export async function localizar(nif: string, preguntar: (xml: string) => Promise<string>, llave: Llave): Promise<Envio[]> {
  const todos = new Map<string, Envio>()
  for (let pagina = 1; pagina <= 40; pagina++) {
    const r = leerRespuesta(await preguntar(await peticion(nif, pagina, llave)))
    for (const e of r.envios) {
      if (e.titular && e.titular.toUpperCase() !== nif) throw new FalloDehu('', 'La DEHú ha mandado una notificación de otro titular', false)
      todos.set(`${e.origen}:${e.id}`, e)
    }
    if (!r.hayMas) return [...todos.values()]
  }
  throw new FalloDehu('', 'Demasiadas páginas en la respuesta de la DEHú', false)
}
