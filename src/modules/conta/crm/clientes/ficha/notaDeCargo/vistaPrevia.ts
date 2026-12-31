// src/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia.ts
//
// NC1 · LA VISTA PREVIA de la nota de cargo de un cliente cuando el mes aún no está preparado. NO calcula nada: junta
// las MISMAS piezas que `calcular()` de la edge function `conta-cobro` (supabase/functions/conta-cobro/index.ts), con las
// mismas entradas, para un solo cliente:
//   · catalogoYAsignaciones (_shared/cobro/datos.ts) con los sueltos, como el servidor;
//   · lo que GoCardless le cobra en el mes, si no hay nota del mes anterior (gocardlessEnElMes);
//   · prepararRecibo (_shared/cobro/recibo.ts), el núcleo del recibo;
//   · el mandato que cobra (mandatoParaCobrar) y la factura (facturaDelRecibo), que da base, IVA, retención y total.
// Puro: sin base, sin red y sin guardar nada. Que da exactamente lo mismo que el servidor lo prueba
// tests/unit/modules/conta/crm/notaDeCargo/vistaPrevia.test.ts contra el `calcular()` de verdad (regla 31), no contra
// una copia.
import { catalogoYAsignaciones } from '../../../../../../../supabase/functions/_shared/cobro/datos'
import { claveDelRecibo, mesAnterior, prepararRecibo, type ReciboAnterior } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import { facturaDelRecibo, type FacturaDelRecibo, type Fiscal } from '../../../../../../../supabase/functions/_shared/cobro/factura'
import { gocardlessEnElMes, gocardlessLoCobra, mandatoParaCobrar, type SuscripcionGuardada } from '../../../../../../../supabase/functions/_shared/cobro/gocardless'
import type { LineaDeRecibo, Cambio } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import type { Mes } from '../../../../../../../supabase/functions/_shared/tarifa/precio'
import type { Situacion } from '../../../../../../../supabase/functions/_shared/tarifa/lista'

type Fila = Record<string, unknown>
const filas = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])

/** Lo que devuelve conta_pantalla_clientes (lo mismo que lee el servidor con la persona) y lo fiscal del cobro (conta_fiscal_del_cobro). */
export interface PantallaDelCobro {
  clientes: Fila[]; servicios: Fila[]; precios: Fila[]; asignaciones: Fila[]; niveles: Fila[]; paquetes: Fila[]
  lineasDePaquete: Fila[]; ajustes: Fila[]; fiscal?: unknown
}

/** El recibo calculado, con la forma de la fila que `calcular()` manda a guardar (conta_cobro_guardar). */
export interface ReciboCalculado {
  clave: string
  party_id: string
  lineas: LineaDeRecibo[]
  total_cent: number
  anterior_cent: number | null
  anterior_de_gocardless: boolean
  cambios: Cambio[]
  pide_clic: string | null
  parado: string[]
  factura: FacturaDelRecibo | null
  cobrar_cent: number | null
}

export type VistaPrevia =
  | { hay: true; recibo: ReciboCalculado }
  /** Sin nota: el porqué del núcleo y, si el servidor lo apuntaría en «No entran», ese texto. */
  | { hay: false; porque: string; noEntra: { porque: string; boton: string } | null }

/** Los ajustes del cobro de una empresa (conta_gestoria_ajustes), con los de siempre donde no hay nada, como _conta_cobro_ajustes. */
export function fiscalDeLosAjustes(a: { precios_con_iva?: boolean | null; iva_pct?: number | string | null; retencion_pct?: number | string | null } | null): Fiscal {
  return { ivaPct: Number(a?.iva_pct ?? 21), retencionPct: Number(a?.retencion_pct ?? 0), preciosConIva: a?.precios_con_iva !== false }
}

/** La nota de cargo de un cliente con una empresa en un mes, como la prepararía `conta-cobro`, sin guardarla. */
export function vistaPrevia(p: PantallaDelCobro, empresa: string, partyId: string, mes: Mes, anterior: ReciboAnterior | null,
  suscripciones: SuscripcionGuardada[], fiscal: Fiscal, conSueltos = true): VistaPrevia {
  const c = filas(p.clientes).find((x) => x.empresa_id === empresa && String(x.cliente_id) === partyId)
  if (!c) return { hay: false, porque: 'No es cliente de esta empresa en Sumied', noEntra: null }
  if (c.forma_de_cobro !== 'gocardless' && !c.cliente_en_gocardless) return { hay: false, porque: 'No paga por domiciliación: no lleva nota de cargo', noEntra: null }
  const { catalogo, asignaciones } = catalogoYAsignaciones({
    servicios: filas(p.servicios), precios: filas(p.precios), asignaciones: filas(p.asignaciones), niveles: filas(p.niveles),
    paquetes: filas(p.paquetes), lineasDePaquete: filas(p.lineasDePaquete), ajustes: filas(p.ajustes).filter((a) => a.company_id === empresa),
    fiscal: p.fiscal,
  }, { conSueltos })
  const alMesGc = c.cliente_en_gocardless ? gocardlessEnElMes(suscripciones, mes) : null
  const ant: ReciboAnterior | null = anterior ?? (alMesGc ? { mes: mesAnterior(mes), totalCent: alMesGc, lineas: [], deGoCardless: true } : null)
  const loCobraGc = c.cliente_en_gocardless ? gocardlessLoCobra(suscripciones, mes) : false
  const r = prepararRecibo({ catalogo, asignaciones, clienteId: partyId, empresaId: empresa, mes, situacionElDia1: (c.situacion as Situacion) ?? null, anterior: ant, gocardlessLoCobra: loCobraGc })
  if (!r.hay) {
    const sinCuota = r.porque.startsWith('No tiene nada que cobrar')
    const entra = !!anterior || !!alMesGc || sinCuota
    return { hay: false, porque: r.porque, noEntra: entra ? { porque: sinCuota ? 'Activa en el CRM, pero sin cuota en Sumied.' : `${r.porque}.`, boton: sinCuota ? 'Ponerle la cuota' : 'Ver la ficha' } : null }
  }
  const recibo = r.recibo
  const mandato = mandatoParaCobrar((c.mandato as string | null) ?? null)
  if (!mandato.vale) recibo.parado.push(mandato.porque)
  let factura: FacturaDelRecibo | null = null
  let cobrar: number | null = null
  if (!recibo.parado.length) {
    try { factura = facturaDelRecibo(recibo, fiscal); cobrar = factura.totalCent } catch (e) { recibo.parado.push(e instanceof Error ? e.message : String(e)) }
  }
  return {
    hay: true,
    recibo: {
      clave: claveDelRecibo(empresa, partyId, mes), party_id: partyId, lineas: recibo.lineas, total_cent: recibo.totalCent,
      anterior_cent: recibo.anteriorCent, anterior_de_gocardless: !!ant?.deGoCardless, cambios: recibo.cambios, pide_clic: recibo.pideClic,
      parado: recibo.parado, factura, cobrar_cent: cobrar,
    },
  }
}
