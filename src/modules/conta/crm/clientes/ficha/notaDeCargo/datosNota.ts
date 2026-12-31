// src/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota.ts
//
// NC1 · Lo que lee la nota de cargo de la ficha. SOLO LECTURA: `select` con RLS y SIEMPRE con account_id (regla 9), y
// conta_pantalla_clientes / conta_fiscal_del_cobro, las mismas que lee la pantalla de Clientes (G04) y el servidor
// (`conta-cobro` · preparar). Nada se guarda: la vista previa se calcula en el navegador con el núcleo del servidor.
//
// Tablas y columnas, comprobadas contra supabase/migrations (regla 40; la lista está pegada en el PR):
//   conta_recibo            (account_id, company_id, party_id, mes, numero, estado, lineas, total_cent, cobrar_cent,
//                            anterior_cent, anterior_de_gocardless, factura, cambios, pide_clic, parado, cargo_el,
//                            motivo_devolucion, invoice_id, gc_cobro_id, preparado_at, emitida_at)  g05_cobro_base · g05_motivo_devuelto · c1_nota_de_cargo
//   conta_gestoria_ajustes  (account_id, company_id, precios_con_iva, iva_pct, retencion_pct, dia_aviso, dia_cargo)  g04_tarifa_y_clientes · g05_cobro_base
//   conta_cobro_dia_cargo   (account_id, company_id, party_id, dia)                          c3_cobro_real
//   conta_cobro_mes         (account_id, company_id, mes, aviso_el, cargo_el)                g05_cobro_base
//   conta_gc_suscripcion    (account_id, company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado,
//                            inicio, proximo_cobro_fecha)                                    g01_clientes_cuotas
//   conta_cobro_cliente     (account_id, company_id, party_id, gc_cliente_id)                g01_clientes_cuotas
//   conta_gc_cobro_otra_via (account_id, company_id, gc_id)                             g04_tarifa_y_clientes
//   conta_linea             (account_id, party_id, id, tipo)                                 (ya leída así en datosCobrosFicha.ts)
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { leerClientes, type DatosClientes } from '@/modules/conta/gestoria/g04/datos'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { mesAnterior, mesSiguiente } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import type { Fiscal } from '../../../../../../../supabase/functions/_shared/cobro/factura'
import { vistaPrevia, fiscalDeLosAjustes } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import {
  anteriorDe, avisosDelCobro, cifraPaga, cifraProximo, fechaDelDia, mesDelProximoCobro, proximoCobro, suscripcionesGuardadas,
  type AvisoNota, type NotaGuardada, type ProximoCobro, type SuscripcionViva,
} from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'

type Fila = Record<string, unknown>
const ok = <T,>(r: { data: unknown; error: { message: string } | null }, que: string): T[] => {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error as never))
  return (r.data ?? []) as T[]
}

/** La pantalla de Clientes (G04), compartida con «Lo que paga» para no leerla dos veces al abrir la ficha. */
export const clavePantallaClientes = (cuenta: string) => ['crm', cuenta, 'g04-pantalla-clientes'] as const
export const leerPantallaCompartida = (qc: QueryClient, cuenta: string): Promise<DatosClientes> =>
  qc.fetchQuery({ queryKey: clavePantallaClientes(cuenta), queryFn: () => leerClientes(cuenta), staleTime: 60_000 })

const COLUMNAS_NOTA = 'company_id, mes, numero, estado, lineas, total_cent, cobrar_cent, anterior_cent, anterior_de_gocardless, factura, cambios, pide_clic, parado, cargo_el, motivo_devolucion, invoice_id, gc_cobro_id, preparado_at, emitida_at'

export interface NotaDeEmpresa { empresaId: string; empresa: string | null; proximo: ProximoCobro; avisos: AvisoNota[]; vivas: SuscripcionViva[]
  /** El IVA y la retención con los que cobra esa empresa: con ellos se calcula el «antes y después» de un cambio (cobrar/antesDespues.ts). */
  fiscal: Fiscal }
export interface DatosNota {
  /** Una por empresa que le cobra; la primera es la principal (la que tiene nota, si alguna la tiene). */
  porEmpresa: NotaDeEmpresa[]
  notas: NotaGuardada[]
  vivas: SuscripcionViva[]
  cifraPaga: ReturnType<typeof cifraPaga>
  cifraProximo: ReturnType<typeof cifraProximo> | null
  /** Los ids de las líneas sueltas, para decir el origen de cada línea. */
  sueltos: Set<string>
}

export async function leerNotaDeCargo(qc: QueryClient, cuenta: string, partyId: string, hoy: string, nombres: Map<string, string>): Promise<DatosNota> {
  const [pantalla, notasR, diaR, ccR, sueltosR] = await Promise.all([
    leerPantallaCompartida(qc, cuenta),
    tabla('conta_recibo').select(COLUMNAS_NOTA).eq('account_id', cuenta).eq('party_id', partyId).order('mes', { ascending: false }).limit(60),
    tabla('conta_cobro_dia_cargo').select('company_id, dia').eq('account_id', cuenta).eq('party_id', partyId).limit(20),
    tabla('conta_cobro_cliente').select('company_id, gc_cliente_id').eq('account_id', cuenta).eq('party_id', partyId).limit(50),
    tabla('conta_linea').select('id').eq('account_id', cuenta).eq('party_id', partyId).eq('tipo', 'suelto').limit(500),
  ])
  const notas = ok<NotaGuardada>(notasR, 'sus notas de cargo').map((n) => ({ ...n, total_cent: Number(n.total_cent), cobrar_cent: n.cobrar_cent === null ? null : Number(n.cobrar_cent) }))
  const dias = new Map(ok<{ company_id: string; dia: number }>(diaR, 'su día de cargo').map((d) => [d.company_id, Number(d.dia)]))
  const cc = ok<{ company_id: string; gc_cliente_id: string | null }>(ccR, 'cómo paga')
  const sueltos = new Set(ok<{ id: string }>(sueltosR, 'sus trabajos sueltos').map((x) => x.id))
  // Las empresas que le cobran: las de la pantalla de Clientes (lo que usa el servidor) y las de sus notas.
  const deLaPantalla = pantalla.clientes.filter((c) => String(c.cliente_id) === partyId && c.empresa_id)
  const empresas = [...new Set([...deLaPantalla.map((c) => String(c.empresa_id)), ...notas.map((n) => n.company_id)])]
  const gcs = [...new Set([...cc.map((x) => x.gc_cliente_id), ...deLaPantalla.map((c) => (c.cliente_en_gocardless ? String(c.cliente_en_gocardless) : null))].filter((x): x is string => !!x))]
  const hoyMes = hoy.slice(0, 7)
  // Las devueltas que se cobraron después por otra vía (transferencia o efectivo) ya no están sin cobrar.
  const cobrosDevueltos = [...new Set(notas.filter((n) => (n.estado === 'devuelto' || n.estado === 'retrocedido') && n.gc_cobro_id).map((n) => n.gc_cobro_id as string))]
  const [ajR, mesR, subR, ovR] = await Promise.all([
    empresas.length ? tabla('conta_gestoria_ajustes').select('company_id, precios_con_iva, iva_pct, retencion_pct, dia_aviso, dia_cargo').eq('account_id', cuenta).in('company_id', empresas).limit(50) : Promise.resolve({ data: [], error: null }),
    empresas.length ? tabla('conta_cobro_mes').select('company_id, mes, aviso_el, cargo_el').eq('account_id', cuenta).in('company_id', empresas).in('mes', [hoyMes, mesSiguiente(hoyMes)]).limit(50) : Promise.resolve({ data: [], error: null }),
    gcs.length ? tabla('conta_gc_suscripcion').select('company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado, inicio, proximo_cobro_fecha').eq('account_id', cuenta).in('gc_cliente_id', gcs).eq('estado', 'active').limit(200) : Promise.resolve({ data: [], error: null }),
    cobrosDevueltos.length ? tabla('conta_gc_cobro_otra_via').select('company_id, gc_id').eq('account_id', cuenta).in('gc_id', cobrosDevueltos).limit(200) : Promise.resolve({ data: [], error: null }),
  ])
  const ajustes = new Map(ok<Fila>(ajR, 'los ajustes del cobro').map((a) => [String(a.company_id), a]))
  const meses = ok<{ company_id: string; mes: string; aviso_el: string | null; cargo_el: string | null }>(mesR, 'el cobro del mes')
  const otraVia = new Set(ok<{ company_id: string; gc_id: string }>(ovR, 'lo cobrado por otra vía').map((x) => `${x.company_id}|${x.gc_id}`))
  const subs = ok<SuscripcionViva & { company_id: string; gc_cliente_id: string | null }>(subR, 'sus suscripciones de GoCardless')
  // GC1 · Como `conta-cobro`: una suscripción pausada por Sumied (C4) sigue siendo un cliente que GoCardless cobra. Solo para la vista previa.
  const pausadasPorSumied = await pausadasPorSumiedDe(cuenta, gcs)

  const porEmpresa: NotaDeEmpresa[] = empresas.map((empresaId) => {
    const aj = ajustes.get(empresaId) ?? null
    const fiscal = fiscalDeLosAjustes(aj as never)
    const diaCargo = dias.get(empresaId) ?? Number(aj?.dia_cargo ?? 4)
    const mes = mesDelProximoCobro(hoy, diaCargo)
    const delMes = meses.find((m) => m.company_id === empresaId && m.mes === mes)
    const avisoEl = delMes?.aviso_el ?? fechaDelDia(mes, Number(aj?.dia_aviso ?? 2))
    const notasEmp = notas.filter((n) => n.company_id === empresaId)
    const guardada = notasEmp.find((n) => n.mes === mes)
    const fila = deLaPantalla.find((c) => String(c.empresa_id) === empresaId)
    const gcCliente = fila?.cliente_en_gocardless ? String(fila.cliente_en_gocardless) : null
    // La vista previa usa lo mismo que `conta-cobro`: las activas de su cliente de GoCardless en esa empresa.
    const vivas = subs.filter((s) => s.company_id === empresaId)
    const anteriorNota = notasEmp.find((n) => n.mes === mesAnterior(mes))
    const previa = guardada ? null : vistaPrevia({ ...pantalla, fiscal: pantalla.fiscal }, empresaId, partyId, mes, anteriorDe(anteriorNota),
      [...suscripcionesGuardadas(vivas.filter((s) => s.gc_cliente_id === gcCliente)),
        ...suscripcionesGuardadas(pausadasPorSumied.filter((s) => s.company_id === empresaId && s.gc_cliente_id === gcCliente)).map((x) => ({ ...x, pausadaPorSumied: true }))],
      fiscal)
    const proximo = proximoCobro({ hoy, empresaId, mes, guardada, anteriorNota, previa, diaCargo, avisoEl, sueltos })
    return { empresaId, empresa: nombres.get(empresaId) ?? null, proximo, avisos: avisosDelCobro(vivas, proximo, notasEmp, otraVia), vivas, fiscal }
  }).sort((a, b) => Number(b.proximo.hay) - Number(a.proximo.hay))

  const vivas = subs
  return {
    porEmpresa, notas, vivas, sueltos,
    cifraPaga: cifraPaga(notas, vivas),
    cifraProximo: porEmpresa[0] ? cifraProximo(porEmpresa[0].proximo) : null,
  }
}

export function useNotaDeCargo(cuenta: string | null, partyId: string, hoy: string) {
  const qc = useQueryClient()
  const { empresas } = useEmpresas()
  return useQuery({
    queryKey: ['crm', cuenta, 'ficha360-nota-de-cargo', partyId, hoy, empresas.map((e) => e.id).join(',')],
    enabled: !!cuenta && !!partyId,
    staleTime: 60_000,
    retry: false,
    queryFn: () => leerNotaDeCargo(qc, cuenta!, partyId, hoy, new Map(empresas.map((e) => [e.id, e.nombre]))),
  })
}

/** GC1 · Las suscripciones en pausa de estos clientes de GoCardless cuya última acción de Sumied (C4, conta_cobro_pausa) es «pausar», hecha. */
async function pausadasPorSumiedDe(cuenta: string, gcs: string[]): Promise<(SuscripcionViva & { company_id: string; gc_cliente_id: string | null })[]> {
  if (!gcs.length) return []
  const r = await tabla('conta_gc_suscripcion').select('company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado, inicio, proximo_cobro_fecha')
    .eq('account_id', cuenta).in('gc_cliente_id', gcs).eq('estado', 'paused').limit(200)
  const pausadas = ok<SuscripcionViva & { company_id: string; gc_cliente_id: string | null }>(r, 'sus suscripciones en pausa')
  if (!pausadas.length) return []
  const p = await tabla('conta_cobro_pausa').select('gc_suscripcion_id, accion, estado, creado_at').eq('account_id', cuenta)
    .in('gc_suscripcion_id', pausadas.map((s) => s.gc_id)).neq('estado', 'saltada').order('creado_at', { ascending: false }).limit(1000)
  const ultima = new Map<string, { accion: string; estado: string }>()
  for (const x of ok<{ gc_suscripcion_id: string; accion: string; estado: string }>(p, 'lo que pausó Sumied')) if (!ultima.has(x.gc_suscripcion_id)) ultima.set(x.gc_suscripcion_id, x)
  return pausadas.filter((s) => ultima.get(s.gc_id)?.accion === 'pausar' && ultima.get(s.gc_id)?.estado === 'hecha')
}
