// src/modules/conta/crm/clientes/ficha/notaDeCargo/cobroDeGocardless.ts
//
// PCF1 · El próximo cobro de una ficha cuando lo cobra GoCardless: LOS CARGOS QUE YA HAY EN GOCARDLESS (o los que harán sus
// suscripciones), y solo los de los clientes de GoCardless de esa ficha. No sale de las cuotas apuntadas en Sumied.
//   31/12, Frango: la ficha enseñaba «Se le cobrará 822,80 €» porque dos cuotas de otras empresas del grupo colgaban de ella, y
//   GoCardless le cobraba 363,00 €. En una empresa que no cobra desde Sumied, lo único que se le va a cargar a nadie es lo de
//   GoCardless (el mismo criterio que «Cobros», gestoria/proximo/modelo.ts).
// Puro: sin red. Lo prueba tests/unit/modules/conta/crm/notaDeCargo/cobroDeGocardless.test.ts.
import { diaEnPalabras, mesEnPalabras } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import { euros } from '../../../../../../../supabase/functions/_shared/tarifa/precio'
import type { AvisoNota, LineaPanel, NotaGuardada, NotaPanel, ProximoCobro, SuscripcionViva } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'

/** Un cargo de conta_gc_cobro de un cliente de GoCardless de la ficha. */
export interface CargoGc { gcId: string; suscripcionId: string | null; fecha: string; cent: number; concepto: string; estado: string }
/** Qué servicio y qué trabajador hay detrás de una suscripción, según las cuotas de Sumied. Solo para poner el nombre: el importe es el de GoCardless. */
export type QueEs = ReadonlyMap<string, { servicio: string | null; trabajador: string | null }>

interface Pieza { id: string; suscripcionId: string | null; fecha: string; cent: number; concepto: string; creado: boolean }

const MUERTO = new Set(['cancelled', 'customer_approval_denied'])
const NO_LLEGA = new Set([...MUERTO, 'failed', 'charged_back'])
const aCent = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100)
const suma = (xs: readonly Pieza[]) => xs.reduce((t, x) => t + x.cent, 0)
const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/** El día siguiente que cobra una suscripción mensual, sin salirse del mes (31 de enero → 28 de febrero). */
function unMesDespues(f: string): string {
  const [a, m, d] = f.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a!, m! + 1, 0)).getUTCDate()
  return new Date(Date.UTC(a!, m!, Math.min(d!, ultimo))).toISOString().slice(0, 10)
}

/**
 * El próximo día de una suscripción que aún no tiene su cargo. El que da GoCardless puede haberse quedado atrás (su cargo ya está creado, o
 * la lectura es de ayer): una mensual vuelve a cobrar el mes siguiente; las demás, no se sabe hasta la próxima lectura.
 */
function diaSinCargo(s: SuscripcionViva, hoy: string, cargos: readonly CargoGc[]): string | null {
  // Un cargo cancelado también cuenta como «ya pasado»: la suscripción no vuelve a cobrar ese día.
  const pasado = (f: string) => f < hoy || cargos.some((c) => c.suscripcionId === s.gc_id && dias(c.fecha, f) <= 5)
  let f = s.proximo_cobro_fecha
  if (f && pasado(f)) f = s.intervalo === 'monthly' && (s.cada ?? 1) === 1 ? unMesDespues(f) : null
  return f && !pasado(f) && !(s.fin && s.fin < f) ? f : null
}

/** Los cargos creados y lo que cobrarán las suscripciones activas que aún no tienen el suyo (la lectura puede llegar entre medias). */
function piezas(cargos: readonly CargoGc[], subs: readonly SuscripcionViva[], hoy: string): Pieza[] {
  const nombre = new Map(subs.map((s) => [s.gc_id, s.nombre?.trim() || '']))
  const creadas = cargos.filter((c) => !NO_LLEGA.has(c.estado)).map((c): Pieza => ({
    id: c.gcId, suscripcionId: c.suscripcionId, fecha: c.fecha, cent: c.cent, creado: true,
    concepto: (c.suscripcionId && nombre.get(c.suscripcionId)) || c.concepto.trim() || (c.suscripcionId ? 'Cuota' : 'Cargo suelto'),
  }))
  const porVenir = subs.filter((s) => s.estado === 'active').flatMap((s): Pieza[] => {
    const fecha = diaSinCargo(s, hoy, cargos)
    const cent = aCent(fecha === s.proximo_cobro_fecha ? s.proximo_cobro_importe ?? s.importe : s.importe)
    return fecha ? [{ id: s.gc_id, suscripcionId: s.gc_id, fecha, cent, concepto: s.nombre?.trim() || 'Cuota', creado: false }] : []
  })
  return [...creadas, ...porVenir].filter((p) => p.cent > 0)
}

/** Una línea por servicio y precio; los trabajadores de laboral, juntos y con su nombre, como en la nota de cargo. */
function lineas(ps: readonly Pieza[], queEs: QueEs): LineaPanel[] {
  const out: LineaPanel[] = []
  const grupos = new Map<string, Pieza[]>()
  for (const p of ps) {
    const q = p.suscripcionId ? queEs.get(p.suscripcionId) : undefined
    const clave = q?.trabajador ? `t:${q.servicio ?? ''}:${p.cent}` : p.id
    grupos.set(clave, [...(grupos.get(clave) ?? []), p])
  }
  for (const [clave, g] of grupos) {
    const p = g[0]!
    const q = p.suscripcionId ? queEs.get(p.suscripcionId) : undefined
    out.push({
      clave, texto: q?.servicio || p.concepto, importe: euros(suma(g)), sinPrecio: false,
      cuenta: q?.trabajador ? `${g.length} × ${euros(p.cent)}` : q?.servicio && q.servicio !== p.concepto ? p.concepto : '',
      origen: !p.suscripcionId ? 'suelto' : q?.trabajador ? 'laboral' : 'cuota',
      trabajadores: q?.trabajador ? g.map((x) => ({ nombre: queEs.get(x.suscripcionId!)!.trabajador!, alta: null })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : [],
    })
  }
  return out
}

const otroDia = (g: readonly Pieza[]) => ({ tipo: 'otro_dia', texto: `Además, el ${diaEnPalabras(g[0]!.fecha)} se le cobrarán ${euros(suma(g))}: ${g.map((p) => p.concepto).join(', ')}.` })

export interface EntradaGc { hoy: string; empresaId: string; cargos: readonly CargoGc[]; subs: readonly SuscripcionViva[]; queEs: QueEs }

/** El próximo día que GoCardless le cobra, con todo lo de ese día. Null si no tiene nada por cobrar. */
export function proximoDeGocardless(e: EntradaGc): Extract<ProximoCobro, { hay: true }> | null {
  const porCobrar = piezas(e.cargos, e.subs, e.hoy).filter((p) => p.fecha >= e.hoy)
  const fecha = porCobrar.map((p) => p.fecha).sort()[0]
  if (!fecha) return null
  const delDia = porCobrar.filter((p) => p.fecha === fecha)
  const mes = fecha.slice(0, 7)
  const totalCent = suma(delDia)
  // Lo que cobre otro día del mismo mes se dice aparte: no entra en la cifra de ese día.
  const otros = [...new Set(porCobrar.filter((p) => p.fecha !== fecha && p.fecha.slice(0, 7) === mes).map((p) => p.fecha))].sort()
  const creado = delDia.every((p) => p.creado)
  const nota: NotaPanel = {
    empresaId: e.empresaId, mes, mesTexto: mesEnPalabras(mes), modo: 'gocardless',
    marca: creado ? 'Lo cobra GoCardless · el cargo ya está creado' : 'Lo cobra GoCardless con sus suscripciones',
    estado: null, numero: null, lineas: lineas(delDia, e.queEs), cifras: { base: null, iva: null, retencion: null, total: euros(totalCent), totalCent },
    cargo: { fecha, texto: diaEnPalabras(fecha) },
    cambios: otros.map((f) => otroDia(porCobrar.filter((p) => p.fecha === f))),
    anterior: null, pideClic: null, parado: [], cargoCreado: creado,
  }
  return { hay: true, nota }
}

/** Lo que GoCardless cobra de sus suscripciones en un mes, haya pasado ya o no: lo que se compara con sus cuotas de Sumied. */
export const cuotasDeGocardless = (cargos: readonly CargoGc[], subs: readonly SuscripcionViva[], mes: string, hoy: string): number =>
  suma(piezas(cargos.map((c) => (MUERTO.has(c.estado) ? c : { ...c, estado: 'confirmed' })), subs, hoy).filter((p) => p.suscripcionId && p.fecha.slice(0, 7) === mes))

/** Los avisos de quien cobra por GoCardless: dos cobros de verdad, fuera del mes pero cobrando, y sus cuotas de Sumied distintas. */
export function avisosDeGocardless(e: EntradaGc & { proximo: ProximoCobro; notas: readonly NotaGuardada[]; sumiedCent: number | null; fuera: string | null }): AvisoNota[] {
  if (!e.proximo.hay) return []
  const { mes, mesTexto, cargo, cifras } = e.proximo.nota
  const out: AvisoNota[] = []
  const cuotas = cuotasDeGocardless(e.cargos, e.subs, mes, e.hoy)
  // Solo hay dos cobros si Sumied ya ha creado el suyo en GoCardless: una nota sin cargo no se la cobra a nadie.
  const deSumied = e.notas.find((n) => n.mes === mes && n.gc_cobro_id && !['cancelado', 'devuelto', 'retrocedido'].includes(n.estado))
  if (deSumied && cuotas > 0) out.push({ id: 'doble', tono: 'rojo', titulo: `Dos cobros en ${mesTexto}`,
    texto: `GoCardless le cobra ${euros(cuotas)} con su suscripción y Sumied ha creado otro cargo de ${euros(deSumied.cobrar_cent ?? deSumied.total_cent)}. Hay que parar uno antes del ${cargo.texto}.` })
  if (e.fuera) out.push({ id: 'fuera', tono: 'rojo', titulo: `Está fuera de ${mesTexto}, pero GoCardless le cobra`,
    texto: `Se dejó fuera (${e.fuera}) y tiene ${cifras?.total ?? ''} por cobrar el ${cargo.texto}. Para no cobrárselo hay que cancelarlo en GoCardless.` })
  if (!deSumied && e.sumiedCent !== null && e.sumiedCent !== cuotas) out.push({ id: 'distinto', tono: 'ambar', titulo: 'Sus cuotas de Sumied no dicen lo mismo',
    texto: `En ${mesTexto} GoCardless le cobra ${euros(cuotas)} de cuotas, y eso es lo que pagará. En Sumied están apuntadas por ${euros(e.sumiedCent)}: hay que corregir la ficha, no el cobro.` })
  return out
}

/**
 * Empresa que cobra desde Sumied: a su nota se le junta lo que ya está puesto en GoCardless aparte de ella (cargos sueltos, trabajos extra,
 * otra nota que se vuelve a pasar o el cargo que dejó creado una suscripción al pausarla), porque también lo va a pagar. Lo del mismo día,
 * sumado; lo de otro día, dicho aparte; y si es antes que la nota, ese es el próximo cobro. El cargo de la propia nota no llega aquí.
 */
export function conLoDeGocardless(p: ProximoCobro, e: EntradaGc): ProximoCobro {
  if (!p.hay) return proximoDeGocardless(e) ?? p
  // Las suscripciones activas no se suman a la nota: si cobran además de ella, lo dicen sus avisos (avisosDelCobro).
  const otros = piezas(e.cargos, [], e.hoy).filter((x) => x.fecha >= e.hoy)
  if (!otros.length) return p
  const n = p.nota
  const primero = otros.map((x) => x.fecha).sort()[0]!
  if (primero < n.cargo.fecha) {
    const antes = proximoDeGocardless({ ...e, subs: [] })!
    const suNota = { tipo: 'otro_dia', texto: `Y el ${n.cargo.texto}, su nota de ${n.mesTexto}${n.cifras ? `: ${n.cifras.total}` : ', que está parada'}.` }
    return { hay: true, nota: { ...antes.nota, cambios: [...antes.nota.cambios, suNota] } }
  }
  const delDia = n.cifras ? otros.filter((x) => x.fecha === n.cargo.fecha) : []
  const aparte = otros.filter((x) => !delDia.includes(x))
  const cambios = [...n.cambios, ...[...new Set(aparte.map((x) => x.fecha))].sort().map((f) => otroDia(aparte.filter((x) => x.fecha === f)))]
  if (!delDia.length || !n.cifras) return { hay: true, nota: { ...n, cambios } }
  const totalCent = n.cifras.totalCent + suma(delDia)
  // La nota puede llevar IVA y retención, y lo de GoCardless no los dice: las líneas de la nota pasan a una sola, con lo que se cobra de ella.
  const suya: LineaPanel = { clave: 'nota', texto: n.lineas.map((l) => l.texto).join(', '), cuenta: n.numero ? `Nota ${n.numero}, con sus impuestos` : 'Con sus impuestos',
    importe: n.cifras.total, sinPrecio: false, origen: 'cuota', trabajadores: [] }
  return { hay: true, nota: { ...n, cambios, lineas: [suya, ...lineas(delDia, e.queEs)], cifras: { base: null, iva: null, retencion: null, total: euros(totalCent), totalCent } } }
}

/** Cobra Sumied y una suscripción dejó su cargo creado para el mes de la nota (pausarla no lo anula): son dos cobros de verdad. */
export function avisoDeCargoYNota(nota: ProximoCobro, cargos: readonly CargoGc[]): AvisoNota[] {
  if (!nota.hay || !nota.nota.cifras) return []
  const { mes, mesTexto, cargo, cifras } = nota.nota
  const suyos = cargos.filter((c) => c.suscripcionId && c.fecha.slice(0, 7) === mes && !NO_LLEGA.has(c.estado))
  if (!suyos.length) return []
  return [{ id: 'doble', tono: 'rojo', titulo: `Dos cobros en ${mesTexto}`,
    texto: `Tiene la nota de ${cifras.total} y un cargo de ${euros(suyos.reduce((t, c) => t + c.cent, 0))} que dejó creado su suscripción de GoCardless. Si es lo mismo, hay que cancelar uno antes del ${cargo.texto}.` }]
}
