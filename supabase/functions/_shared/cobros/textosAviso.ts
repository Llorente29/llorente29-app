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
// FP2g (Julio, 14/12: «este correo no se parece en nada al previsto en los pdf») · Los textos de serie pasan a ser los de
//   los modelos que Julio aprobó (aviso amable, recordatorio, urgente y suspensión), con tres huecos nuevos: {saldo_total}
//   (lo que se debe en total, también lo arrastrado de otros meses: nunca «el recibo de noviembre» por tres meses),
//   {fecha_limite} (hoy más los días de la plantilla de la empresa) y {firma} (la de la plantilla). Y negritas: **así**.
//   Un párrafo que es solo {formas} sale como bloque («Transferencia a:», el IBAN, la referencia); dentro de una frase,
//   como antes.

export interface TextoAviso { asunto: string; cuerpo: string }
/** Los textos propios de la empresa, por número de aviso («1», «2»…). Lo que falta, va de serie. */
export type TextosAviso = Record<string, TextoAviso>

export const HUECOS = [
  { id: 'nombre', etiqueta: 'Nombre', ejemplo: 'Cliente de ejemplo' },
  { id: 'empresa', etiqueta: 'Empresa', ejemplo: 'Tu empresa' },
  { id: 'mes', etiqueta: 'Mes', ejemplo: 'noviembre' },
  { id: 'saldo_total', etiqueta: 'Saldo pendiente', ejemplo: '246,00 €' },
  { id: 'fecha_limite', etiqueta: 'Fecha límite', ejemplo: '17/12/2026' },
  { id: 'importe', etiqueta: 'Importe', ejemplo: '246,00 €' },
  { id: 'referencia', etiqueta: 'Referencia', ejemplo: 'REC 2026-11/0001' },
  { id: 'formas', etiqueta: 'Formas de pago', ejemplo: '' },
  { id: 'dia_suspension', etiqueta: 'Día de suspensión', ejemplo: '18' },
  { id: 'firma', etiqueta: 'Firma', ejemplo: '' },
  // CS1 (16/12) · La situación de la cuenta, recibo a recibo (tabla). En su propio párrafo; si no está, va tras el saldo.
  { id: 'desglose', etiqueta: 'Situación de la cuenta', ejemplo: '' },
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

/** FP2g · Los textos de serie: los de los modelos que Julio aprobó (14/12). El urgente tiene dos: sin suspensión y con
 *  ella (avisa de que se suspenderá el servicio). {formas} en su propio párrafo sale como bloque. */
export const TEXTOS_DE_SERIE: Readonly<Record<Tono, TextoAviso>> = {
  amable: {
    asunto: 'Recibo pendiente de pago · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nTe escribimos porque el banco nos ha devuelto el recibo de **{mes}**. Según nuestros registros, mantienes un **saldo pendiente** con {empresa} de **{saldo_total}**.\n\nPuedes regularizarlo **antes del {fecha_limite}**.\n\n{formas}\n\nSi ya lo has pagado o prefieres acordar una forma de pago, llámanos o escríbenos.\n\n{firma}',
  },
  recordando: {
    asunto: 'Recordatorio: saldo pendiente con {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nHace unos días te avisamos y **aún no nos consta el pago** del recibo de **{mes}**. Tu **saldo pendiente** con {empresa} es de **{saldo_total}**.\n\nTe pedimos que lo **regularices antes del {fecha_limite}**.\n\n{formas}\n\nSi tienes algún problema para pagarlo, llámanos o escríbenos y buscamos una solución.\n\n{firma}',
  },
  firme: {
    asunto: 'URGENTE · Aviso de cobro · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nNos dirigimos a ti con carácter **URGENTE**. Según nuestros registros, mantienes un **saldo pendiente** con {empresa} de **{saldo_total}**, y es el último aviso.\n\nTe pedimos que **regularices el importe antes del {fecha_limite}**.\n\n{formas}\n\nSi ya lo has pagado o prefieres acordar una forma de pago, llámanos o escríbenos cuanto antes.\n\n{firma}',
  },
  suspension: {
    asunto: 'Servicio suspendido por impago · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nComo no hemos recibido el pago de tu **saldo pendiente** de **{saldo_total}**, desde hoy **suspendemos temporalmente la prestación de nuestros servicios**. Mientras dure, **no presentaremos tus impuestos ni declaraciones** ni atenderemos consultas, y lo que venza en este tiempo queda bajo tu responsabilidad.\n\nPara reactivarlo, regulariza el importe:\n\n{formas}\n\nEn cuanto nos llegue el pago, reactivamos el servicio y te avisamos. Si crees que es un error, llámanos o escríbenos.\n\n{firma}',
  },
}
/** FP2g · El urgente de serie cuando la empresa tiene suspensión (el aviso 3 de los modelos). */
export const FIRME_CON_SUSPENSION: Readonly<TextoAviso> = {
  asunto: 'URGENTE · Aviso de cobro y posible suspensión del servicio',
  cuerpo: 'Hola, {nombre}:\n\nNos dirigimos a ti con carácter **URGENTE**. Según nuestros registros, mantienes un **saldo pendiente** con {empresa} de **{saldo_total}**, correspondiente a honorarios y servicios con una antigüedad superior a un mes.\n\nTe pedimos que **regularices el importe antes del {fecha_limite}**. De no recibir el pago en esa fecha, nos veremos obligados a **suspender temporalmente la prestación de nuestros servicios** hasta la regularización de la deuda.\n\n{formas}\n\nSi ya lo has pagado o prefieres acordar una forma de pago, llámanos o escríbenos cuanto antes.\n\n{firma}',
}

/** El texto de serie de un aviso (n = número, o «suspension»). Con suspensión, el firme dice el día. */
export function textoDeSerie(n: number | typeof CLAVE_SUSPENSION, de: number, conSuspension = false): TextoAviso {
  if (n === CLAVE_SUSPENSION) return TEXTOS_DE_SERIE.suspension
  // CAL3 · Con suspensión, el último aviso normal (el anterior al de suspensión) es el firme y avisa de ella.
  const tono = tonoDe(n, conSuspension ? Math.max(de - 1, 1) : de)
  return tono === 'firme' && conSuspension ? FIRME_CON_SUSPENSION : TEXTOS_DE_SERIE[tono]
}

/** RS1 · El aviso 1 de serie según el camino del motivo (solo despiste y cuenta; el reclamado lo llama una persona y, si manda
 *  aviso, es el de siempre). Un texto propio de la empresa para el aviso 1 manda sobre estos. */
export const TEXTOS_POR_CAMINO: Readonly<Record<'despiste' | 'cuenta', TextoAviso>> = {
  despiste: {
    asunto: 'Recibo pendiente de pago · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nEl banco nos ha devuelto el recibo de **{mes}**. Es algo que pasa a menudo y casi siempre es un despiste. Según nuestros registros, mantienes un **saldo pendiente** con {empresa} de **{saldo_total}**.\n\nPuedes regularizarlo **antes del {fecha_limite}**.\n\n{formas}\n\nSi te viene mejor pagarlo otro día o de otra forma, llámanos o escríbenos y lo vemos.\n\n{firma}',
  },
  cuenta: {
    asunto: 'Necesitamos tu cuenta nueva · {empresa}',
    cuerpo: 'Hola, {nombre}:\n\nEl banco nos ha devuelto el recibo de **{mes}** y, por lo que nos indica, **la cuenta que tenemos de ti ya no admite el cargo**. Tu **saldo pendiente** con {empresa} es de **{saldo_total}**.\n\nPara que no vuelva a pasar, **responde a este correo con tu cuenta nueva** (o llámanos) y te mandamos el enlace para firmar la domiciliación. Mientras tanto, puedes regularizar lo pendiente **antes del {fecha_limite}**:\n\n{formas}\n\n{firma}',
  },
}

/** El texto de este aviso: el propio de la empresa o, si no lo hay, el de serie (RS1: el del camino, en el aviso 1). */
export function textoDelAviso(textos: TextosAviso | null | undefined, n: number | typeof CLAVE_SUSPENSION, de: number, conSuspension = false, camino: string | null = null): TextoAviso {
  const t = textos?.[String(n)]
  if (t && t.asunto.trim() && t.cuerpo.trim()) return t
  if (n === 1 && (camino === 'despiste' || camino === 'cuenta')) return TEXTOS_POR_CAMINO[camino]
  return textoDeSerie(n, de, conSuspension)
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
