// supabase/functions/_shared/cobros/textosAviso.ts
//
// FP2c · Los textos del aviso de impagado, por empresa (Julio, 13/12 «ok»). Puro: lo usan la pantalla de Ajustes › Pagos y
// TPV (editar y vista previa) y, cuando exista el envío, quien mande el aviso. Nada a medida de una empresa: cada una
// escribe el suyo; sin texto propio, el de serie.
//   · Un texto por aviso (1, 2, 3…), con tres tonos de serie: 1 amable, 2 recordando, 3 firme.
//   · Huecos entre llaves: {nombre} {empresa} {mes} {importe} {referencia} {formas}. {formas} es obligatorio: es lo que le
//     dice al cliente cómo pagar (tarjeta, Bizum, transferencia…, las que la empresa tiene «En el aviso»).
//   · Vacío o «volver al de serie» = el de serie. Nunca sale un hueco sin rellenar: se rechaza al guardar.

export interface TextoAviso { asunto: string; cuerpo: string }
/** Los textos propios de la empresa, por número de aviso («1», «2»…). Lo que falta, va de serie. */
export type TextosAviso = Record<string, TextoAviso>

export const HUECOS = [
  { id: 'nombre', etiqueta: 'Nombre', ejemplo: 'Cliente de ejemplo' },
  { id: 'empresa', etiqueta: 'Empresa', ejemplo: 'Tu empresa' },
  { id: 'mes', etiqueta: 'Mes', ejemplo: 'noviembre' },
  { id: 'importe', etiqueta: 'Importe', ejemplo: '51,00 €' },
  { id: 'referencia', etiqueta: 'Referencia', ejemplo: 'REC 2026-11/0001' },
  { id: 'formas', etiqueta: 'Formas de pago', ejemplo: '' },
] as const
export type HuecoId = (typeof HUECOS)[number]['id']

export const MAX_ASUNTO = 200
export const MAX_CUERPO = 4000

export const TONOS = ['amable', 'recordando', 'firme'] as const
export type Tono = (typeof TONOS)[number]

/** El tono de serie de un aviso: el primero, amable; el último, firme; los de en medio, recordando. */
export function tonoDe(n: number, de: number): Tono {
  if (n <= 1) return 'amable'
  return n >= de ? 'firme' : 'recordando'
}

export const TEXTOS_DE_SERIE: Readonly<Record<Tono, TextoAviso>> = {
  amable: {
    asunto: 'Recibo de {mes} pendiente · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nEl recibo de {mes} ({importe}) no se ha podido cobrar. Puedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este mensaje y lo miramos. Gracias.\n\n{empresa}',
  },
  recordando: {
    asunto: 'Te recordamos el recibo de {mes} · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nTe recordamos que el recibo de {mes} ({importe}) sigue pendiente. Puedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este mensaje y lo miramos. Gracias.\n\n{empresa}',
  },
  firme: {
    asunto: 'Último aviso: recibo de {mes} pendiente · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nEste es el último aviso: el recibo de {mes} ({importe}) sigue sin pagarse y, pasado este plazo, lo tendremos que gestionar de otra forma. Puedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este mensaje y lo miramos.\n\n{empresa}',
  },
}

export const textoDeSerie = (n: number, de: number): TextoAviso => TEXTOS_DE_SERIE[tonoDe(n, de)]

/** El texto de este aviso: el propio de la empresa o, si no lo hay, el de serie. */
export function textoDelAviso(textos: TextosAviso | null | undefined, n: number, de: number): TextoAviso {
  const t = textos?.[String(n)]
  return t && t.asunto.trim() && t.cuerpo.trim() ? t : textoDeSerie(n, de)
}

const RE_HUECO = /\{([^{}]*)\}/g

/** Los huecos que no existen («{nombre}» sí; «{cliente}» no). */
export function huecosDesconocidos(texto: string): string[] {
  const buenos = new Set<string>(HUECOS.map((h) => h.id))
  return [...new Set([...texto.matchAll(RE_HUECO)].map((m) => m[1]).filter((id) => !buenos.has(id)))]
}

/** Si un texto no vale, la frase de por qué; si vale, null. */
export function errorDeTexto(t: TextoAviso): string | null {
  if (!t.asunto.trim()) return 'Escribe el asunto.'
  if (!t.cuerpo.trim()) return 'Escribe el mensaje.'
  if (t.asunto.length > MAX_ASUNTO) return `El asunto es demasiado largo (máximo ${MAX_ASUNTO} letras).`
  if (t.cuerpo.length > MAX_CUERPO) return `El mensaje es demasiado largo (máximo ${MAX_CUERPO} letras).`
  const malos = huecosDesconocidos(`${t.asunto}\n${t.cuerpo}`)
  if (malos.length) return `No existe el hueco ${malos.map((m) => `{${m}}`).join(', ')}. Los que hay: ${HUECOS.map((h) => `{${h.id}}`).join(' ')}.`
  if (!t.cuerpo.includes('{formas}')) return 'Falta {formas}: sin él, tu cliente no sabría cómo pagar.'
  return null
}

/** Rellena los huecos. Un hueco sin valor se queda como está (no se inventa nada). */
export function rellenar(texto: string, valores: Partial<Record<HuecoId, string>>): string {
  return texto.replace(RE_HUECO, (m, id: string) => (id in valores ? (valores as Record<string, string>)[id] ?? m : m))
}

/** Lo que ve la vista previa: el texto del aviso con los datos de ejemplo y las formas que saldrían. */
export function vistaPrevia(t: TextoAviso, empresa: string, formas: string): TextoAviso {
  const ej = Object.fromEntries(HUECOS.map((h) => [h.id, h.ejemplo])) as Record<HuecoId, string>
  const v = { ...ej, empresa: empresa || ej.empresa, formas }
  return { asunto: rellenar(t.asunto, v), cuerpo: rellenar(t.cuerpo, v) }
}
