// src/modules/conta/crm/clientes/ficha/notaDeCargo/montarNota.ts
//
// Con las filas ya leídas (supabase/functions/_shared/cobro/filasNota.ts), lo que se enseña: el próximo cobro de cada empresa
// que le cobra, sus avisos y sus cifras. Puro: sin red. Lo usan la ficha de Sumied (datosNota.ts) y la pestaña de Bitrix24 (BS1).
import type { DatosClientes } from '@/modules/conta/gestoria/g04/datos'
import { mesAnterior } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import type { FilasNota } from '../../../../../../../supabase/functions/_shared/cobro/filasNota'
import type { Fiscal } from '../../../../../../../supabase/functions/_shared/cobro/factura'
import { vistaPrevia, fiscalDeLosAjustes } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import { avisoDeCargoYNota, avisosDeGocardless, conLoDeGocardless, proximoDeGocardless, type CargoGc, type QueEs } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/cobroDeGocardless'
import {
  anteriorDe, avisosDelCobro, cifraPaga, cifraProximo, fechaDelDia, mesDelProximoCobro, proximoCobro, suscripcionesGuardadas,
  type AvisoNota, type NotaGuardada, type ProximoCobro, type SuscripcionViva,
} from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'

export interface NotaDeEmpresa { empresaId: string; empresa: string | null; proximo: ProximoCobro; avisos: AvisoNota[]; vivas: SuscripcionViva[]
  /** El IVA y la retención con los que cobra esa empresa: con ellos se calcula el «antes y después» de un cambio (cobrar/antesDespues.ts). */
  fiscal: Fiscal
  /** El mes del próximo cobro según su día de cargo: desde él se cambian los precios. */
  mesDeTarifa: string
  /** Los cargos de esta empresa los hace GoCardless: lo que se cambia en Sumied no los toca. */
  cobraGc: boolean }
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

export function montarNota(pantalla: DatosClientes, f: FilasNota, partyId: string, hoy: string, nombres: ReadonlyMap<string, string>): DatosNota {
  const notas = f.notas.map((n) => ({ ...n, total_cent: Number(n.total_cent), cobrar_cent: n.cobrar_cent === null ? null : Number(n.cobrar_cent) })) as unknown as NotaGuardada[]
  const dias = new Map(f.dias.map((d) => [d.company_id, Number(d.dia)]))
  const sueltos = new Set(f.sueltos)
  const deLaPantalla = pantalla.clientes.filter((c) => String(c.cliente_id) === partyId && c.empresa_id)
  const empresas = [...new Set([...deLaPantalla.map((c) => String(c.empresa_id)), ...notas.map((n) => n.company_id)])]
  const fueraDe = f.fuera
  const ajustes = new Map(f.ajustes.map((a) => [String(a.company_id), a]))
  const meses = f.meses
  const otraVia = new Set(f.otraVia.map((x) => `${x.company_id}|${x.gc_id}`))
  const subs = f.subs as unknown as (SuscripcionViva & { company_id: string; gc_cliente_id: string | null })[]
  const pausadasPorSumied = f.pausadas as unknown as typeof subs
  const cobraSumied = new Map(f.conexion.map((x) => [x.company_id, x.cobro_real === true]))
  const cargos = f.cargos
  const deOtras = new Set(f.deOtras)
  const queEs = queEsCadaSuscripcion(pantalla)

  const porEmpresa: NotaDeEmpresa[] = empresas.map((empresaId) => {
    const aj = ajustes.get(empresaId) ?? null
    const fiscal = fiscalDeLosAjustes(aj as never)
    const diaCargo = dias.get(empresaId) ?? Number(aj?.dia_cargo ?? 4)
    const notasEmp = notas.filter((n) => n.company_id === empresaId)
    const mesDeTarifa = mesDelProximoCobro(hoy, diaCargo)
    const cobraGc = cobraSumied.get(empresaId) === false
    // Cobra Sumied: el cargo de la nota que se enseña ya va en ella, no se cuenta dos veces. El de otra nota (una devuelta que se vuelve a pasar), sí.
    const deLaNota = cobraGc ? null : notasEmp.find((n) => n.mes === mesDeTarifa)?.gc_cobro_id ?? null
    const suyosGc = cargos.filter((c) => c.company_id === empresaId && String(c.gc_id) !== deLaNota && !deOtras.has(String(c.gc_id))).map((c): CargoGc => ({
      gcId: String(c.gc_id), suscripcionId: c.suscripcion_gc_id ? String(c.suscripcion_gc_id) : null, fecha: String(c.fecha), cent: Math.round(Number(c.importe ?? 0) * 100), concepto: String(c.descripcion ?? ''), estado: String(c.estado ?? '') }))
    // La vista previa usa lo mismo que `conta-cobro`: las activas de su cliente de GoCardless en esa empresa.
    const vivas = subs.filter((s) => s.company_id === empresaId)
    const entradaGc = { hoy, empresaId, cargos: suyosGc, subs: vivas, queEs }
    const deGc = cobraGc ? proximoDeGocardless(entradaGc) : null
    const mes = deGc ? deGc.nota.mes : mesDeTarifa
    const delMes = meses.find((m) => m.company_id === empresaId && m.mes === mes)
    const avisoEl = delMes?.aviso_el ?? fechaDelDia(mes, Number(aj?.dia_aviso ?? 2))
    const guardada = notasEmp.find((n) => n.mes === mes)
    const fila = deLaPantalla.find((c) => String(c.empresa_id) === empresaId)
    const gcCliente = fila?.cliente_en_gocardless ? String(fila.cliente_en_gocardless) : null
    const anteriorNota = notasEmp.find((n) => n.mes === mesAnterior(mes))
    const calcular = (conSueltos: boolean) => vistaPrevia({ ...pantalla, fiscal: pantalla.fiscal }, empresaId, partyId, mes, anteriorDe(anteriorNota),
      [...suscripcionesGuardadas(vivas.filter((s) => s.gc_cliente_id === gcCliente)),
        ...suscripcionesGuardadas(pausadasPorSumied.filter((s) => s.company_id === empresaId && s.gc_cliente_id === gcCliente)).map((x) => ({ ...x, pausadaPorSumied: true }))],
      fiscal, conSueltos)
    const previa = guardada && !cobraGc ? null : calcular(true)
    const empresa = nombres.get(empresaId) ?? null
    if (cobraGc) {
      const proximo = deGc ?? sinCargoEnGocardless(proximoCobro({ hoy, empresaId, mes, guardada: undefined, anteriorNota, previa, diaCargo, avisoEl, sueltos }))
      // Solo sus cuotas, sin los trabajos sueltos: es lo que se compara con las suscripciones.
      const cuotas = calcular(false)
      const sumiedCent = cuotas.hay ? cuotas.recibo.cobrar_cent : 0
      const fuera = fueraDe.find((x) => x.company_id === empresaId && x.mes === mes)?.motivo ?? null
      return { empresaId, empresa, fiscal, mesDeTarifa, cobraGc, proximo, vivas, avisos: [...avisosDeGocardless({ ...entradaGc, proximo, notas: notasEmp, sumiedCent, fuera }), ...avisosDelCobro([], null, notasEmp, otraVia)] }
    }
    const nota = proximoCobro({ hoy, empresaId, mes, guardada, anteriorNota, previa, diaCargo, avisoEl, sueltos })
    return { empresaId, empresa, fiscal, mesDeTarifa, cobraGc, proximo: conLoDeGocardless(nota, entradaGc), avisos: [...avisoDeCargoYNota(nota, suyosGc), ...avisosDelCobro(vivas, nota, notasEmp, otraVia)], vivas }
  }).sort((a, b) => Number(b.proximo.hay) - Number(a.proximo.hay))

  const vivas = subs
  return {
    porEmpresa, notas, vivas, sueltos,
    cifraPaga: cifraPaga(notas, vivas),
    cifraProximo: porEmpresa[0] ? cifraProximo(porEmpresa[0].proximo) : null,
  }
}

/** El servicio y el trabajador de cada suscripción, por las cuotas de Sumied (da igual de qué ficha cuelguen: solo es el nombre). */
function queEsCadaSuscripcion(p: DatosClientes): QueEs {
  const servicio = new Map(p.servicios.map((s) => [String(s.id), String(s.nombre ?? '')]))
  return new Map(p.asignaciones.filter((a) => a.suscripcion_gc_id).map((a) => [String(a.suscripcion_gc_id),
    { servicio: servicio.get(String(a.servicio_id)) || null, trabajador: typeof a.empleado_nombre === 'string' && a.empleado_nombre.trim() ? a.empleado_nombre.trim() : null }]))
}

/** La empresa cobra con GoCardless y allí no hay nada por cobrarle: se dice, en vez de estimar un cobro que no va a salir. */
const sinCargoEnGocardless = (p: ProximoCobro): ProximoCobro => (!p.hay ? p : {
  hay: false, empresaId: p.nota.empresaId, mes: p.nota.mes, mesTexto: p.nota.mesTexto, titulo: 'Sin cargo',
  porque: `GoCardless no tiene ningún cargo para él.${p.nota.cifras ? ` Según su tarifa serían ${p.nota.cifras.total}.` : ''}`,
})
