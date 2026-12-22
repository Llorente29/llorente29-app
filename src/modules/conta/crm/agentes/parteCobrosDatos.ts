// src/modules/conta/crm/agentes/parteCobrosDatos.ts
//
// CLA1 · Lo que lee y hace el parte de cobros de Clara, siempre con la sesión de la persona y por los caminos de «Recibos y cobros»:
// leerRecibos, enviarAviso (con sus frenos en la base) y cobradoPorOtraVia. Aquí no hay ningún envío propio.
import { rpc } from '@/modules/conta/services/bd'
import { leerCaminoMotivo } from '@/modules/conta/services/cobrosService'
import { cobradoPorOtraVia, enviarAviso, leerRecibos } from '@/modules/conta/facturacion/recibos/datos'
import { construirFilas } from '@/modules/conta/facturacion/recibos/modelo'
import { fraseCobrado } from '@/modules/conta/facturacion/recibos/otraVia'
import { totalAPagar, type PreparadoHoy } from '@/modules/conta/facturacion/recibos/reclamar'
import { referenciaDe } from '@/modules/conta/crm/cobranza/reclamar'
import { crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import { parteDe, siguienteLaborable, tareaDeExcepcion, type Excepcion, type Ingreso, type Parte } from '@/modules/conta/crm/agentes/parteCobros'

export interface ParteEmpresa { id: string; nombre: string; parte: Parte | null; error: string | null; reclamarSolo: boolean; leido: string | null }
export interface ParteCobros { empresas: ParteEmpresa[]; tareas: Map<string, string> }

interface Base { empresas: { id: string; nombre: string }[]; subiendo: string[]; tareas: { party_id: string; id: string }[] }
const enClaro = (e: unknown) => (e instanceof Error ? e.message.replace(/^conta_\w+: /, '') : String(e))

export async function leerParteCobros(cuenta: string, hoy: string): Promise<ParteCobros> {
  const base = await rpc<Base>('conta_crm_agente_cobros_base', { p_cuenta: cuenta }), subiendo = new Set(base.subiendo)
  // Una empresa que no se pueda leer lo dice y no tapa a las demás.
  const empresas = await Promise.all(base.empresas.map(async (e): Promise<ParteEmpresa> => {
    try {
      const [datos, caminoEncendido] = await Promise.all([leerRecibos(e.id, hoy.slice(0, 7)), leerCaminoMotivo(e.id).catch(() => false)])
      const filas = construirFilas(datos.recibos, datos.impagados, datos.despacho, datos.sinFichaAntes).map((f) => {
        const o = !f.correo && f.partyId ? datos.correosOtros?.get(f.partyId) : undefined
        return o?.correo ? { ...f, correo: o.correo, correoDe: o.de } : f
      })
      return { ...e, parte: parteDe({ filas, suspendidos: new Set(datos.suspendidos ?? []), caminoEncendido, subiendo }), error: null, reclamarSolo: !!datos.impagados.ajustes.reclamar_solo, leido: datos.recibos.gocardless_leido_at }
    } catch (x) { return { ...e, parte: null, error: enClaro(x), reclamarSolo: false, leido: null } }
  }))
  return { empresas, tareas: new Map(base.tareas.map((t) => [t.party_id, t.id])) }
}

/** Qué ha pasado con cada uno: `seguir` false para el lote (un límite del correo, por ejemplo). */
export interface Hecho { bien: boolean; texto: string; seguir: boolean }

export async function mandarAviso(p: PreparadoHoy): Promise<Hecho> {
  const r = await enviarAviso({ recibo: p.f.reciboRecobro!, tipo: p.tipo, prueba: false, aMano: false, importeCent: totalAPagar(p.f), referencia: referenciaDe(p.f), quien: null })
  return { bien: r.enviado, texto: r.texto, seguir: !(r.limite || r.reconectar) }
}

export async function casarIngreso(empresa: string, x: Ingreso): Promise<Hecho> {
  try {
    const r = fraseCobrado(x.f, await cobradoPorOtraVia(empresa, x.p.movement_id, x.f.partyId!))
    return { bien: r.bien, texto: r.frase, seguir: true }
  } catch (e) { return { bien: false, texto: enClaro(e), seguir: true } }
}

export async function encargar(cuenta: string, empresa: string, e: Excepcion, yo: string | null, hoy: string): Promise<Hecho & { tarea?: string }> {
  try {
    const t = tareaDeExcepcion(e, empresa), para = e.f.responsableCrm?.id ?? yo
    const tarea = await crearTareaDelCliente(cuenta, e.f.partyId!, { titulo: t.titulo, detalle: t.detalle, responsable_id: para ?? undefined, vence_at: deCampoFecha(siguienteLaborable(hoy)) ?? undefined })
    return { bien: true, texto: `Tarea creada para ${e.f.responsableCrm?.id ? e.f.responsableCrm.nombre ?? 'quien lleva al cliente' : 'ti'}.`, seguir: true, tarea }
  } catch (x) { return { bien: false, texto: enClaro(x), seguir: true } }
}
