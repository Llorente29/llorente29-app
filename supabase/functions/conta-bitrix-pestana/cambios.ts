// supabase/functions/conta-bitrix-pestana/cambios.ts
//
// BS1 · «Cambios de este cliente»: qué se ha cambiado en lo que se le cobra, quién, dónde (Bitrix o Sumied) y si ya está
// aprobado. Con las mismas palabras y el mismo filtro que `_conta_cobro_cambios` (PAP1): solo lo que lleva una persona; lo
// que Sumied lee solo de GoCardless no cuenta. Puro: sin red.

type Fila = Record<string, unknown>
const obj = (x: unknown): Fila => (x && typeof x === 'object' ? (x as Fila) : {})
const texto = (x: unknown) => (typeof x === 'string' ? x : '')

export interface CambioDelCliente { cuando: string; quien: string; que: string; donde: 'Bitrix' | 'Sumied'; aprobado: boolean }

const SIN_INTERES = ['updated_at', 'updated_by', 'updated_by_name', 'suscripcion_gc_id']
const sinRuido = (x: unknown) => JSON.stringify(Object.entries(obj(x)).filter(([k]) => !SIN_INTERES.includes(k)).sort(([a], [b]) => a.localeCompare(b)))

function queEs(g: Fila): string | null {
  const antes = obj(g.antes), despues = obj(g.despues)
  if (g.accion === 'cambio' && sinRuido(antes) === sinRuido(despues)) return null
  if (g.tabla === 'conta_tarifa') return 'Precio del cliente'
  if (g.tabla !== 'conta_linea') return null
  if (g.accion === 'alta') return 'Servicio nuevo'
  if (g.accion === 'borrado') return 'Servicio quitado'
  if (String(antes.importe_propio ?? '') !== String(despues.importe_propio ?? '')) return 'Precio de un servicio'
  if (String(antes.hasta ?? '') !== String(despues.hasta ?? '')) return 'Baja o alta de un servicio'
  return 'Cambio en un servicio'
}

export interface EntradaCambios {
  /** conta_gestoria_cambio de este cliente. */
  gestoria: readonly Fila[]
  /** conta_linea_precio_mes. */
  preciosPorMes: readonly Fila[]
  /** conta_cargo_extra sin anular. */
  extras: readonly Fila[]
  /** conta_bitrix_pestana_cambio: lo hecho desde la pestaña de Bitrix. */
  desdeBitrix: readonly Fila[]
  /** conta_cuota_aprobacion: la última de cada empresa que le cobra. */
  aprobaciones: readonly Fila[]
}

export const CUANTOS_CAMBIOS = 20
const queMes = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })

export function cambiosDelCliente(e: EntradaCambios): CambioDelCliente[] {
  // Aprobado: esa empresa ha aprobado, DESPUÉS del cambio, el mes desde el que vale (o uno posterior). Aprobar enero no
  // aprueba un precio que empieza en febrero.
  const aprobado = (empresa: string, t: number, desde: string) => e.aprobaciones.some((a) => texto(a.company_id) === empresa
    && Date.parse(texto(a.aprobada_at)) >= t && texto(a.mes) >= (desde || texto(queMes.format(t))).slice(0, 7))
  // Un cambio se hizo desde Bitrix si la pestaña apuntó uno de la misma persona en ese mismo momento (la misma transacción).
  const enBitrix = (quien: unknown, cuando: number) => e.desdeBitrix.some((b) => b.hecho_por === quien && Math.abs(Date.parse(texto(b.hecho_at)) - cuando) < 5000)
  const uno = (cuando: unknown, quien: unknown, nombre: unknown, que: string | null, empresa: unknown, desde: unknown): CambioDelCliente[] => {
    const t = Date.parse(texto(cuando))
    if (!que || !quien || !Number.isFinite(t)) return []
    return [{ cuando: texto(cuando), quien: texto(nombre) || 'Sin nombre apuntado', que, donde: enBitrix(quien, t) ? 'Bitrix' : 'Sumied', aprobado: aprobado(texto(empresa), t, texto(desde)) }]
  }
  return [
    ...e.gestoria.flatMap((g) => uno(g.cuando, g.quien, g.quien_name, queEs(g), obj(g.despues ?? g.antes).company_id, g.desde_mes)),
    ...e.preciosPorMes.flatMap((p) => uno(p.created_at, p.created_by, p.created_by_name, 'Precio por meses', p.company_id, p.desde)),
    ...e.extras.flatMap((x) => uno(x.creado_at, x.creado_por, x.creado_por_name, 'Cobro puntual', x.company_id, x.mes)),
  ].sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando)).slice(0, CUANTOS_CAMBIOS)
}
