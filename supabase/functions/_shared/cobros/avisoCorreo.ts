// supabase/functions/_shared/cobros/avisoCorreo.ts
//
// FP2e (14/12) · EL ENVÍO DE VERDAD DEL AVISO DE IMPAGADO, por el Gmail conectado de cada empresa. Sin Deno ni red propia:
// lo que toca fuera llega en `Piezas`, para que las unitarias lo prueben con un Gmail simulado
// (tests/unit/modules/conta/fp2e/avisoCorreo.test.ts). Lo usan conta-recobro-enviar y la vista previa de «Reclamar ahora».
//
// Reglas de Julio que guarda (14/12):
//   · NADA llega a ningún cliente sin su OK expreso. Para que un aviso salga a un cliente hacen falta TRES cosas, y las
//     tres las pone Julio o una persona: «Reclamar solo» encendido en la empresa (la base, solo un administrador), la
//     empresa en el secreto RECOBRO_ENVIO_REAL (solo Julio toca los secretos) y la confirmación de quien pulsa.
//   · Las pruebas van SOLO al correo de quien pulsa (lo pone la base, no la pantalla), nunca al cliente, y no cuentan en
//     el calendario. Sirven con todo cerrado: así Julio ve el correo exacto antes de abrir nada.
//   · La suspensión del servicio sale cuando una persona la confirma o, si un administrador lo ha encendido, sola el día que
//     toca (SUS5, Julio 29/12); solo si el correo sale, el recibo queda «Servicio suspendido».
//   · Cada envío queda registrado (a quién, desde dónde, qué asunto y qué texto, quién lo confirmó y el resultado). Si
//     algo falla, se dice en palabras y queda en fallo (regla 8): nunca un «enviado» que no ha pasado.
//   · Sale desde la dirección comprobada del Gmail de la empresa, con su nombre visible (Anny: contacto@asesoriaqbo.es,
//     «QBO INTEGRITY»). El texto es el de la empresa (Ajustes › Pagos y TPV) o el de serie.

import { cuotaPorServicios } from '../cobro/periodoServicios.ts'
import { rellenar, textoDelAviso, CLAVE_SUSPENSION, type TextosAviso } from './textosAviso.ts'
import { colorDe, fechaLimite, hoyEnMadrid, PLANTILLA_VACIA, type Plantilla } from './plantillaAviso.ts'
import { repartoDe } from './recobro.ts'
import { desgloseEnHtml, desgloseEnTexto, referenciaDeNotas, type Desglose } from './desgloseCarta.ts'
/** Qué ha pasado con Gmail (el mismo que gmail.ts; aquí sin importarlo, para que la pantalla pueda usar este fichero). */
export type TipoFallo = 'permiso' | 'limite' | 'otro'

export type TipoEnvio = 'aviso' | 'suspension'

/** Lo que dice la base al empezar (conta_recobro_envio_empezar). */
export interface EmpezadoRecobro {
  envio: string
  /** Dónde quedó apuntado: el aviso de verdad, la suspensión o la prueba. */
  tabla: 'aviso' | 'suspension' | 'prueba'
  tipo: TipoEnvio
  prueba: boolean
  /** A quién va: el correo de la ficha o, en una prueba, el de quien pulsa. */
  para: string
  /** En una prueba, a quién iría de verdad (para decirlo); si no, el mismo. */
  para_cliente: string | null
  recibo: string
  n: number
  de: number
  cliente: string
  empresa: string
  mes: string
  importe_cent: number
  referencia: string | null
  iban: string | null
  suspension_dia: number | null
  textos: TextosAviso | null
  gmail_desde: string | null
  gmail_nombre: string | null
  account_id: string
  company_id: string
}

/** Las vías que la empresa tiene «En el aviso» y listas (de conta_formas_pago). */
export interface Vias { tarjeta: boolean; bizum: boolean; transferencia: boolean; domiciliacion: boolean }

/** Las vías del catálogo de conta_formas_pago: encendida, en el aviso y lista. Lo que no se entiende, no sale. */
export function viasDeCatalogo(bruto: unknown): Vias {
  const formas = (bruto as { formas?: unknown } | null)?.formas
  const si = (id: string) => Array.isArray(formas) && formas.some((f: Record<string, unknown>) => f?.forma === id && f?.encendida === true && f?.en_aviso === true && f?.estado === 'lista')
  return { tarjeta: si('tarjeta'), bizum: si('bizum'), transferencia: si('transferencia'), domiciliacion: si('domiciliacion') }
}

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const nombreMes = (mes: string) => MES[Number(mes.slice(5, 7)) - 1] ?? mes
export function euros(cent: number): string {
  // eslint-disable-next-line no-restricted-syntax -- cálculo local: cent es un número que pone la base (nunca null)
  const [e, c] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${cent < 0 ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}
/** El IBAN en grupos de 4: «ES12 3456 …». */
export const ibanEnGrupos = (iban: string) => iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ')

/** El hueco del enlace en una prueba: el enlace de verdad solo se crea al enviar de verdad. */
export const ENLACE_EN_PRUEBA = '[aquí irá el enlace de pago de este recibo]'

/** {formas}: cómo puede pagar, con las vías de la empresa. Sin ninguna, que responda al correo (nunca un hueco vacío). */
export function formasEnTexto(v: Vias, d: { enlace: string | null; iban: string | null; referencia: string | null; mes: string }): string {
  const vias: string[] = []
  if ((v.tarjeta || v.bizum) && d.enlace) vias.push(`${v.tarjeta && v.bizum ? 'con tarjeta o Bizum' : v.bizum ? 'con Bizum' : 'con tarjeta'}, aquí: ${d.enlace}`)
  if (v.transferencia && d.iban) vias.push(`por transferencia a la cuenta ${ibanEnGrupos(d.iban)}, indicando la referencia «${d.referencia ?? `recibo de ${nombreMes(d.mes)}`}»`)
  if (v.domiciliacion) vias.push('esperando al próximo cobro de tu banco')
  if (vias.length === 0) return 'respondiendo a este correo y te decimos cómo'
  return vias.length === 1 ? vias[0] : `${vias.slice(0, -1).join(', ')} o ${vias[vias.length - 1]}`
}

export interface CorreoAviso { asunto: string; texto: string; html: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** FP2g · Lo destacado en el color de la empresa (el IBAN y quien firma) va entre estas dos marcas; solo lo pone el código. */
const DE = '\uE000'
const A = '\uE001'
const destacado = (s: string) => `${DE}${s}${A}`
const sinMarcas = (s: string) => s.replace(/[\uE000-\uE002]/g, '')

/** FP2g · {formas} cuando ocupa su propio párrafo: un bloque por vía, como en los modelos («Transferencia a:», el IBAN…). */
export function formasEnBloque(v: Vias, d: { enlace: string | null; iban: string | null; referencia: string | null; mes: string; titular: string }): string {
  const bloques: string[] = []
  if ((v.tarjeta || v.bizum) && d.enlace) bloques.push(`${v.tarjeta && v.bizum ? 'Con tarjeta o Bizum' : v.bizum ? 'Con Bizum' : 'Con tarjeta'}, aquí:\n${d.enlace}`)
  if (v.transferencia && d.iban) {
    bloques.push(`Transferencia a:\n${destacado(ibanEnGrupos(d.iban))} — Titular: ${d.titular}\nIndica en el concepto la referencia **${d.referencia ?? `recibo de ${nombreMes(d.mes)}`}** y envíanos el justificante.`)
  }
  if (v.domiciliacion) bloques.push('O espera al próximo cobro de tu banco.')
  if (bloques.length === 0) return 'Responde a este correo y te decimos cómo pagarlo.'
  return bloques.join('\n\n')
}

/** FP2g · {firma}: «Un saludo,», quien firma (destacado) y la línea de contacto. */
export function firmaEnTexto(p: Plantilla, empresa: string): string {
  const quien = p.firma || empresa
  const contacto = [p.firma ? empresa : null, p.telefonos || null, p.correo || null].filter(Boolean).join(' · ')
  return `Un saludo,\n${destacado(quien)}${contacto ? `\n${contacto}` : ''}`
}

/** Un párrafo en HTML: **negritas**, lo destacado en el color, enlaces y correos que se pulsan, saltos de línea. */
function parrafoHtml(p: string, color: string): string {
  let h = esc(p)
  h = h.replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>')
  h = h.replace(/\uE000([^\uE000\uE001]*)\uE001/g, `<b style="color:${color}">$1</b>`)
  h = h.replace(/(https:\/\/[^\s<"]+)/g, (u) => `<a href="${u}" style="color:#1a0dab">${u}</a>`)
  h = h.replace(/(^|[\s>(])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, (_m, a: string, c: string) => `${a}<a href="mailto:${c}" style="color:#1a0dab">${c}</a>`)
  return `<p style="margin:0 0 13px">${h.replace(/\n/g, '<br>')}</p>`
}

/** FP2g · Lo de la empresa que el aviso necesita además del texto: su plantilla, su color, su logo y el día de hoy. */
export interface DecoradoAviso {
  plantilla?: Plantilla | null
  colorEmpresa?: string | null
  /** Dónde está el logo para la etiqueta img: «cid:logo» en el correo de verdad, una dirección en la vista previa. Null: sin logo. */
  logo?: string | null
  /** AAAA-MM-DD (de serie, hoy en Madrid): de aquí sale {fecha_limite}. */
  hoy?: string
  /** SUS5 · Los avisos se reparten hasta la suspensión: {fecha_limite} es el día del siguiente comunicado, no los días de la plantilla. */
  repartir?: boolean
  /** CS1 · La situación de la cuenta del cliente, recibo a recibo (desgloseCarta.ts). Null o sin líneas: no sale tabla. */
  desglose?: Desglose | null
  /** CS1 · Carta de situación: corrige lo que dijo el aviso anterior (asunto y un párrafo al empezar). Solo en avisos. */
  situacion?: boolean
  /** RS1 · El camino del motivo de la devolución (camino.ts), solo con el ajuste encendido: cambia el texto de serie del aviso 1. */
  camino?: string | null
}

/** CS1 · Dónde va la tabla de la situación dentro del cuerpo (lo pone solo el código). */
const MARCA_DESGLOSE = '\uE002'
/** CS1 · El asunto y el párrafo de la carta de situación (corrige el aviso anterior). */
export const ASUNTO_SITUACION = 'Situación actualizada de tu cuenta'
export const PARRAFO_SITUACION = 'Hemos **revisado tu cuenta** y te enviamos la **situación actualizada**, recibo a recibo. Sustituye a lo que te dijimos en nuestro aviso anterior: lo que vale es lo de este correo.'

/** CS1 · Coloca la tabla: en el párrafo {desglose} si lo hay; si no, tras el primero que dice el saldo; si no, antes de {formas}. */
function conDesglose(pars: string[], hay: boolean): string[] {
  const propio = pars.findIndex((p) => p.trim() === '{desglose}')
  if (!hay) return pars.filter((p) => p.trim() !== '{desglose}')
  if (propio >= 0) return pars.map((p, i) => (i === propio ? MARCA_DESGLOSE : p))
  const saldo = pars.findIndex((p) => p.includes('{saldo_total}') || p.includes('{importe}'))
  const formas = pars.findIndex((p) => p.includes('{formas}'))
  const tras = saldo >= 0 ? saldo + 1 : formas >= 0 ? formas : pars.length
  return [...pars.slice(0, tras), MARCA_DESGLOSE, ...pars.slice(tras)]
}

/** ¿Lo que se debe de ese mes son todo cuotas mensuales? */
function esDeCuota(d: DecoradoAviso['desglose'], mes: string): boolean {
  const delMes = (d?.lineas ?? []).filter((l) => l.pendienteCent > 0 && (l.mesCuota ?? l.cargado?.slice(0, 7)) === mes)
  return delMes.length > 0 && delMes.every((l) => l.mesCuota === mes)
}

/** SUS5 · {fecha_limite}: repartidos hasta la suspensión, el día del siguiente comunicado; si no, los días de la plantilla. */
function fechaDelAviso(e: Pick<EmpezadoRecobro, 'tipo' | 'n' | 'de' | 'suspension_dia'>, dias: number, deco: DecoradoAviso): string {
  const hoy = (deco.hoy ?? hoyEnMadrid()).slice(0, 10)
  if (e.tipo !== 'aviso' || !e.suspension_dia || !deco.repartir) return fechaLimite(hoy, dias, e.suspension_dia)
  return repartoDe(hoy, e.n, e.de - 1, e.suspension_dia).split('-').reverse().join('/')
}

/** El correo del aviso, como le llega: el texto de la empresa (o el de serie) con los huecos rellenos, con la cara de los
 *  modelos (FP2g): el logo arriba, las negritas, lo destacado en el color de la empresa y la firma. */
export function componerAviso(e: Pick<EmpezadoRecobro, 'tipo' | 'n' | 'de' | 'cliente' | 'empresa' | 'mes' | 'importe_cent' | 'referencia' | 'suspension_dia' | 'textos' | 'iban'>,
  vias: Vias, enlace: string | null, deco: DecoradoAviso = {}): CorreoAviso {
  const p = deco.plantilla ?? PLANTILLA_VACIA
  const empresa = p.nombre || e.empresa
  const color = colorDe(p, deco.colorEmpresa)
  const t = textoDelAviso(e.textos, e.tipo === 'suspension' ? CLAVE_SUSPENSION : e.n, e.de, !!e.suspension_dia, e.tipo === 'aviso' ? deco.camino ?? null : null)
  const dFormas = { enlace, iban: e.iban, referencia: e.referencia, mes: e.mes }
  const valores = {
    nombre: e.cliente || 'cliente', empresa,
    // Julio, 22/12 · «el recibo de {mes}»: en una cuota, por los servicios de qué mes; en lo demás, el mes del cargo como siempre.
    mes: esDeCuota(deco.desglose, e.mes) ? cuotaPorServicios(e.mes) : nombreMes(e.mes), importe: euros(e.importe_cent), saldo_total: euros(e.importe_cent),
    referencia: e.referencia ?? `recibo de ${nombreMes(e.mes)}`,
    fecha_limite: fechaDelAviso(e, p.dias_limite, deco),
    firma: firmaEnTexto(p, empresa),
    formas: formasEnTexto(vias, dFormas),
    desglose: '',
    ...(e.suspension_dia ? { dia_suspension: String(e.suspension_dia) } : {}),
  }
  const bloque = formasEnBloque(vias, { ...dFormas, titular: empresa })
  const desglose = deco.desglose && deco.desglose.lineas.length ? deco.desglose : null
  const situacion = !!deco.situacion && e.tipo === 'aviso'
  // CS1 · La carta de situación dice al empezar (tras el saludo) que corrige el aviso anterior.
  let pars = sinMarcas(t.cuerpo).split(/\n{2,}/)
  if (situacion) pars = [...pars.slice(0, 1), PARRAFO_SITUACION, ...pars.slice(1)]
  pars = conDesglose(pars, !!desglose)
  // Un párrafo que es solo {formas} sale como bloque; dentro de una frase, como frase. Las marcas solo las pone el código.
  const cuerpoPars = pars.map((par) => (par === MARCA_DESGLOSE ? par : par.trim() === '{formas}' ? bloque : rellenar(par, valores)))
  const asuntoBase = sinMarcas(rellenar(sinMarcas(t.asunto), valores)).replace(/\*\*/g, '').replace(/[\r\n]+/g, ' ').trim()
  const asunto = situacion ? `${ASUNTO_SITUACION} · ${asuntoBase}` : asuntoBase
  const texto = cuerpoPars.map((par) => (par === MARCA_DESGLOSE && desglose ? desgloseEnTexto(desglose) : sinMarcas(par).replace(/\*\*([^*\n]+?)\*\*/g, '$1'))).join('\n\n')
  const parrafos = cuerpoPars.map((par) => (par === MARCA_DESGLOSE && desglose ? desgloseEnHtml(desglose, color) : parrafoHtml(par, color))).join('')
  const cabeza = deco.logo
    ? `<div style="margin:0 0 18px"><img src="${esc(deco.logo)}" alt="${esc(empresa)}" width="200" style="display:block;width:200px;max-width:100%;height:auto;border:0"></div>`
    : `<div style="margin:0 0 18px;font-size:21px;font-weight:bold;font-style:italic;color:${color}">${esc(empresa)}</div>`
  return {
    asunto, texto,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#202124;line-height:1.55;max-width:640px">${cabeza}${parrafos}</div>`,
  }
}

/** ¿Está la empresa en RECOBRO_ENVIO_REAL (ids separados por comas)? Vacío o sin poner: ninguna. */
export function envioRealAbierto(secreto: string | null | undefined, empresa: string): boolean {
  return (secreto ?? '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean).includes(empresa.toLowerCase())
}

/** FP2g · El logo de la empresa, para ir dentro del correo (cid:logo). */
export interface LogoAviso { bytes: Uint8Array; tipo: string }
export const CID_LOGO = 'logo'

/**
 * CS1 (16/12) · El logo del aviso, por empresa: el de la firma del envío (conta_envio_firma, la del correo de facturas) si
 * está activa y tiene logo; si no, ninguno (y se usa el de Ajustes, company.logo_path). Así Anny sale con el logo de QBO
 * como aprobó Julio en la maqueta, sin tocar el logo de sus facturas. Lo que no se entiende, null.
 */
export function logoDeLaFirma(fila: { activa?: unknown; logo_tipo?: unknown; logo_b64?: unknown } | null | undefined): LogoAviso | null {
  if (!fila || fila.activa !== true || typeof fila.logo_b64 !== 'string' || !fila.logo_b64) return null
  const tipo = typeof fila.logo_tipo === 'string' && /^image\/(png|jpeg)$/.test(fila.logo_tipo) ? fila.logo_tipo : null
  if (!tipo) return null
  try {
    const bytes = Uint8Array.from(atob(fila.logo_b64), (ch) => ch.charCodeAt(0))
    return bytes.length ? { bytes, tipo } : null
  } catch { return null }
}

/** Lo de la empresa que lee el servidor antes de componer (SUS5: con `repartir`, para el plazo del correo). */
export interface DecoradoEmpresa { plantilla: Plantilla; colorEmpresa: string | null; logo: LogoAviso | null; repartir?: boolean }

export interface CorreoGmailAviso { desde: string; desdeNombre: string; para: string; asunto: string; texto: string; html: string; logo: LogoAviso | null }

export interface Piezas {
  /** conta_recobro_envio_empezar con la sesión de quien pulsa: lo empezado o el porqué (de la base, en palabras). */
  empezar: () => Promise<{ ok: true; e: EmpezadoRecobro } | { ok: false; porque: string }>
  /** conta_recobro_envio_resultado con la clave de servicio. */
  apuntar: (e: EmpezadoRecobro, r: { ok: boolean; proveedorId: string | null; motivo: string | null; remitente: string | null; asunto: string | null; cuerpo: string | null; enlace: string | null }) => Promise<void>
  esDeVerdad: (accountId: string) => Promise<boolean>
  /** El secreto RECOBRO_ENVIO_REAL. */
  abiertos: string | null
  /** Las formas de pago de la empresa (conta_formas_pago). */
  vias: (empresa: string) => Promise<Vias>
  /** El enlace de pago del recibo (conta_enlace_pago_recibo): el token, o null si la empresa no cobra con enlace. */
  enlace: (recibo: string, importeCent: number) => Promise<string | null>
  /** Desde dónde se paga: https://app.sumied.com */
  web: string
  gmail: (empresa: string, c: CorreoGmailAviso, clave: string) => Promise<{ ok: true; id: string } | { ok: false; tipo: TipoFallo; porque: string; dudoso?: boolean }>
  buzonDePruebas: string | null
  /** FP2g · La plantilla de la empresa, su color y su logo (null si no tiene). Si falla, el aviso no sale y se dice. */
  decorado?: (empresa: string) => Promise<DecoradoEmpresa>
  /** CS1 · La situación de la cuenta del cliente del recibo (conta_impagados con la sesión de quien pulsa). Si falla, no sale. */
  desglose?: (e: EmpezadoRecobro) => Promise<Desglose | null>
  /** CS1 · Carta de situación: corrige lo que dijo el aviso anterior. La marca quien pulsa; solo en avisos. */
  situacion?: boolean
  /** RS1 · El camino del motivo del recibo (conta_recobro_camino): null con el ajuste apagado o sin motivo conocido. Si falla, el aviso sale de serie. */
  camino?: (recibo: string) => Promise<string | null>
}

export interface ResultadoRecobro { enviado: boolean; texto: string; prueba?: boolean; para?: string; limite?: boolean; reconectar?: boolean }

const queEs = (e: Pick<EmpezadoRecobro, 'tipo' | 'n' | 'de'>) => (e.tipo === 'suspension' ? 'el aviso de suspensión del servicio' : `el aviso ${e.n} de ${e.de}`)

export async function enviarAvisoRecobro(p: Piezas): Promise<ResultadoRecobro> {
  const ini = await p.empezar()
  if (!ini.ok) return { enviado: false, texto: `No ha salido: ${ini.porque}` }
  const e = ini.e
  let enlaceId: string | null = null
  const fallo = async (texto: string, rem: string | null = null, c: CorreoAviso | null = null, extra: Partial<ResultadoRecobro> = {}): Promise<ResultadoRecobro> => {
    await p.apuntar(e, { ok: false, proveedorId: null, motivo: texto, remitente: rem, asunto: c?.asunto ?? null, cuerpo: c?.texto ?? null, enlace: enlaceId }).catch(() => undefined)
    return { enviado: false, texto, prueba: e.prueba, para: e.para, ...extra }
  }
  try {
    // 1 · Las puertas: la demo solo al buzón de pruebas; un cliente de verdad, solo con la empresa abierta por Julio.
    let para = e.para
    if (!(await p.esDeVerdad(e.account_id))) {
      const b = (p.buzonDePruebas ?? '').trim()
      if (!b) return fallo(`No ha salido ${queEs(e)}: en la demo solo va al buzón de pruebas, y no hay ninguno puesto.`)
      para = b
    } else if (!e.prueba && !envioRealAbierto(p.abiertos, e.company_id)) {
      return fallo(`No ha salido ${queEs(e)} a ${e.para}: los avisos a clientes de esta empresa aún están cerrados (los abre Julio). Puedes mandarte una prueba.`)
    }
    const desde = (e.gmail_desde ?? '').trim()
    if (!desde) return fallo(`No ha salido ${queEs(e)}: falta comprobar desde qué dirección del Gmail de la empresa sale el correo (Ajustes › Ejercicio).`)

    // 2 · Cómo puede pagar: las vías de la empresa y, con tarjeta o Bizum, el enlace de ESTE recibo (en una prueba, el hueco).
    const vias = await p.vias(e.company_id)
    let enlace: string | null = null
    if (vias.tarjeta || vias.bizum) {
      if (e.prueba) enlace = ENLACE_EN_PRUEBA
      else {
        const token = await p.enlace(e.recibo, e.importe_cent)
        if (token) { enlace = `${p.web}/pagar.html?t=${token}`; enlaceId = token }
      }
    }
    // FP2g · La cara del aviso. Si no se puede leer, no sale (regla 8): nunca un aviso a medias sin decirlo.
    let d: Awaited<ReturnType<NonNullable<Piezas['decorado']>>> | null = null
    if (p.decorado) {
      try { d = await p.decorado(e.company_id) } catch (x) {
        return fallo(`No ha salido ${queEs(e)}: no se ha podido leer la plantilla del aviso (${x instanceof Error ? x.message : String(x)}).`)
      }
    }
    // CS1 · La situación de la cuenta, recibo a recibo. Tiene que sumar justo lo que pide el aviso (regla 31): si no, no sale.
    let desglose: Desglose | null = null
    if (p.desglose) {
      try { desglose = await p.desglose(e) } catch (x) {
        return fallo(`No ha salido ${queEs(e)}: no se ha podido leer la situación de la cuenta de ${e.cliente} (${x instanceof Error ? x.message : String(x)}).`)
      }
      if (desglose && desglose.totalCent !== e.importe_cent) {
        return fallo(`No ha salido ${queEs(e)}: la situación de la cuenta de ${e.cliente} suma ${euros(desglose.totalCent)} y el aviso pide ${euros(e.importe_cent)}. Vuelve a leer GoCardless y el banco y repítelo; si sigue sin cuadrar, revisa sus recibos.`)
      }
    }
    // RS1 · El camino del motivo: solo cambia el texto de serie del aviso 1. Si no se puede leer, sale el de siempre.
    let camino: string | null = null
    if (p.camino && e.tipo === 'aviso' && e.n === 1) { try { camino = await p.camino(e.recibo) } catch { camino = null } }
    if (p.situacion && e.tipo !== 'aviso') return fallo('No ha salido: la carta de situación va con un aviso, no con la suspensión del servicio.')
    // C6 · Si lo que se debe son notas de cargo, la referencia de la transferencia son sus números (la más antigua primero).
    const refNotas = referenciaDeNotas(desglose)
    const c = componerAviso(refNotas ? { ...e, referencia: refNotas } : e, vias, enlace, { plantilla: d?.plantilla ?? null, colorEmpresa: d?.colorEmpresa ?? null, logo: d?.logo ? `cid:${CID_LOGO}` : null, repartir: d?.repartir, desglose, situacion: !!p.situacion, camino })
    const asunto = e.prueba ? `[PRUEBA] ${c.asunto}` : c.asunto
    const texto = e.prueba
      ? `PRUEBA: este correo solo te llega a ti. De verdad iría a ${e.para_cliente ?? 'el correo de su ficha'}.\n\n${c.texto}`
      : c.texto
    const html = e.prueba
      ? `<p style="margin:0 0 12px;padding:8px 12px;background:#FFF4D6;border-radius:6px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:13px">PRUEBA: este correo solo te llega a ti. De verdad iría a ${esc(e.para_cliente ?? 'el correo de su ficha')}.</p>${c.html}`
      : c.html

    // 3 · Por el Gmail de la empresa. Sin reintentos: un límite se dice y se sigue después.
    const r = await p.gmail(e.company_id, { desde, desdeNombre: (e.gmail_nombre ?? '').trim() || e.empresa, para, asunto, texto, html, logo: d?.logo ?? null }, `fp2e-${e.envio}`)
    if (!r.ok) {
      // SUS5 · Un error de Gmail que no dice si ha salido: se apunta así, y el automático no lo repite.
      if (r.dudoso) return fallo(`No se sabe si ha salido ${queEs(e)}: ${r.porque}. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.`, desde, { asunto, texto, html: '' })
      return fallo(`No ha salido ${queEs(e)} a ${para}: ${r.porque}.`, desde, { asunto, texto, html: '' },
        r.tipo === 'limite' ? { limite: true } : r.tipo === 'permiso' ? { reconectar: true } : {})
    }
    await p.apuntar(e, { ok: true, proveedorId: r.id, motivo: null, remitente: desde, asunto, cuerpo: texto, enlace: enlaceId })
    const dice = e.prueba
      ? `Prueba enviada a ${para} (${queEs(e)}, desde ${desde}). No le ha llegado nada a ${e.cliente} y no cuenta en el calendario.`
      : e.tipo === 'suspension'
        ? `Enviado el aviso de suspensión a ${e.cliente} (${para}), desde ${desde}. El recibo queda «Servicio suspendido».`
        : `Enviado ${queEs(e)}${p.situacion ? ' (carta de situación)' : ''} a ${e.cliente} (${para}), desde ${desde}${desglose ? `, con ${desglose.lineas.length} ${desglose.lineas.length === 1 ? 'línea' : 'líneas'} y ${euros(desglose.totalCent)} pendientes` : ''}. Queda apuntado en el recibo.`
    return { enviado: true, texto: dice, prueba: e.prueba, para }
  } catch (x) {
    const porque = x instanceof Error ? x.message : String(x)
    return fallo(`No se sabe si ha salido ${queEs(e)}: ${porque}. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.`)
  }
}
