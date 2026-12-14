// supabase/functions/_shared/cobros/textosAviso.ts
//
// FP2c · Los textos del aviso de impagado, por empresa (Julio, 13/12 «ok»). Puro: lo usan la pantalla de Ajustes › Pagos y
// TPV (editar y vista previa) y, cuando exista el envío, quien mande el aviso. Nada a medida de una empresa: cada una
// escribe el suyo; sin texto propio, el de serie.
//   · Un texto por aviso (1, 2, 3…), con tres tonos de serie: 1 amable, 2 recordando, 3 firme.
//   · Huecos entre llaves: {nombre} {empresa} {mes} {importe} {referencia} {formas}. {formas} es obligatorio: es lo que le
//     dice al cliente cómo pagar (tarjeta, Bizum, transferencia…, las que la empresa tiene «En el aviso»).
//   · Vacío o «volver al de serie» = el de serie. Nunca sale un hueco sin rellenar: se rechaza al guardar.
// FP2d (Julio, 14/12) · Y un cuarto modelo, el aviso de SUSPENSIÓN del servicio por impago (clave «suspension»), que se
//   prepara el día del mes que diga la empresa (de serie, sin suspensión). Hueco {dia_suspension}: solo si la empresa la
//   tiene puesta. El aviso firme de serie, con suspensión, dice el día; sin ella, no la menciona.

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
  { id: 'dia_suspension', etiqueta: 'Día de suspensión', ejemplo: '18' },
] as const
export type HuecoId = (typeof HUECOS)[number]['id']

export const MAX_ASUNTO = 200
export const MAX_CUERPO = 4000

export const TONOS = ['amable', 'recordando', 'firme', 'suspension'] as const
/** FP2d · La clave del aviso de suspensión en los textos propios. */
export const CLAVE_SUSPENSION = 'suspension'
export type Tono = (typeof TONOS)[number]

/** El tono de serie de un aviso: el primero, amable; el último, firme; los de en medio, recordando. */
export function tonoDe(n: number, de: number): Tono {
  if (n <= 1) return 'amable'
  return n >= de ? 'firme' : 'recordando'
}

/** FP2d · Los textos de serie (Julio, 14/12). El firme tiene dos: sin suspensión y con ella (dice el día). */
export const TEXTOS_DE_SERIE: Readonly<Record<Tono, TextoAviso>> = {
  amable: {
    asunto: 'Tu recibo de {mes} no se ha podido cobrar · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nEl banco nos ha devuelto el recibo de {mes}, de {importe}. Suele ser un despiste o un cambio de cuenta.\n\nPuedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este correo y lo comprobamos. Gracias.\n\n{empresa}',
  },
  recordando: {
    asunto: 'Recordatorio: recibo de {mes} pendiente · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nHace unos días te avisamos de que el recibo de {mes} ({importe}) estaba pendiente y aún no nos consta el pago.\n\nPuedes pagarlo {formas}.\n\nSi tienes algún problema para pagarlo, responde a este correo y buscamos una solución.\n\n{empresa}',
  },
  firme: {
    asunto: 'Último aviso: recibo de {mes} pendiente · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nSeguimos sin recibir el pago del recibo de {mes} ({importe}). Este es el último aviso.\n\nPuedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este correo con el justificante.\n\n{empresa}',
  },
  suspension: {
    asunto: 'Servicio suspendido por impago · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nComo el recibo de {mes} ({importe}) sigue sin pagarse, desde hoy suspendemos el servicio. Mientras esté suspendido no presentaremos tus impuestos ni declaraciones ni atenderemos consultas, y lo que venza en este tiempo queda bajo tu responsabilidad.\n\nPara reactivarlo, paga {formas}. En cuanto nos llegue el pago, lo reactivamos y te avisamos.\n\nSi crees que es un error, responde a este correo.\n\n{empresa}',
  },
}
/** FP2d · El firme de serie cuando la empresa tiene suspensión: dice el día. */
export const FIRME_CON_SUSPENSION: Readonly<TextoAviso> = {
  asunto: 'Último aviso antes de suspender el servicio · {empresa}',
  cuerpo: 'Hola, {nombre}:\n\nSeguimos sin recibir el pago del recibo de {mes} ({importe}). Es el último aviso: si el día {dia_suspension} sigue pendiente, suspenderemos el servicio hasta que esté al corriente.\n\nPuedes pagarlo {formas}.\n\nSi ya lo has pagado, responde a este correo con el justificante.\n\n{empresa}',
}

/** El texto de serie de un aviso (n = número, o «suspension»). Con suspensión, el firme dice el día. */
export function textoDeSerie(n: number | typeof CLAVE_SUSPENSION, de: number, conSuspension = false): TextoAviso {
  if (n === CLAVE_SUSPENSION) return TEXTOS_DE_SERIE.suspension
  const tono = tonoDe(n, de)
  return tono === 'firme' && conSuspension ? FIRME_CON_SUSPENSION : TEXTOS_DE_SERIE[tono]
}

/** El texto de este aviso: el propio de la empresa o, si no lo hay, el de serie. */
export function textoDelAviso(textos: TextosAviso | null | undefined, n: number | typeof CLAVE_SUSPENSION, de: number, conSuspension = false): TextoAviso {
  const t = textos?.[String(n)]
  return t && t.asunto.trim() && t.cuerpo.trim() ? t : textoDeSerie(n, de, conSuspension)
}

const RE_HUECO = /\{([^{}]*)\}/g

/** Los huecos que no existen («{nombre}» sí; «{cliente}» no). */
export function huecosDesconocidos(texto: string): string[] {
  const buenos = new Set<string>(HUECOS.map((h) => h.id))
  return [...new Set([...texto.matchAll(RE_HUECO)].map((m) => m[1]).filter((id) => !buenos.has(id)))]
}

/** Si un texto no vale, la frase de por qué; si vale, null. Sin suspensión, {dia_suspension} no vale (saldría vacío). */
export function errorDeTexto(t: TextoAviso, conSuspension = true): string | null {
  if (!t.asunto.trim()) return 'Escribe el asunto.'
  if (!t.cuerpo.trim()) return 'Escribe el mensaje.'
  if (t.asunto.length > MAX_ASUNTO) return `El asunto es demasiado largo (máximo ${MAX_ASUNTO} letras).`
  if (t.cuerpo.length > MAX_CUERPO) return `El mensaje es demasiado largo (máximo ${MAX_CUERPO} letras).`
  const malos = huecosDesconocidos(`${t.asunto}\n${t.cuerpo}`)
  if (malos.length) return `No existe el hueco ${malos.map((m) => `{${m}}`).join(', ')}. Los que hay: ${HUECOS.map((h) => `{${h.id}}`).join(' ')}.`
  if (!t.cuerpo.includes('{formas}')) return 'Falta {formas}: sin él, tu cliente no sabría cómo pagar.'
  if (!conSuspension && `${t.asunto}\n${t.cuerpo}`.includes('{dia_suspension}')) return 'Usa {dia_suspension} solo si pones un día de suspensión.'
  return null
}

/** Rellena los huecos. Un hueco sin valor se queda como está (no se inventa nada). */
export function rellenar(texto: string, valores: Partial<Record<HuecoId, string>>): string {
  return texto.replace(RE_HUECO, (m, id: string) => (id in valores ? (valores as Record<string, string>)[id] ?? m : m))
}

/** Lo que ve la vista previa: el texto del aviso con los datos de ejemplo y las formas que saldrían. */
export function vistaPrevia(t: TextoAviso, empresa: string, formas: string, diaSuspension?: number | null): TextoAviso {
  const ej = Object.fromEntries(HUECOS.map((h) => [h.id, h.ejemplo])) as Record<HuecoId, string>
  const v = { ...ej, empresa: empresa || ej.empresa, formas, dia_suspension: diaSuspension ? String(diaSuspension) : ej.dia_suspension }
  return { asunto: rellenar(t.asunto, v), cuerpo: rellenar(t.cuerpo, v) }
}
