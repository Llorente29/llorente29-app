// supabase/functions/_shared/erp10OtrosBienesLeer.ts
//
// API3 (19/12) · Lo que de «otros» y de «bienes» está en Sumied y NO en ERP10, leído de la base para mandarlo por la API
// (erp10OtrosBienesApi.ts).
//   · Otro movimiento «por salir»: nacido en Sumied, del mes pedido, sin vínculo con ERP10 (conta_erp10_vinculo, clases otro_*) ni
//     traído de ERP10 (conta_estimacion_erp10), con UNA sola línea (ERP10 lleva un grupo por apunte) y con su actividad con número de ERP10.
//   · Bien «por salir»: ficha de Sumied (origen = 'sumied'), con su actividad con número de ERP10. Si ya está en ERP10 lo dice la
//     lectura de ERP10 al mandarlo (su código); aquí no hay vínculo propio.

import { todas, txt, type Fila } from './erp10LibroLeer.ts'
import { OTRO_INGRESO_POR_API, PORQUE_INGRESO, type BienLibro, type OtroLibro } from './erp10OtrosBienesApi.ts'

export type OtroPorSalir = OtroLibro & { actividadErp10: number | null }
export type BienPorSalir = BienLibro & { actividadErp10: number | null }
export type NoSale = { id: string; numero: string; porque: string }

const c = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const fin = (mes: string) => { const d = new Date(`${mes}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }

// deno-lint-ignore no-explicit-any
export async function otrosPorSalir(srv: any, accountId: string, companyId: string, mes: string): Promise<{ lista: OtroPorSalir[]; noSalen: NoSale[] }> {
  const q = (t: string) => srv.from(t)
  const movs = await todas((a, b) => q('conta_otro_movimiento').select('id, tipo, numero, fecha, actividad_id, tercero_nombre, tercero_nif').eq('account_id', accountId).eq('company_id', companyId).gte('fecha', mes).lte('fecha', fin(mes)).order('id').range(a, b), 'los otros movimientos del mes')
  if (!movs.length) return { lista: [], noSalen: [] }
  const [traidos, salidos] = await Promise.all([
    todas((a, b) => q('conta_estimacion_erp10').select('documento_id').eq('account_id', accountId).eq('company_id', companyId).in('tipo', ['otro_gasto', 'otro_ingreso']).order('id').range(a, b), 'lo traído de ERP10'),
    todas((a, b) => q('conta_erp10_vinculo').select('doc_id').eq('account_id', accountId).eq('company_id', companyId).eq('modo', 'estimacion').in('clase', ['otro_gasto', 'otro_ingreso']).order('id').range(a, b), 'lo que ya salió'),
  ])
  const fuera = new Set([...traidos.map((r) => String(r.documento_id)), ...salidos.map((r) => String(r.doc_id))])
  const pend = movs.filter((m) => !fuera.has(String(m.id)))
  if (!pend.length) return { lista: [], noSalen: [] }
  const ids = pend.map((m) => String(m.id))
  const actIds = [...new Set(pend.map((m) => m.actividad_id).filter(Boolean).map(String))]
  const [lineas, acts] = await Promise.all([
    todas((a, b) => q('conta_otro_movimiento_linea').select('id, movimiento_id, posicion, grupo, concepto, importe').eq('account_id', accountId).in('movimiento_id', ids).order('id').range(a, b), 'las líneas'),
    actIds.length ? todas((a, b) => q('company_activity').select('id, erp10_number').eq('company_id', companyId).in('id', actIds).order('id').range(a, b), 'las actividades') : Promise.resolve([] as Fila[]),
  ])
  const act = new Map(acts.map((x) => [String(x.id), x.erp10_number == null ? null : Number(x.erp10_number)]))
  const lista: OtroPorSalir[] = []
  const noSalen: NoSale[] = []
  for (const m of pend.sort((a, b) => String(a.tipo).localeCompare(String(b.tipo)) || Number(a.numero) - Number(b.numero))) {
    const ls = lineas.filter((l) => String(l.movimiento_id) === String(m.id))
    const etiqueta = `${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} ${m.numero}`
    if (ls.length !== 1) { noSalen.push({ id: String(m.id), numero: etiqueta, porque: ls.length ? `Lleva ${ls.length} líneas y ERP10 lleva un grupo por apunte: se da de alta a mano.` : 'No lleva ninguna línea.' }); continue }
    if (m.tipo === 'ingreso' && !OTRO_INGRESO_POR_API) { noSalen.push({ id: String(m.id), numero: etiqueta, porque: PORQUE_INGRESO }); continue }
    const l = ls[0]
    lista.push({
      id: String(m.id), tipo: m.tipo, numeroLibro: Number(m.numero), fecha: String(m.fecha), grupo: String(l.grupo ?? ''), concepto: txt(l.concepto) ?? '',
      importe: c(l.importe), tercero: txt(m.tercero_nombre) || txt(m.tercero_nif) ? { nombre: txt(m.tercero_nombre) ?? '', nif: txt(m.tercero_nif) ?? '' } : null,
      actividadErp10: m.actividad_id ? act.get(String(m.actividad_id)) ?? null : null,
    })
  }
  return { lista, noSalen }
}

// deno-lint-ignore no-explicit-any
export async function bienesPorSalir(srv: any, accountId: string, companyId: string): Promise<{ lista: BienPorSalir[]; noSalen: NoSale[] }> {
  const q = (t: string) => srv.from(t)
  const bs = await todas((a, b) => q('conta_estimacion_bien').select('id, actividad_id, codigo, descripcion, proveedor_erp10, fecha_funcionamiento, fecha_compra, factura_compra, precio, valor_residual, porcentaje, inmaterial, fecha_baja, motivo_baja, importe_venta')
    .eq('account_id', accountId).eq('company_id', companyId).eq('origen', 'sumied').order('codigo').range(a, b), 'los bienes de inversión')
  if (!bs.length) return { lista: [], noSalen: [] }
  const actIds = [...new Set(bs.map((m) => m.actividad_id).filter(Boolean).map(String))]
  const acts = actIds.length ? await todas((a, b) => q('company_activity').select('id, erp10_number').eq('company_id', companyId).in('id', actIds).order('id').range(a, b), 'las actividades') : []
  const act = new Map(acts.map((x) => [String(x.id), x.erp10_number == null ? null : Number(x.erp10_number)]))
  const lista: BienPorSalir[] = bs.map((m) => ({
    id: String(m.id), codigo: Number(m.codigo), descripcion: String(m.descripcion ?? ''), proveedorErp10: m.proveedor_erp10 == null ? null : Number(m.proveedor_erp10),
    fechaFuncionamiento: String(m.fecha_funcionamiento), fechaCompra: m.fecha_compra ? String(m.fecha_compra) : null, facturaCompra: txt(m.factura_compra),
    precio: c(m.precio), valorResidual: c(m.valor_residual), porcentaje: m.porcentaje == null ? null : Number(m.porcentaje), inmaterial: m.inmaterial === true,
    fechaBaja: m.fecha_baja ? String(m.fecha_baja) : null, motivoBaja: m.motivo_baja === 'venta' || m.motivo_baja === 'baja' ? m.motivo_baja : null,
    importeVenta: m.importe_venta == null ? null : c(m.importe_venta), actividadErp10: m.actividad_id ? act.get(String(m.actividad_id)) ?? null : null,
  }))
  return { lista, noSalen: [] }
}
