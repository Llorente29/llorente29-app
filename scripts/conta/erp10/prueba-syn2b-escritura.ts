// scripts/conta/erp10/prueba-syn2b-escritura.ts
//
// SYN2b y SYN3 (18/12) · La parte que escribe de prueba-syn2b-99999.ts, SOLO en la 99999 (el cliente lo trae ya abierto en ella y
// con «escribir»). Todo inventado (proveedor y cliente de prueba, 00000000T), con el MISMO código que usará la función:
//   1 · tres recibidas por mandarRecibida: normal al 21 %, intracomunitaria (TipoFactura 5, cuota autoliquidada, Total = base) y
//       sin I.V.A.; cada una se lee de vuelta y se compara (diferenciasDoc), con su PDF (uploadrecibida) y getfile después;
//   2 · la misma normal otra vez: debe salir «ya_estaba» (la clave de no duplicar: número de factura + N.I.F.);
//   3 · un alta con un Numero ya usado y otro número de factura, por el cliente a pelo: ¿ERP10 la rechaza, la pisa o la duplica?
//   4 · PUT de la recibida normal (+1,00 € de base) con cuerpoCambio, leída de vuelta, y su PDF después;
//   5 · una emitida SIN retención (mandarUna, con PDF) y su cambio con cambiarEmitida A CON retención (el caso de la 668), leída de
//       vuelta, y getfile de su PDF después.

import type { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { mandarUna } from '../../../supabase/functions/_shared/erp10LibroApi.ts'
import { emitidaDeLeida } from '../../../supabase/functions/_shared/erp10LibroApi.ts'
import type { LeidaLibro } from '../../../supabase/functions/_shared/erp10LibroIngresos.ts'
import { cuerpoRecibida, diferenciasDoc, mandarRecibida, type RecibidaLibro } from '../../../supabase/functions/_shared/erp10RecibidaApi.ts'
import { cuerpoEmitida, type EmitidaEstimacion } from '../../../supabase/functions/_shared/erp10Estimacion.ts'

type Ayudas = { empresa: number; sal: (k: string, v: number | boolean) => void; volcar: (pre: string, f: Record<string, unknown>) => void; paisFr: string | null }

/** Un PDF mínimo válido (una página en blanco), inventado. */
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

/** SYN3 · El PUT, medido y apagado (no cambia nada en ERP10). */
const PROBAR_PUT = false

/** SYN2b · Las altas de recibidas (1 a 4b), medidas el 18/12 (run 50263634388, todo bien). Apagadas para no llenar la 99999. */
const PROBAR_ALTAS = false

export async function escritura(erp10: ClienteErp10, o: Ayudas): Promise<boolean> {
  const { sal } = o
  let bien = true
  const hoy = new Date().toISOString().slice(0, 10)
  const ej = Number(hoy.slice(0, 4))
  const ACT = 1
  const sello = hoy.replaceAll('-', '').slice(2) + String(Date.now()).slice(-4)
  const motivoHttp = (pre: string, m?: string) => { if (!m) return; sal(`${pre}.con_motivo`, m.length); const h = /\((\d{3})\)|contesta (\d{3})/.exec(m); if (h) sal(`${pre}.http`, Number(h[1] ?? h[2])); for (const c of ['Base1', 'Cuota1', 'Total', 'TotalBases', 'TotalCuota', 'TipoFactura', 'Clave340', 'Fecha', 'GrupoGastos', 'CuotaRetencion', 'BaseRetencion', 'NumeroFactura', 'CifProveedor']) if (m.includes(c)) sal(`${pre}.difiere.${c.toLowerCase()}`, 1) }

  /** Lo que contesta ERP10 a un PUT: su tipo y, si es un objeto, sus campos con valor. */
  const respuesta = (pre: string, j: unknown) => {
    sal(`${pre}.tipo.${j === null ? 'null' : Array.isArray(j) ? 'lista' : typeof j}`, 1)
    if (typeof j === 'boolean' || typeof j === 'number') sal(`${pre}.valor`, Number(j))
    if (typeof j === 'string') sal(`${pre}.largo`, j.length)
    const x = Array.isArray(j) ? j[0] : j
    if (x && typeof x === 'object') o.volcar(pre, x as Record<string, unknown>)
    const ms = (x as { ModelState?: unknown; modelState?: unknown } | null)?.ModelState ?? (x as { modelState?: unknown } | null)?.modelState
    if (ms && typeof ms === 'object') for (const k of Object.keys(ms)) sal(`${pre}.ms.${k.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24)}`, 1)
  }
  /** Un PUT y su lectura de vuelta: ¿cambió el Total al que se mandó? */
  const variante = async (pre: string, libro: 'emitida' | 'recibida', cuerpo: Record<string, unknown>, leer: () => Promise<Record<string, unknown> | undefined>) => {
    try {
      const s = await erp10.cambiarEstimacion(libro, cuerpo)
      sal(`${pre}.http`, s.status); respuesta(`${pre}.resp`, s.json)
      const v = await leer()
      sal(`${pre}.total_mandado`, Number(cuerpo.Total) * 100); sal(`${pre}.total_leido`, Number(v?.Total ?? 0) * 100)
      sal(`${pre}.cambio`, !!v && Math.round(Number(v.Total) * 100) === Math.round(Number(cuerpo.Total) * 100))
    } catch (err) { sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st) }
  }

  // ── 1 · Tres recibidas ──────────────────────────────────────────────────────────────────────────────────────────
  const max = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, top: 1 })
  let siguiente = Math.max(0, ...max.map((f) => Number(f.Numero) || 0)) + 1
  sal('r.max_antes', siguiente - 1)
  const rec = (n: string, x: Partial<RecibidaLibro>): RecibidaLibro => ({
    id: `prueba-${n}`, numeroLibro: siguiente++, fecha: hoy, proveedor: { nombre: 'PROVEEDOR DE PRUEBA SUMIED', nif: '00000000T' }, numeroFactura: `SYN2B-${sello}-${n}`,
    grupo: '03', concepto: 'Prueba de Sumied (SYN2b)', tramos: [], retencion: null, tipo: 1, ...x,
  })
  // ── 0 · 18/12 · Números de factura de más de 20 letras (la de Glovo de noviembre tiene 26): ¿ERP10 la rechaza, la corta o la
  // guarda entera? Por el cliente a pelo (mandarRecibida la para antes por su «pasa de 20 letras»), y leída de vuelta.
  for (const largo of [21, 26]) {
    const nf = `ES${sello}-`.padEnd(largo, '7')
    const r = rec(`L${largo}`, { tramos: [{ pct: 21, base: 100, cuota: 21 }], numeroFactura: nf })
    try {
      await erp10.altaRecibidaEstimacion(cuerpoRecibida(r, { empresa: o.empresa, actividad: ACT, numero: r.numeroLibro }))
      sal(`l${largo}.aceptada`, 1)
    } catch (err) {
      sal(`l${largo}.rechazada`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`l${largo}.http`, st)
    }
    const v = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numero: r.numeroLibro, top: 5 })
    sal(`l${largo}.filas`, v.length)
    if (v[0]) {
      const leido = String(v[0].NumeroFactura ?? '').trim()
      sal(`l${largo}.largo_leido`, leido.length); sal(`l${largo}.entero`, leido === nf)
      sal(`l${largo}.primeras20`, leido === nf.slice(0, 20)); sal(`l${largo}.ultimas20`, leido === nf.slice(-20))
      const d = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: nf, nif: r.proveedor.nif, top: 5 })
      sal(`l${largo}.busca_entero`, d.length)
      const d20 = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: leido, nif: r.proveedor.nif, top: 5 })
      sal(`l${largo}.busca_leido`, d20.length)
    }
  }
  if (!PROBAR_ALTAS) return bien

  const normal = rec('N', { tramos: [{ pct: 21, base: 10000, cuota: 2100 }] })
  const intra = rec('I', { proveedor: { nombre: 'PROVEEDOR UE DE PRUEBA', nif: 'FR00000000000' }, tramos: [{ pct: 21, base: 10000, cuota: 2100 }], tipo: 5, pais: o.paisFr })
  const sinIva = rec('S', { tramos: [{ pct: 0, base: 5500, cuota: 0 }] })
  const filas: Record<string, Record<string, unknown>> = {}
  for (const [nombre, r] of [['normal', normal], ['intra', intra], ['sin_iva', sinIva]] as const) {
    const m = await mandarRecibida(erp10, r, { actividad: ACT, empresa: o.empresa, pdf: async () => PDF, pausaMs: 1000 })
    sal(`${nombre}.escrita`, m.r.estado === 'escrita'); sal(`${nombre}.entro`, m.entro)
    if (m.r.pdf) sal(`${nombre}.pdf_subido`, m.r.pdf === 'subido')
    if (m.r.estado !== 'escrita') { bien = false; motivoHttp(nombre, m.r.motivo) }
    if (m.fila) { filas[nombre] = m.fila; o.volcar(`${nombre}.leida`, m.fila) }
    const g = await erp10.pdfRecibidaEstimacion(ej, ACT, r.numeroLibro, o.empresa); sal(`${nombre}.getfile.http`, g.status); sal(`${nombre}.getfile.grande`, g.bytes > 100)
  }

  // ── 2 · La misma otra vez: no se duplica ─────────────────────────────────────────────────────────────────────────
  const otra = await mandarRecibida(erp10, { ...normal, numeroLibro: siguiente }, { actividad: ACT, empresa: o.empresa, pdf: async () => null })
  sal('repetida.ya_estaba', otra.r.estado === 'ya_estaba'); sal('repetida.mismo_numero', otra.r.numeroErp10 === normal.numeroLibro)
  if (otra.r.estado !== 'ya_estaba') bien = false

  // ── 3 · Un alta con un Numero ya usado (por el cliente a pelo) ──────────────────────────────────────────────────
  try {
    const pisa = cuerpoRecibida({ ...sinIva, numeroFactura: `SYN2B-${sello}-P` }, { empresa: o.empresa, actividad: ACT, numero: sinIva.numeroLibro })
    await erp10.altaRecibidaEstimacion(pisa)
    sal('numero_usado.aceptada', 1)
  } catch (err) {
    sal('numero_usado.rechazada', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('numero_usado.http', st)
  }
  const conEse = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numero: sinIva.numeroLibro, top: 5 })
  sal('numero_usado.filas', conEse.length)
  sal('numero_usado.sigue_la_primera', conEse.some((f) => String(f.NumeroFactura).trim() === sinIva.numeroFactura))
  sal('numero_usado.esta_la_nueva', conEse.some((f) => String(f.NumeroFactura).trim() === `SYN2B-${sello}-P`))

  // ── 4 · PUT de la recibida normal (+1,00 € de base) ─────────────────────────────────────────────────────────────
  // Medido el 18/12: contesta 200 y no cambia nada (con solo la clave y los importes, 400). Apagado, como el de la emitida.
  if (PROBAR_PUT && filas.normal) {
    const cambiada: RecibidaLibro = { ...normal, tramos: [{ pct: 21, base: 10100, cuota: 2121 }] }
    const nuevo = cuerpoRecibida(cambiada, { empresa: o.empresa, actividad: ACT, numero: normal.numeroLibro })
    const s = await erp10.cambiarEstimacion('recibida', cuerpoCambio(filas.normal, nuevo))
    sal('put_recibida.http', s.status); respuesta('put_recibida.resp', s.json)
    const v = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numero: normal.numeroLibro, top: 5 })
    sal('put_recibida.filas', v.length)
    const dif = v[0] ? diferenciasDoc(nuevo, v[0]) : ['no']
    sal('put_recibida.cuadra', dif.length === 0); if (dif.length) { bien = false; motivoHttp('put_recibida', dif.join(',')) }
    const g = await erp10.pdfRecibidaEstimacion(ej, ACT, normal.numeroLibro, o.empresa); sal('put_recibida.getfile.http', g.status); sal('put_recibida.getfile.grande', g.bytes > 100)
    // Variantes, por si ERP10 no cambia con la fila entera: B · solo la clave y los importes; C · el cuerpo del alta, sin la fila.
    const clave = { Ejercicio: ej, Empresa: o.empresa, Actividad: ACT, Numero: normal.numeroLibro }
    const b = { ...clave, Base1: 102, Iva1: 21, Cuota1: 21.42, ImporteGasto1: 102, TotalBases: 102, TotalCuota: 21.42, Total: 123.42 }
    await variante('put_recibida.b', 'recibida', b, async () => (await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numero: normal.numeroLibro, top: 1 }))[0])
    const c = cuerpoRecibida({ ...normal, tramos: [{ pct: 21, base: 10300, cuota: 2163 }] }, { empresa: o.empresa, actividad: ACT, numero: normal.numeroLibro })
    await variante('put_recibida.c', 'recibida', c, async () => (await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numero: normal.numeroLibro, top: 1 }))[0])
  }

  // ── 4b · Otra intracomunitaria del mismo N.I.F.: copia el código de proveedor y el país de la anterior ─────────────
  const intra2 = rec('I2', { proveedor: intra.proveedor, tramos: [{ pct: 21, base: 2000, cuota: 420 }], tipo: 5, pais: null })
  const m2 = await mandarRecibida(erp10, intra2, { actividad: ACT, empresa: o.empresa, pdf: async () => null })
  sal('intra2.escrita', m2.r.estado === 'escrita'); if (m2.r.estado !== 'escrita') { bien = false; motivoHttp('intra2', m2.r.motivo) }
  if (m2.fila && filas.intra) {
    sal('intra2.mismo_pais', String(m2.fila.Pais ?? '').trim() !== '' && String(m2.fila.Pais).trim() === String(filas.intra.Pais ?? '').trim())
    sal('intra2.mismo_codigo', Number(m2.fila.CodigoProveedor ?? 0) === Number(filas.intra.CodigoProveedor ?? 0))
    sal('intra2.codigo', Number(m2.fila.CodigoProveedor ?? 0))
  }

  // ── 5 · Una emitida sin retención y su cambio a con retención (el caso de la 668) ──────────────────────────────
  // Medido el 18/12 (runs 50261515497 y 50261857917): el PUT contesta 200 y no cambia nada. Se deja apagado para no llenar la 99999.
  if (!PROBAR_PUT) return bien
  const leida = (x: Partial<LeidaLibro>): LeidaLibro => ({
    id: 'prueba-e', entryId: null, serie: '1', numero: `SYN3-${sello}`, fecha: hoy, nif: '00000000T', nombre: 'CLIENTE DE PRUEBA SUMIED', grupo: '01',
    iva: [{ pct: 21, base: 5000, cuota: 1050 }], retencion: null, base: 5000, cuotas: 1050, total: 6050, descripcion: 'Prueba de Sumied (SYN3)', pdf: 'x', ...x,
  })
  const sinRet = leida({})
  const m = await mandarUna(erp10, sinRet, { actividad: ACT, empresa: o.empresa, pdf: async () => PDF, pausaMs: 1000 })
  sal('emitida.escrita', m.r.estado === 'escrita'); if (m.r.pdf) sal('emitida.pdf_subido', m.r.pdf === 'subido')
  if (m.r.estado !== 'escrita' || !m.r.numeroErp10) { bien = false; motivoHttp('emitida', m.r.motivo); return bien }
  const conRet = leida({ retencion: { base: 5000, pct: 15, cuota: 750 }, total: 5300 })
  const c = await cambiarEmitida(erp10, emitidaDeLeida(conRet, ACT), { actividad: ACT, empresa: o.empresa, numeroErp10: m.r.numeroErp10 })
  sal(`put_emitida.${c.estado}`, 1); for (const a of c.antes ?? []) sal(`put_emitida.antes.${a.toLowerCase()}`, 1)
  if (c.estado !== 'cambiada') { bien = false; motivoHttp('put_emitida', c.motivo) }
  if (c.fila) o.volcar('put_emitida.leida', c.fila)
  const g = await erp10.pdfEmitidaEstimacion(ej, ACT, m.r.numeroErp10); sal('put_emitida.getfile.http', g.status); sal('put_emitida.getfile.grande', g.bytes > 100)
  const leerE = async () => (await erp10.emitidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: sinRet.numero, top: 1 }))[0]
  const claveE = { Ejercicio: ej, Empresa: o.empresa, Actividad: ACT, Numero: m.r.numeroErp10 }
  await variante('put_emitida.b', 'emitida', { ...claveE, TipoRetencion: 1, BaseRetencion: 50, PorcentajeRetencion: 15, CuotaRetencion: 7.5, Total: 53 }, leerE)
  await variante('put_emitida.c', 'emitida', cuerpoEmitida(emitidaDeLeida(leida({ retencion: { base: 5000, pct: 15, cuota: 750 }, total: 5300 }), ACT), { empresa: o.empresa, numero: m.r.numeroErp10 }), leerE)
  // D · la fila entera sin la fecha de introducción; E · solo el concepto cambiado (¿cambia algo un PUT?); lectura por la ruta de una.
  const filaE = await leerE()
  if (filaE) {
    const sinIntro = { ...cuerpoCambio(filaE, cuerpoEmitida(emitidaDeLeida(leida({ retencion: { base: 5000, pct: 15, cuota: 750 }, total: 5300 }), ACT), { empresa: o.empresa, numero: m.r.numeroErp10 })) }
    delete sinIntro.FechaIntroduccionFactura
    await variante('put_emitida.d', 'emitida', sinIntro, leerE)
    const e2 = { ...filaE, ConceptoIngreso: 'Prueba SYN3 cambiada' }
    const s2 = await erp10.cambiarEstimacion('emitida', e2); sal('put_emitida.e.http', s2.status)
    await new Promise((r) => setTimeout(r, 4000))
    const una = await erp10.get<Record<string, unknown>>(`/api/facturasestimaciones/emitida/${ej}/${m.r.numeroErp10}/${ACT}`)
    sal('put_emitida.e.una.http', una.status)
    const u = (Array.isArray(una.json) ? una.json[0] : una.json) as Record<string, unknown> | null
    sal('put_emitida.e.concepto_cambiado', String(u?.ConceptoIngreso ?? '').startsWith('Prueba SYN3 cambiada'))
    sal('put_emitida.e.total_una', Number(u?.Total ?? 0) * 100)
    const l2 = await leerE(); sal('put_emitida.e.concepto_cambiado_lista', String(l2?.ConceptoIngreso ?? '').startsWith('Prueba SYN3 cambiada'))
    if (u) for (const k of Object.keys(u).filter((k) => /^id$|guid|clave|codigo|registro/i.test(k))) sal(`put_emitida.e.una.campo.${k.toLowerCase()}`, 1)
  }
  // F · una emitida SIN PDF y su PUT (¿el PDF bloquea el cambio?)
  const sinPdf = leida({ numero: `SYN3-${sello}-F` })
  const mf = await mandarUna(erp10, { ...sinPdf, pdf: null }, { actividad: ACT, empresa: o.empresa, pdf: async () => null })
  if (mf.r.numeroErp10) {
    const lf = async () => (await erp10.emitidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: sinPdf.numero, top: 1 }))[0]
    const ff = await lf()
    if (ff) await variante('put_emitida.f', 'emitida', cuerpoCambio(ff, cuerpoEmitida(emitidaDeLeida({ ...sinPdf, retencion: { base: 5000, pct: 15, cuota: 750 }, total: 5300 }, ACT), { empresa: o.empresa, numero: mf.r.numeroErp10 })), lf)
  }
  // Y otra vez: ya está igual, no escribe.
  const c2 = await cambiarEmitida(erp10, emitidaDeLeida(conRet, ACT), { actividad: ACT, empresa: o.empresa, numeroErp10: m.r.numeroErp10 })
  sal(`put_emitida.segunda.${c2.estado}`, 1)
  return bien
}

// ── SYN3 · Cambiar lo que ya está en ERP10 ─────────────────────────────────────────────────────────────────────────────

/** Los campos de importes, tramos y retención que un cambio reescribe enteros (los que no lleve el cuerpo nuevo van a cero). */
const REESCRIBE = [
  ...[1, 2, 3, 4].flatMap((i) => [`Base${i}`, `Iva${i}`, `Cuota${i}`, `BaseRecargo${i}`, `PorcentajeRecargo${i}`, `CuotaRecargo${i}`]),
  ...[1, 2, 3, 4, 5].flatMap((i) => [`ImporteIngreso${i}`, `ImporteGasto${i}`]),
  'BaseRetencion', 'PorcentajeRetencion', 'CuotaRetencion', 'TipoRetencion', 'Total', 'TotalBases', 'TotalCuota', 'RecargoEquivalencia',
]

/**
 * El cuerpo del PUT: la fila que ERP10 tiene AHORA, con los importes a cero, y encima lo que manda Sumied. Así se conserva lo que
 * ERP10 o el despacho pusieron allí y Sumied no lleva (el código de cliente, el país, la fecha de introducción), y lo que ya no
 * lleva el documento (una retención, un segundo tramo) no se queda colgado. La clave (Ejercicio, Actividad, Numero) es la de ERP10.
 */
function cuerpoCambio(actual: Record<string, unknown>, nuevo: Record<string, unknown>): Record<string, unknown> {
  const c: Record<string, unknown> = { ...actual }
  for (const k of REESCRIBE) if (k in c) c[k] = typeof c[k] === 'boolean' ? false : 0
  Object.assign(c, nuevo)
  for (const k of ['Ejercicio', 'Actividad', 'Numero', 'Empresa'] as const) if (actual[k] != null) c[k] = actual[k]
  // La fecha en que se metió en ERP10 es de ERP10: no la mueve un cambio.
  if (actual.FechaIntroduccionFactura != null) c.FechaIntroduccionFactura = actual.FechaIntroduccionFactura
  return c
}

type ResultadoCambio = { numero: string; estado: 'cambiada' | 'ya_igual' | 'no_esta' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; antes?: string[]; motivo?: string; fila?: Record<string, unknown> }

/**
 * SYN3 · Pone en ERP10 una emitida de Sumied que ya salió (por su Numero de ERP10): lee la de ERP10, y si difiere, PUT con
 * cuerpoCambio y la lee de vuelta. Nunca da de alta: si ERP10 no la tiene, 'no_esta'.
 */
async function cambiarEmitida(
  erp10: Pick<ClienteErp10, 'emitidasEstimacion' | 'cambiarEstimacion'>,
  x: EmitidaEstimacion, o: { actividad: number; empresa: number; numeroErp10: number },
): Promise<ResultadoCambio> {
  const ejercicio = Number(x.fecha.slice(0, 4))
  try {
    const ya = (await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 2 })).filter((f) => Number(f.Numero) === o.numeroErp10)
    if (!ya.length) return { numero: x.numero, estado: 'no_esta', motivo: `ERP10 no tiene la ${x.numero} con el número ${o.numeroErp10}.` }
    const nuevo = cuerpoEmitida({ ...x, actividad: o.actividad }, { empresa: o.empresa, numero: o.numeroErp10 })
    const antes = diferenciasDoc(nuevo, ya[0])
    if (!antes.length) return { numero: x.numero, estado: 'ya_igual', numeroErp10: o.numeroErp10 }
    const s = await erp10.cambiarEstimacion('emitida', cuerpoCambio(ya[0], nuevo))
    if (s.status !== 200) return { numero: x.numero, estado: 'no_pudo', numeroErp10: o.numeroErp10, antes, motivo: `ERP10 no ha admitido el cambio (${s.status}): ${s.motivo ?? ''}`.trim() }
    const vuelta = (await erp10.emitidasEstimacion({ ejercicio, actividad: o.actividad, numeroFactura: x.numero, top: 2 })).filter((f) => Number(f.Numero) === o.numeroErp10)
    const dif = vuelta.length ? diferenciasDoc(nuevo, vuelta[0]) : ['no se lee de vuelta']
    return { numero: x.numero, estado: dif.length ? 'no_cuadra' : 'cambiada', numeroErp10: o.numeroErp10, antes, fila: vuelta[0], ...(dif.length ? { motivo: `ERP10 guarda distinto: ${dif.join(', ')}` } : {}) }
  } catch (err) {
    return { numero: x.numero, estado: 'no_pudo', motivo: err instanceof Error ? err.message : String(err) }
  }
}
