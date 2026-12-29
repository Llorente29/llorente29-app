// supabase/functions/_shared/cobros/recobro.ts
//
// R24 · paso 2 · El recobro por calendario. Puro: lo usan la lista de cada día, las pantallas y «Reclamar».
// El reloj empieza el día del devuelto o del «sin cargo» (devuelto_el del recibo, reciboControl.ts).
//
// Reglas de Julio (26/11 y 30/11):
//   · Sin reintentos de GoCardless: tienen coste. Se reclama con un enlace de pago (Redsys) cada 3 días, como
//     mucho 3 avisos: días 0, 3 y 6. El día 9 pasa a «Lo decide QBO». Los días y el número de avisos se cambian
//     en Ajustes › Cobros (éstos, de serie).
//   · El enlace lleva el recargo por devuelto: concepto 0018, 1,65 € + IVA 21 % = 2,00 €.
//   · R24r (09/12): el TPV Redsys de QBO no está configurado. Mientras no lo esté, el aviso sale SIN enlace, con el IBAN
//     de la empresa para pagar por transferencia, y queda marcado «falta el TPV». El recargo va igual (2,00 € por cuota
//     devuelta; 0 si no se llegó a cargar). No se inventa ninguna configuración de Redsys.
//   · Siempre hay una confirmación antes de lanzar: el calendario PREPARA los avisos de hoy, pero no sale ninguno sin
//     que una persona de QBO lo confirme («Enviar los N avisos», o «Reclamar» a mano para uno).
//   · Con «Reclamar solo» apagado (de serie; solo lo enciende Julio) no sale nada, ni con confirmación.
//   · Un aviso que no se confirma hoy sigue tocando mañana: no se pierde, y nunca salen dos el mismo día.
// El calendario se para cuando entra el pago, cuando el cliente dice que ha pagado (se espera a ver el dinero) o
// cuando QBO lo pausa.

export interface AjustesRecobro {
  /** Días entre un aviso y el siguiente. */
  cadaDias: number
  /** Cuántos avisos, como mucho. */
  avisos: number
  /**
   * FP2d (Julio, 14/12) · El día del mes (1–28) en que se prepara la suspensión del servicio por impago, una vez salidos
   * todos los avisos y pasados cadaDias desde el último. null o sin poner: no hay suspensión y, tras los avisos, «lo decide».
   * La prepara el calendario y sale cuando una persona la confirma (como los avisos) o, si la empresa lo enciende, sola (SUS5).
   */
  suspensionDia?: number | null
  /**
   * SUS5 (Julio, 29/12: «divide los plazos de los comunicados entre los días que queden desde la devolución hasta la suspensión
   * día 19») · Con día de suspensión, los avisos no van cada cadaDias: se reparten por igual entre el primero y ese día.
   */
  repartir?: boolean
  /** SUS5 · Lo que sale solo cada mañana (Ajustes › Pagos y TPV › «Recobro automático»): solo cambia cómo se cuenta en pantalla. */
  solos?: { avisos: boolean; suspension: boolean }
  /**
   * REC1 (Julio, 16/12) · El recargo por devuelto de la empresa, en céntimos con el IVA incluido (de serie 200 = 2,00 €).
   * Cada empresa pone el suyo en Ajustes › Pagos y TPV; 0 = sin recargo. Obligatorio al devolverse, pero configurable.
   */
  recargoCent?: number
}
export const AJUSTES_DE_SERIE: Readonly<AjustesRecobro> = { cadaDias: 3, avisos: 3 }

/** El recargo por devuelto, dentro del enlace de pago: concepto 0018, 1,65 € + IVA 21 % = 2,00 €. */
export const RECARGO_DEVUELTO = { concepto: '0018', baseCent: 165, ivaPct: 21, ivaCent: 35, totalCent: 200 } as const

/** REC1 · El recargo de serie, en céntimos con IVA (2,00 €). Una empresa puede tener otro (conta_recobro_ajuste.recargo_cent). */
export const RECARGO_SERIE_CENT = RECARGO_DEVUELTO.totalCent
/** REC1 · El máximo que se deja poner: 20,00 €. */
export const RECARGO_MAX_CENT = 2000

/** REC1 · El recargo de una empresa desglosado (concepto 0018, IVA 21 % incluido en el total). Sin valor: el de serie. */
export function recargoDevuelto(totalCent: number | null | undefined = RECARGO_SERIE_CENT): { concepto: string; baseCent: number; ivaPct: number; ivaCent: number; totalCent: number } {
  const t = totalCent == null || !Number.isInteger(totalCent) || totalCent < 0 ? RECARGO_SERIE_CENT : totalCent
  const baseCent = Math.round(t / (1 + RECARGO_DEVUELTO.ivaPct / 100))
  return { concepto: RECARGO_DEVUELTO.concepto, baseCent, ivaPct: RECARGO_DEVUELTO.ivaPct, ivaCent: t - baseCent, totalCent: t }
}
/** REC1 · El recargo configurado de unos ajustes (el de serie si no lo traen). */
export const recargoDe = (a?: Pick<AjustesRecobro, 'recargoCent'> | null): number => recargoDevuelto(a?.recargoCent).totalCent

/** REC1 · Un recargo vale si son céntimos enteros de 0 a 20,00 €. Si no, la frase de por qué. */
export function recargoValido(c: number): string | null {
  if (!Number.isInteger(c) || c < 0 || c > RECARGO_MAX_CENT) return 'El recargo, de 0 a 20,00 €.'
  return null
}

/** Lo que paga el cliente con el enlace: lo devuelto más el recargo (el de serie, o el de la empresa). */
export const importeEnlaceCent = (devueltoCent: number, recargoCent: number = RECARGO_SERIE_CENT) => devueltoCent + recargoCent

/** Unos ajustes valen si el intervalo va de 1 a 15 días y los avisos de 1 a 5. Si no, la frase de por qué. */
export function ajustesValidos(a: AjustesRecobro): string | null {
  if (!Number.isInteger(a.cadaDias) || a.cadaDias < 1 || a.cadaDias > 15) return 'Entre aviso y aviso, de 1 a 15 días.'
  if (!Number.isInteger(a.avisos) || a.avisos < 1 || a.avisos > 5) return 'De 1 a 5 avisos.'
  const d = a.suspensionDia
  if (d != null && a.avisos < 2) return 'Con día de suspensión hacen falta al menos 2 avisos (el último es la suspensión).'
  if (d != null && (!Number.isInteger(d) || d < 1 || d > 28)) return 'La suspensión, un día del mes del 1 al 28.'
  return null
}

/**
 * CAL3 · Cuántos de los `avisos` son avisos de verdad: con día de suspensión, el último ES la suspensión (sale el día de
 * suspensión), así que los avisos normales son uno menos. Sin día de suspensión, todos.
 */
export const avisosNormales = (a: AjustesRecobro) => Math.max(a.avisos - (a.suspensionDia ? 1 : 0), 0)
/** Los días de cada aviso desde el devuelto (de serie: 0, 3 y 6). */
export const diasDeLosAvisos = (a: AjustesRecobro) => Array.from({ length: avisosNormales(a) }, (_, i) => i * a.cadaDias)
/** El día que pasa a «Lo decide QBO» (de serie: el 9). */
export const diaDecideQbo = (a: AjustesRecobro) => avisosNormales(a) * a.cadaDias

/** SUS5 · ¿Se reparten los avisos hasta la suspensión? Solo tiene sentido con un día de suspensión. */
export const seReparten = (a: Pick<AjustesRecobro, 'repartir' | 'suspensionDia'>) => !!a.repartir && !!a.suspensionDia

/** SUS5 · El número del último aviso enviado (0: ninguno). No es cuántos hay: repartidos se puede saltar uno. */
export const ultimoAviso = (xs: readonly { n: number }[]) => xs.reduce((m, a) => Math.max(m, a.n), 0)

/** SUS5 · El día de suspensión que viene después de un día (nunca el mismo): devuelto el 19, el 19 del mes siguiente. */
export const suspensionTras = (el: string, dia: number) => proximoDiaDelMes(sumar(el, 1), dia)

/**
 * SUS5 · Qué aviso toca si sale el día `el`, con el `hechos` ya salido de `normales`: el siguiente o, si ya no caben más antes de la
 * suspensión (dos días entre uno y otro), el último, que es el que avisa de ella. Como _conta_recobro_aviso_que_toca en la base.
 */
export function avisoQueToca(el: string, hechos: number, normales: number, dia: number): number {
  const caben = Math.max(1, Math.floor(diasEntre(el, suspensionTras(el, dia)) / 2))
  return Math.min(normales - hechos, caben) <= 1 ? normales : hechos + 1
}

/**
 * SUS5 · Salido el aviso `hecho` el día `ultimo`, cuándo va lo siguiente (otro aviso o la suspensión), a partes iguales hasta el día de
 * suspensión de ese mes. La misma cuenta que _conta_recobro_reparto en la base (devuelto el 7: 7, 11, 15 y suspensión el 19).
 */
export function repartoDe(ultimo: string, hecho: number, normales: number, dia: number): string {
  const suspension = suspensionTras(ultimo, dia)
  if (hecho >= normales) return suspension
  const d = diasEntre(ultimo, suspension)
  const faltan = Math.max(1, Math.min(normales - hecho, Math.floor(d / 2) - 1))
  return sumar(ultimo, Math.max(1, Math.floor(d / (faltan + 1))))
}

/** Los ajustes en palabras, para Ajustes › Cobros: «3 avisos: los días 0, 3 y 6. El día 9, lo decide QBO.» */
export function textoAjustes(a: AjustesRecobro): string {
  if (seReparten(a)) {
    const n = avisosNormales(a)
    return `${n === 1 ? '1 aviso, el día de la devolución' : `${n} avisos repartidos por igual entre la devolución y la suspensión; si no caben, salen menos`}. Si sigue sin pagar, la suspensión del servicio sale el día ${a.suspensionDia} del mes.`
  }
  const ds = diasDeLosAvisos(a)
  const lista = ds.length === 1 ? `${ds[0]}` : `${ds.slice(0, -1).join(', ')} y ${ds[ds.length - 1]}`
  const fin = a.suspensionDia
    ? `El último aviso es la suspensión del servicio: si sigue sin pagar, sale el día ${a.suspensionDia} del mes.`
    : `El día ${diaDecideQbo(a)}, lo decide QBO.`
  if (ds.length === 0) return `Sin avisos antes: ${fin}`
  return `${ds.length === 1 ? '1 aviso: el día' : `${ds.length} avisos: los días`} ${lista}. ${fin}`
}

/** FP2d · El primer día `dia` del mes que cae en `desde` o después (AAAA-MM-DD). Con dia de 1 a 28, existe en todos los meses. */
export function proximoDiaDelMes(desde: string, dia: number): string {
  const [a, m, d] = desde.split('-').map(Number)
  const mes = d <= dia ? m : m + 1
  const f = new Date(Date.UTC(a, mes - 1, dia))
  return f.toISOString().slice(0, 10)
}

/** Por qué está parado el calendario de un recibo (null: no está parado). */
export type Parada = 'pagado' | 'dice_que_ha_pagado' | 'pausado' | null

export type Paso = { tipo: 'aviso'; n: number } | { tipo: 'decide_qbo' } | { tipo: 'suspension' }

export interface EntradaCalendario {
  /** El día del devuelto o del «sin cargo» (AAAA-MM-DD). */
  devueltoEl: string
  hoy: string
  ajustes: AjustesRecobro
  parada: Parada
  /** Los días (AAAA-MM-DD) en que salió cada aviso ya enviado, en orden. */
  avisosEnviados: readonly string[]
  /** SUS5 · El número del último aviso enviado: repartidos se puede saltar uno (1 y 3). Sin él, tantos como días. */
  hechos?: number
}

export interface EstadoCalendario {
  /** Días desde el devuelto. */
  dia: number
  /** Lo que toca hoy y aún no se ha hecho (como mucho, un aviso), o null. */
  tocaHoy: Paso | null
  /** Lo siguiente y su fecha, o null si está parado. */
  siguiente: { paso: Paso; el: string } | null
  /** En palabras: en qué va y qué pasa después y cuándo. */
  frase: string
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const sumar = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const cuandoEs = (hoy: string, el: string) => {
  const n = diasEntre(hoy, el)
  if (n <= 0) return 'Hoy'
  if (n === 1) return 'Mañana'
  return `El ${ddmm(el)}`
}
const nombrePaso = (p: Paso, total: number) => (p.tipo === 'decide_qbo' ? 'lo decide QBO' : p.tipo === 'suspension' ? 'la suspensión del servicio' : `el aviso ${p.n} de ${total}`)

/**
 * En qué va el recobro de un recibo devuelto, qué toca hoy y qué viene después.
 * El aviso n toca su día ((n−1) × cadaDias) y nunca antes de cadaDias después del anterior: si uno se confirmó tarde,
 * el siguiente se corre. «Lo decide QBO» llega cadaDias después del último aviso (de serie, el día 9).
 * FP2d · Con día de suspensión, en vez de «lo decide» toca la suspensión: el primer día de suspensión del mes que cae
 * cadaDias después del último aviso o más tarde (devuelto el 04/12, avisos 04, 07 y 10: suspensión el 18/12).
 * SUS5 · Con `repartir`, del último aviso enviado a la suspensión, a partes iguales (repartoDe) y con los que quepan (avisoQueToca).
 */
export function calendario(e: EntradaCalendario): EstadoCalendario {
  const dia = Math.max(0, diasEntre(e.devueltoEl, e.hoy))
  const total = e.ajustes.avisos
  // CAL3 · Con día de suspensión, el último de los avisos es la suspensión: avisos normales = total − 1.
  const normales = avisosNormales(e.ajustes)
  const hechos = Math.min(e.hechos ?? e.avisosEnviados.length, total)
  const ultimo = hechos ? e.avisosEnviados[Math.min(hechos, e.avisosEnviados.length) - 1] ?? null : null
  if (e.parada) {
    const por = e.parada === 'pagado' ? 'ha entrado el pago' : e.parada === 'dice_que_ha_pagado' ? 'el cliente dice que ha pagado: se espera a ver el dinero' : 'QBO lo ha pausado'
    return { dia, tocaHoy: null, siguiente: null, frase: `Parado: ${por}.` }
  }
  const suspende = hechos >= normales && !!e.ajustes.suspensionDia
  const reparte = seReparten(e.ajustes)
  const diaSusp = e.ajustes.suspensionDia as number
  const previsto = sumar(e.devueltoEl, hechos < normales ? hechos * e.ajustes.cadaDias : diaDecideQbo(e.ajustes))
  const tras = ultimo ? sumar(ultimo, e.ajustes.cadaDias) : previsto
  const antes = previsto > tras ? previsto : tras
  // SUS5 · Repartidos: del último comunicado a la suspensión, a partes iguales.
  const el = reparte && ultimo ? repartoDe(ultimo, hechos, normales, diaSusp) : suspende ? proximoDiaDelMes(antes, diaSusp) : antes
  const paso: Paso = hechos < normales
    ? { tipo: 'aviso', n: reparte ? avisoQueToca(el > e.hoy ? el : e.hoy, hechos, normales, diaSusp) : hechos + 1 }
    : suspende ? { tipo: 'suspension' } : { tipo: 'decide_qbo' }
  const va = ultimo && e.avisosEnviados.length < hechos ? `Enviado el aviso ${hechos} de ${total}, el ${ddmm(ultimo)}.` : ultimo ? `Enviados ${hechos} de ${total} avisos (el último, el ${ddmm(ultimo)}).` : `Devuelto hace ${dia} ${dia === 1 ? 'día' : 'días'}. Sin avisos todavía.`
  const toca = el <= e.hoy
  const luego = paso.tipo === 'decide_qbo'
    ? (toca ? ' Ya no hay más avisos: lo decide QBO.' : ` ${cuandoEs(e.hoy, el)} pasa a «Lo decide QBO».`)
    : paso.tipo === 'suspension'
    ? (toca ? ` Hoy toca la suspensión del servicio: ${e.ajustes.solos?.suspension ? 'sale sola a las 9:00' : 'sale cuando la confirméis'}.` : ` ${cuandoEs(e.hoy, el)} toca la suspensión del servicio.`)
    : (toca ? ` Hoy toca ${nombrePaso(paso, total)}: ${e.ajustes.solos?.avisos ? 'sale solo a las 9:00' : 'sale cuando lo confirméis'}.` : ` ${cuandoEs(e.hoy, el)} toca ${nombrePaso(paso, total)}.`)
  return { dia, tocaHoy: toca ? paso : null, siguiente: { paso, el }, frase: `${va}${luego}` }
}

/** Un recibo devuelto, con lo que necesita la lista de hoy. */
export interface ReciboEnRecobro {
  reciboId: string
  cliente: string
  /** El emisor (el nombre que firma el aviso). */
  emisor: string
  /** El mes del recibo (AAAA-MM). */
  mes: string
  devueltoCent: number
  /** R24r · El recargo de este recibo: el de la empresa por cuota devuelta (0 si no se llegó a cargar). Sin él, el de la empresa (de serie 2,00 €). */
  recargoCent?: number
  devueltoEl: string
  /** FP2b · La referencia con la que se reconoce el pago por transferencia (p. ej. «REC 2026-12/0003»). */
  referencia?: string
  parada: Parada
  avisosEnviados: readonly string[]
}

/** R24r · Cómo paga el cliente: con el enlace (hace falta el TPV) o por transferencia al IBAN de la empresa. */
export type FormaDePago =
  | { tipo: 'enlace' }
  | { tipo: 'transferencia'; iban: string }
  /** FP2b · Las formas que la empresa tiene encendidas «en el aviso» (Ajustes › Pagos y TPV): el enlace (tarjeta y/o Bizum) y la transferencia con su referencia. */
  | { tipo: 'formas'; tarjeta: boolean; bizum: boolean; iban: string | null }

export interface AvisoPreparado {
  reciboId: string
  cliente: string
  /** Qué aviso es (1, 2 o 3 de serie) y de cuántos. */
  n: number
  de: number
  devueltoCent: number
  /** Lo que paga: lo devuelto más el recargo (2,00 € por cuota devuelta). */
  enlaceCent: number
  /** R24r · Sin TPV, el aviso va con el IBAN y sin enlace: «falta el TPV». */
  faltaTpv: boolean
  /** Así le llega (borrador: el texto lo aprueban Julio y QBO antes de encender). */
  vistaPrevia: string
}

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const euros = (cent: number) => {
  const [e, c] = (cent / 100).toFixed(2).split('.')
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}

/** El texto del aviso, para la vista previa. Borrador: no sale a nadie hasta que Julio y QBO lo aprueben. */
export function textoAviso(r: Pick<ReciboEnRecobro, 'emisor' | 'mes' | 'devueltoCent' | 'recargoCent' | 'referencia'>, n: number, de: number, pago: FormaDePago = { tipo: 'enlace' }, ajustes?: Pick<AjustesRecobro, 'recargoCent'>): string {
  const mes = MES[Number(r.mes.slice(5, 7)) - 1] ?? r.mes
  const cual = n === 1 ? '' : n === de ? ' Es el último aviso.' : ` Es el aviso ${n} de ${de}.`
  const recargo = r.recargoCent ?? recargoDe(ajustes)
  const total = `El total es ${euros(r.devueltoCent + recargo)}${recargo > 0 ? `: incluye ${euros(recargo)} de gastos de devolución` : ''}.`
  if (pago.tipo === 'formas') {
    const vias: string[] = []
    const medio = pago.tarjeta && pago.bizum ? 'con tarjeta o Bizum' : pago.bizum ? 'con Bizum' : 'con tarjeta'
    if (pago.tarjeta || pago.bizum) vias.push(`${medio}, aquí: [enlace]`)
    if (pago.iban) vias.push(`por transferencia a la cuenta ${pago.iban}, indicando la referencia «${r.referencia ?? `recibo de ${mes}`}»`)
    const como = vias.length === 0 ? 'respondiendo a este correo' : vias.length === 1 ? vias[0] : `${vias[0]}, o ${vias[1]}`
    return `Hola. El recibo de ${mes} (${euros(r.devueltoCent)}) nos ha llegado devuelto. Puedes pagarlo ${como}. ` +
      `${total}${cual} Si ya lo has pagado, responde a este correo y lo miramos. Gracias, ${r.emisor}.`
  }
  if (pago.tipo === 'transferencia') {
    return `Hola. El recibo de ${mes} (${euros(r.devueltoCent)}) nos ha llegado devuelto. Puedes pagarlo por transferencia a la cuenta ${pago.iban}, ` +
      `indicando tu nombre y «recibo de ${mes}». ${total}${cual} Si ya lo has pagado, responde a este correo y lo miramos. Gracias, ${r.emisor}.`
  }
  return `Hola. El recibo de ${mes} (${euros(r.devueltoCent)}) nos ha llegado devuelto. Puedes pagarlo aquí, con tarjeta, en un minuto: [enlace]. ` +
    `${total}${cual} Gracias, ${r.emisor}.`
}

/** La lista de cada día: los avisos que tocan hoy, preparados y SIN mandar. Salen solo con la confirmación. */
export function avisosDeHoy(recibos: readonly ReciboEnRecobro[], hoy: string, ajustes: AjustesRecobro, pago: FormaDePago = { tipo: 'enlace' }): { avisos: AvisoPreparado[]; decideQbo: string[]; suspender: string[]; frase: string } {
  const avisos: AvisoPreparado[] = []
  const decideQbo: string[] = []
  /** FP2d · Los recibos a los que hoy toca preparar la suspensión del servicio (sale solo con la confirmación). */
  const suspender: string[] = []
  for (const r of recibos) {
    if (r.devueltoCent <= 0) continue
    const c = calendario({ devueltoEl: r.devueltoEl, hoy, ajustes, parada: r.parada, avisosEnviados: r.avisosEnviados })
    if (c.tocaHoy?.tipo === 'aviso') {
      avisos.push({
        reciboId: r.reciboId, cliente: r.cliente, n: c.tocaHoy.n, de: ajustes.avisos, devueltoCent: r.devueltoCent,
        enlaceCent: r.devueltoCent + (r.recargoCent ?? recargoDe(ajustes)), faltaTpv: pago.tipo === 'formas' ? !(pago.tarjeta || pago.bizum) : pago.tipo !== 'enlace',
        vistaPrevia: textoAviso(r, c.tocaHoy.n, ajustes.avisos, pago, ajustes),
      })
    } else if (c.tocaHoy?.tipo === 'decide_qbo') decideQbo.push(r.reciboId)
    else if (c.tocaHoy?.tipo === 'suspension') suspender.push(r.reciboId)
  }
  avisos.sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
  const n = avisos.length
  const frase = n === 0 ? 'Hoy no toca ningún aviso.' : `Hoy ${n === 1 ? 'toca 1 aviso' : `tocan ${n} avisos`}. No sale ninguno hasta que lo confirméis.`
  return { avisos, decideQbo, suspender, frase }
}

/** La pregunta antes de lanzar, con su contenido: cuántos, a cuántos clientes y cuánto. */
export function textoConfirmar(avisos: readonly AvisoPreparado[]): string {
  const total = avisos.reduce((s, a) => s + a.enlaceCent, 0)
  const clientes = new Set(avisos.map((a) => a.cliente)).size
  const sinTpv = avisos.length > 0 && avisos.every((a) => a.faltaTpv)
  if (sinTpv) {
    return avisos.length === 1
      ? `¿Enviar el aviso a ${avisos[0].cliente}? Se le pide pagar ${euros(avisos[0].enlaceCent)} por transferencia (falta el TPV: va sin enlace).`
      : `¿Enviar ${avisos.length} avisos a ${clientes} clientes? Se les pide pagar ${euros(total)} en total por transferencia (falta el TPV: van sin enlace).`
  }
  return avisos.length === 1
    ? `¿Enviar el aviso a ${avisos[0].cliente}? Le llega un enlace de pago de ${euros(avisos[0].enlaceCent)}.`
    : `¿Enviar ${avisos.length} avisos a ${clientes} clientes? Les llegan enlaces de pago por ${euros(total)} en total.`
}

/**
 * ¿Puede salir un aviso a un cliente? Hacen falta las dos cosas: «Reclamar solo» encendido (lo enciende Julio) y la
 * confirmación de una persona de QBO, sea la lista del día o «Reclamar» a mano para uno.
 */
export function puedeSalir(e: { reclamarSolo: boolean; confirmadoPor: string | null }): { si: boolean; porque: string } {
  if (!e.reclamarSolo) return { si: false, porque: '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende Julio en Ajustes › Cobros.' }
  const quien = e.confirmadoPor?.trim()
  if (!quien) return { si: false, porque: 'Falta la confirmación: ningún aviso sale sin que una persona lo confirme.' }
  return { si: true, porque: `Confirmado por ${quien}.` }
}
