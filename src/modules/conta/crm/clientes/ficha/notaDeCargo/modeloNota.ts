// src/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota.ts
//
// NC1 · Lo que pintan «Próximo cobro» y «Paga al mes» de la ficha, y sus paneles: LA NOTA DE CARGO, no las suscripciones
// antiguas de GoCardless (que se pausan a partir del 4/01 y dejan esas cifras muertas).
//   · Próximo cobro: la nota del mes del próximo cargo. (a) Si ya está preparada, la guardada (conta_recibo). (b) Si no,
//     la vista previa calculada con el núcleo del servidor (vistaPrevia.ts), sin guardar nada y marcada «Estimada».
//     Sin nota: el porqué del núcleo, nunca un 0 ni un hueco.
//   · Paga al mes: el total de la última nota de cargo guardada; su panel, la última factura emitida.
//   · Avisos: suscripción antigua viva, riesgo de doble cobro (suscripción viva + nota del mismo mes) y devoluciones.
// Puro: sin red. Lo prueban tests/unit/modules/conta/crm/notaDeCargo/modeloNota.test.ts.
import { diaEnPalabras, mesAnterior, mesEnPalabras, mesSiguiente, sinTrabajadores, type Cambio, type LineaDeRecibo, type ReciboAnterior } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import { ESTADO_EN_PALABRAS, gocardlessEnElMes, type EstadoDelRecibo, type SuscripcionGuardada } from '../../../../../../../supabase/functions/_shared/cobro/gocardless'
import { euros } from '../../../../../../../supabase/functions/_shared/tarifa/precio'
import type { VistaPrevia } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'

/** conta_recibo, con las columnas que lee la ficha (regla 40: comprobadas contra las migraciones, ver api). */
export interface NotaGuardada {
  company_id: string
  mes: string
  numero: string | null
  estado: EstadoDelRecibo
  lineas: LineaDeRecibo[] | null
  total_cent: number
  cobrar_cent: number | null
  anterior_cent: number | null
  anterior_de_gocardless: boolean | null
  factura: { baseCent?: number; ivaCent?: number; retencionCent?: number; totalCent?: number } | null
  cambios: Cambio[] | null
  pide_clic: string | null
  parado: string[] | null
  cargo_el: string | null
  motivo_devolucion: string | null
  invoice_id: string | null
  /** El cobro de GoCardless de la nota: para saber si una devuelta se cobró después por otra vía. */
  gc_cobro_id: string | null
  preparado_at: string | null
  emitida_at: string | null
  /** 'este_mes_no': se dejó fuera de ese mes. */
  decision?: string | null
}

/** conta_gc_suscripcion activa, del cliente de GoCardless de la ficha en esa empresa. */
export interface SuscripcionViva { gc_id: string; nombre: string | null; importe: number | string | null; intervalo: string | null; cada: number | null; estado: string | null; inicio: string | null; proximo_cobro_fecha: string | null; proximo_cobro_importe?: number | string | null; fin?: string | null }

export type Tono = 'bien' | 'aviso' | 'mal' | 'neutro'
export type OrigenLinea = 'cuota' | 'suelto' | 'laboral'
export const ORIGEN_EN_PALABRAS: Record<OrigenLinea, string> = { cuota: 'Cuota', suelto: 'Suelto', laboral: 'Laboral' }

export interface LineaPanel {
  clave: string
  texto: string
  cuenta: string
  /** Siempre con dos decimales; «Sin precio» si no lo tiene (no se cobra a cero). */
  importe: string
  sinPrecio: boolean
  origen: OrigenLinea
  trabajadores: { nombre: string; alta: string | null }[]
}

export interface NotaPanel {
  empresaId: string
  mes: string
  mesTexto: string
  /** 'gocardless': no hay nota de Sumied; son los cargos de GoCardless (cobroDeGocardless.ts). */
  modo: 'preparada' | 'estimada' | 'gocardless'
  /** «Preparada» o «Estimada · aún no preparada · se prepara antes del 2 de enero». */
  marca: string
  estado: { clave: EstadoDelRecibo; texto: string; tono: Tono } | null
  numero: string | null
  lineas: LineaPanel[]
  /** Base, IVA, retención y total a cobrar. Null si la nota está parada (no sale factura): entonces `parado` dice por qué. */
  cifras: { base: string | null; iva: string | null; retencion: string | null; total: string; totalCent: number } | null
  cargo: { fecha: string; texto: string }
  cambios: { tipo: string; texto: string }[]
  /**
   * Lo del mes anterior EN LA MISMA MEDIDA que el número grande (lo que se cobra): «Nota de diciembre: 145,20 €» (su
   * cobrar_cent) o «GoCardless le cobraba 24,20 €». Null si es la primera.
   */
  anterior: string | null
  /**
   * El «Sube/Baja N %» del servidor, que va sobre la suma de las líneas (total_cent frente a anterior_cent), con las dos
   * cifras de esa misma medida para que no se confunda con lo que se cobra.
   */
  pideClic: { texto: string; detalle: string } | null
  parado: string[]
  /** Solo con GoCardless: todos los cargos de ese día ya están creados allí. */
  cargoCreado?: boolean
}

export type ProximoCobro =
  | { hay: true; nota: NotaPanel }
  | { hay: false; empresaId: string; mes: string; mesTexto: string; titulo: string; porque: string }

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** «4 ene» de AAAA-MM-DD. */
export const diaCorto = (f: string) => `${Number(f.slice(8, 10))} ${MESES_CORTOS[Number(f.slice(5, 7)) - 1]}`
const conMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const aCent = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100)

/** El día `dia` de un mes, sin pasarse de su último día (AAAA-MM-DD). */
export function fechaDelDia(mes: string, dia: number): string {
  const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()
  return `${mes}-${String(Math.min(Math.max(1, dia), ultimo)).padStart(2, '0')}`
}

/** El mes del próximo cargo: este, si su día de cargo aún no ha pasado; si no, el siguiente. */
export function mesDelProximoCobro(hoy: string, dia: number): string {
  const mes = hoy.slice(0, 7)
  return hoy <= fechaDelDia(mes, dia) ? mes : mesSiguiente(mes)
}

/** Lo que la vista previa del servidor necesita del mes anterior: la nota guardada (como lee `conta-cobro`). */
export const anteriorDe = (n: NotaGuardada | undefined): ReciboAnterior | null =>
  (n ? { mes: n.mes, totalCent: Number(n.total_cent), lineas: n.lineas ?? [] } : null)

/** De conta_gc_suscripcion a lo que cuenta GoCardless en un mes (las mismas columnas que lee `conta-cobro`). */
export const suscripcionesGuardadas = (s: SuscripcionViva[]): SuscripcionGuardada[] =>
  s.map((x) => ({ importeCent: aCent(x.importe), intervalo: String(x.intervalo ?? ''), cada: Number(x.cada ?? 1), estado: String(x.estado ?? ''), proximoCobro: x.proximo_cobro_fecha, inicio: x.inicio }))

/** Una línea es suelta si viene de una línea `suelto` de conta_linea (su id, con o sin «linea:»). */
function lineasPanel(lineas: LineaDeRecibo[], sueltos: ReadonlySet<string>): LineaPanel[] {
  return lineas.map((l, i) => {
    const suelto = sueltos.has(l.asignacionId) || sueltos.has(l.asignacionId.replace(/^linea:/, ''))
    const origen: OrigenLinea = suelto ? 'suelto' : l.trabajadores ? 'laboral' : 'cuota'
    return {
      clave: `${l.asignacionId}-${i}`, texto: l.trabajadores ? sinTrabajadores(l.texto) : l.texto, cuenta: l.cuenta,
      importe: l.importeCent === null ? 'Sin precio' : euros(l.importeCent), sinPrecio: l.importeCent === null, origen,
      trabajadores: (l.trabajadores ?? []).map((t) => ({ nombre: t.nombre, alta: t.altaEl ? diaEnPalabras(t.altaEl) : null })),
    }
  })
}

function cifrasDe(f: NotaGuardada['factura'], cobrarCent: number | null) {
  if (!f || cobrarCent === null || f.baseCent === undefined) return null
  return {
    base: euros(f.baseCent), iva: euros(f.ivaCent ?? 0), retencion: f.retencionCent ? `−${euros(f.retencionCent)}` : null,
    total: euros(cobrarCent), totalCent: cobrarCent,
  }
}

/** «Sin precio, no se cobra a cero» delante, si alguna línea no lo tiene; el resto, como lo dice el núcleo. */
function paradoEnPalabras(parado: string[], lineas: LineaPanel[]): string[] {
  const out = [...parado]
  if (lineas.some((l) => l.sinPrecio)) out.unshift('Sin precio, no se cobra a cero')
  return out
}

/**
 * Las tres cifras de una nota (conta_recibo), para no mezclarlas:
 *   · total_cent: la suma de las líneas (el importe de la tarifa). Con precios con IVA, ya lo lleva dentro.
 *   · cobrar_cent: lo que se cobra (la factura: base + IVA − retención). Es el número grande.
 *   · anterior_cent: el total_cent del mes anterior (o lo que cobraba GoCardless, si no hubo nota). Sobre él calcula el
 *     servidor el «Sube/Baja N %».
 */
const delMesAnterior = (mes: string) => nombreDelMesDe(mesAnterior(mes))
const nombreDelMesDe = (mes: string) => mesEnPalabras(mes).replace(/ de \d{4}$/, '')

function textoAnterior(mes: string, anteriorCent: number | null, deGoCardless: boolean, anteriorNota: NotaGuardada | undefined): string | null {
  if (anteriorNota) return `Nota de ${delMesAnterior(mes)}: ${euros(anteriorNota.cobrar_cent ?? anteriorNota.total_cent)}`
  if (anteriorCent === null) return null
  return deGoCardless ? `GoCardless le cobraba ${euros(anteriorCent)}` : `${conMayuscula(delMesAnterior(mes))}, suma de las líneas: ${euros(anteriorCent)}`
}

function clicEnPalabras(mes: string, pide: string | null, anteriorCent: number | null, totalCent: number, deGoCardless: boolean): NotaPanel['pideClic'] {
  if (!pide || anteriorCent === null) return null
  const antes = deGoCardless ? `${euros(anteriorCent)} lo que cobraba GoCardless` : `${euros(anteriorCent)} en ${delMesAnterior(mes)}`
  return { texto: `${pide} frente a ${deGoCardless ? 'GoCardless' : delMesAnterior(mes)}`, detalle: `Calculado sobre la suma de las líneas: ${antes} y ${euros(totalCent)} en ${nombreDelMesDe(mes)}.` }
}

export interface EntradaProximo {
  hoy: string
  empresaId: string
  mes: string
  /** La nota guardada de ese mes, si está preparada. */
  guardada: NotaGuardada | undefined
  /** La nota guardada del mes anterior, si la hay: lo que se cobró, para compararlo en la misma medida. */
  anteriorNota?: NotaGuardada
  /** La vista previa de ese mes (solo se usa si no hay guardada). */
  previa: VistaPrevia | null
  /** El día de cargo del cliente (conta_cobro_dia_cargo) o, sin él, el de la empresa. */
  diaCargo: number
  /** El aviso del mes (conta_cobro_mes.aviso_el) o, sin él, el día de aviso de la empresa en ese mes. */
  avisoEl: string
  sueltos: ReadonlySet<string>
}

/** La nota del próximo cobro, preparada o estimada, o por qué no hay. */
export function proximoCobro(e: EntradaProximo): ProximoCobro {
  const mesTexto = mesEnPalabras(e.mes)
  const g = e.guardada
  // Cancelada: no se le cobra. Nunca un «Se le cobrará» con su importe.
  if (g?.estado === 'cancelado') return { hay: false, empresaId: e.empresaId, mes: e.mes, mesTexto, titulo: 'Cancelado', porque: `Su cobro de ${mesTexto} está cancelado: no se le cobra.` }
  if (g?.decision === 'este_mes_no') return { hay: false, empresaId: e.empresaId, mes: e.mes, mesTexto, titulo: 'No se cobra', porque: `Se dejó fuera de ${mesTexto}: no se le cobra.` }
  if (g) {
    const lineas = lineasPanel(g.lineas ?? [], e.sueltos)
    const est = ESTADO_EN_PALABRAS[g.estado] ?? { texto: g.estado, tono: 'neutro' as Tono }
    const cargo = g.cargo_el ?? fechaDelDia(e.mes, e.diaCargo)
    return {
      hay: true,
      nota: {
        empresaId: e.empresaId, mes: e.mes, mesTexto, modo: 'preparada', marca: g.numero ? `Nota emitida · ${g.numero}` : 'Preparada · aún sin número',
        estado: { clave: g.estado, texto: est.texto, tono: est.tono }, numero: g.numero, lineas,
        cifras: cifrasDe(g.factura, g.cobrar_cent), cargo: { fecha: cargo, texto: diaEnPalabras(cargo) },
        cambios: (g.cambios ?? []).map((c) => ({ tipo: c.tipo, texto: c.texto })), anterior: textoAnterior(e.mes, g.anterior_cent, !!g.anterior_de_gocardless, e.anteriorNota),
        pideClic: clicEnPalabras(e.mes, g.pide_clic, g.anterior_cent, Number(g.total_cent), !!g.anterior_de_gocardless), parado: paradoEnPalabras(g.parado ?? [], lineas),
      },
    }
  }
  const p = e.previa
  if (!p) return { hay: false, empresaId: e.empresaId, mes: e.mes, mesTexto, titulo: 'Sin nota', porque: `La nota de ${mesTexto} aún no está preparada y no se ha podido estimar.` }
  if (!p.hay) {
    const titulo = p.porque.startsWith('No tiene nada que cobrar') ? 'Sin cuota' : /de baja/.test(p.porque) ? 'De baja' : /solo renta/.test(p.porque) ? 'Solo renta' : 'Sin nota'
    return { hay: false, empresaId: e.empresaId, mes: e.mes, mesTexto, titulo, porque: `${p.porque}.` }
  }
  const r = p.recibo
  const lineas = lineasPanel(r.lineas, e.sueltos)
  const cargo = fechaDelDia(e.mes, e.diaCargo)
  return {
    hay: true,
    nota: {
      empresaId: e.empresaId, mes: e.mes, mesTexto, modo: 'estimada',
      marca: `Estimada · aún no preparada · se prepara antes del ${diaEnPalabras(e.avisoEl)}`,
      estado: null, numero: null, lineas, cifras: cifrasDe(r.factura, r.cobrar_cent), cargo: { fecha: cargo, texto: diaEnPalabras(cargo) },
      cambios: r.cambios.map((c) => ({ tipo: c.tipo, texto: c.texto })), anterior: textoAnterior(e.mes, r.anterior_cent, r.anterior_de_gocardless, e.anteriorNota),
      pideClic: clicEnPalabras(e.mes, r.pide_clic, r.anterior_cent, r.total_cent, r.anterior_de_gocardless), parado: paradoEnPalabras(r.parado, lineas),
    },
  }
}

/** La cifra «Próximo cobro»: «4 ene · 205,70 €» y si está preparada o estimada. Sin nota: su porqué, tenue. */
export function cifraProximo(p: ProximoCobro): { valor: string; sub: string; vacio?: boolean; tono?: 'bien' | 'mal' } {
  if (!p.hay) return { valor: p.titulo, sub: p.porque, vacio: true }
  const n = p.nota
  const total = n.cifras ? n.cifras.total : 'Parada'
  const sub = n.modo === 'gocardless' ? 'Lo cobra GoCardless' : n.modo === 'estimada' ? `Estimada · ${n.mesTexto}` : `${n.estado?.texto ?? 'Preparada'}${n.numero ? ` · ${n.numero}` : ''}`
  return { valor: `${diaCorto(n.cargo.fecha)} · ${total}`, sub, ...(n.cifras ? {} : { tono: 'mal' as const }) }
}

/** La última nota de cargo guardada que cuenta (no cancelada): la más reciente con número; si ninguna lo tiene, la más reciente. */
export function ultimaNota(notas: NotaGuardada[]): NotaGuardada | null {
  const vivas = notas.filter((n) => n.estado !== 'cancelado').sort((a, b) => (a.mes < b.mes ? 1 : a.mes > b.mes ? -1 : 0))
  return vivas.find((n) => !!n.numero) ?? vivas[0] ?? null
}

/** La cifra «Paga al mes»: el total de la última nota de cargo (lo que se cobra). Sin nota: lo dice, y si sigue en GoCardless, también. */
export function cifraPaga(notas: NotaGuardada[], vivas: SuscripcionViva[]): { valor: string; sub: string; vacio?: boolean; tono?: 'bien' } {
  const u = ultimaNota(notas)
  if (!u) {
    const gc = vivas.reduce((t, s) => t + aCent(s.importe), 0)
    return { valor: 'Sin nota de cargo', sub: vivas.length ? `Suscripción antigua de GoCardless: ${euros(gc)}` : '', vacio: true }
  }
  const cent = u.cobrar_cent ?? u.total_cent
  return { valor: euros(cent), tono: 'bien', sub: `Nota de ${mesEnPalabras(u.mes)}${u.numero ? ` · ${u.numero}` : ''}` }
}

export interface AvisoNota { id: string; tono: 'rojo' | 'ambar'; titulo: string; texto: string }

/**
 * Una nota devuelta sigue SIN COBRAR mientras su estado sea devuelto o retrocedido (si se vuelve a pasar, el estado
 * cambia) y su cobro no se haya apuntado como cobrado por otra vía (conta_gc_cobro_otra_via, «empresa|cobro»).
 */
export const devueltasSinCobrar = (notas: NotaGuardada[], otraVia: ReadonlySet<string>): NotaGuardada[] =>
  notas.filter((n) => (n.estado === 'devuelto' || n.estado === 'retrocedido') && !(n.gc_cobro_id && otraVia.has(`${n.company_id}|${n.gc_cobro_id}`)))

/** Los avisos del panel: suscripción antigua viva, riesgo de doble cobro y devueltas sin cobrar. Ninguno se esconde por umbral (regla 7). */
export function avisosDelCobro(vivas: SuscripcionViva[], proximo: ProximoCobro | null, notas: NotaGuardada[], otraVia: ReadonlySet<string> = new Set()): AvisoNota[] {
  const out: AvisoNota[] = []
  const activas = vivas.filter((s) => s.estado === 'active')
  if (activas.length) {
    const lista = activas.map((s) => `${s.nombre?.trim() || 'Suscripción'} · ${euros(aCent(s.importe))}${s.proximo_cobro_fecha ? `, próximo cargo el ${diaEnPalabras(s.proximo_cobro_fecha)}` : ''}`)
    out.push({ id: 'suscripcion', tono: 'ambar', titulo: 'Sigue en una suscripción antigua de GoCardless', texto: `${lista.join('; ')}.` })
  }
  if (proximo?.hay && activas.length) {
    const gc = gocardlessEnElMes(suscripcionesGuardadas(activas), proximo.nota.mes)
    if (gc) {
      const nota = proximo.nota.cifras ? proximo.nota.cifras.total : 'la nota de cargo'
      out.push({ id: 'doble', tono: 'rojo', titulo: `Riesgo de doble cobro en ${proximo.nota.mesTexto}`,
        texto: `GoCardless cobrará ${euros(gc)} con la suscripción antigua y la nota de cargo ${nota}. Hay que pausar la suscripción antes del ${proximo.nota.cargo.texto}.` })
    }
  }
  const devueltas = devueltasSinCobrar(notas, otraVia).sort((a, b) => (a.mes < b.mes ? 1 : -1))
  if (devueltas.length) {
    const pendiente = devueltas.reduce((t, n) => t + (n.cobrar_cent ?? n.total_cent), 0)
    const lista = devueltas.map((n) => `nota de ${mesEnPalabras(n.mes)}${n.numero ? ` (${n.numero})` : ''}, ${euros(n.cobrar_cent ?? n.total_cent)}${n.motivo_devolucion ? `, ${n.motivo_devolucion}` : ''}`)
    out.push({ id: 'devueltas', tono: 'rojo', titulo: `Devuelta y sin cobrar: ${euros(pendiente)}`, texto: `${conMayuscula(lista.join('; '))}. No se ha vuelto a pasar ni se ha cobrado por otra vía.` })
  }
  return out
}

/** La última factura emitida: la de Sumied (customer_invoice) más reciente o, si no hay, la de Cegid. */
export interface UltimaFactura {
  origen: 'Sumied' | 'Cegid'
  numero: string
  fecha: string | null
  fechaTexto: string
  importe: string
  conceptos: string | null
  /** El estado del cobro de esa factura: el de su nota de cargo (Sumied) o el del recibo de GoCardless con ese número. */
  cobro: { texto: string; tono: Tono } | null
  /** Id de customer_invoice para abrirla en la app; null si es de Cegid. */
  facturaId: string | null
}

export interface FacturaParaPanel { clave: string; origen: 'Sumied' | 'Cegid'; numero: string; fecha: string | null; conceptos: string | null; totalCent: number }

export function ultimaFactura(facturas: FacturaParaPanel[], notas: NotaGuardada[], cobros: { factura: string; estado: string; tono: Tono }[]): UltimaFactura | null {
  const porFecha = (a: FacturaParaPanel, b: FacturaParaPanel) => ((b.fecha ?? '') < (a.fecha ?? '') ? -1 : (b.fecha ?? '') > (a.fecha ?? '') ? 1 : 0)
  const f = [...facturas.filter((x) => x.origen === 'Sumied')].sort(porFecha)[0] ?? [...facturas.filter((x) => x.origen === 'Cegid')].sort(porFecha)[0]
  if (!f) return null
  const id = f.origen === 'Sumied' ? f.clave.replace(/^s-/, '') : null
  const nota = id ? notas.find((n) => n.invoice_id === id) : undefined
  const delGc = cobros.find((c) => c.factura === f.numero)
  const cobro = nota ? { texto: ESTADO_EN_PALABRAS[nota.estado]?.texto ?? nota.estado, tono: (ESTADO_EN_PALABRAS[nota.estado]?.tono ?? 'neutro') as Tono }
    : delGc ? { texto: delGc.estado, tono: delGc.tono } : null
  return {
    origen: f.origen, numero: f.numero, fecha: f.fecha, fechaTexto: f.fecha ? `${diaEnPalabras(f.fecha)} de ${f.fecha.slice(0, 4)}` : 'Sin fecha',
    importe: euros(f.totalCent), conceptos: f.conceptos, cobro, facturaId: id,
  }
}
