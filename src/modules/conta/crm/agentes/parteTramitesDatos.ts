// src/modules/conta/crm/agentes/parteTramitesDatos.ts
//
// GIL1 · Lo que lee y hace el parte de Gil, con la sesión de la persona y por las funciones de siempre: reasignar (avisa a quien la recibe),
// volver a pedir papeles (el correo sale por la bandeja del despacho y queda en la ficha) y crear la tarea de un trámite parado.
import { rpc } from '@/modules/conta/services/bd'
import { proximoLunes, textoPeticion } from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'
import { leer as leerPapeles, pedirPapeles } from '@/modules/conta/crm/documentosPedidos/api'
import { laLlevaSumied } from '@/modules/conta/crm/documentosPedidos/modelo'
import { crearTarea, reasignarTarea } from '@/modules/conta/crm/tareas/api'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import type { Hecho } from '@/modules/conta/crm/agentes/Lote'
import { siguienteLaborable } from '@/modules/conta/crm/agentes/parteCobros'
import { parteTramites, tareaDeParado, type BaseTramites, type Papeles, type Parado, type ParteTramites, type Reparto } from '@/modules/conta/crm/agentes/parteTramites'
import { tareaPara } from '@/modules/conta/crm/agentes/trabajos'

/** RECL1 · Lo que Sumied ya está reclamando solo al cliente no se propone aquí. */
export const leerParteTramites = async (cuenta: string): Promise<ParteTramites> => {
  const [base, pedidos] = await Promise.all([rpc<BaseTramites>('conta_crm_agente_tramites_base', { p_cuenta: cuenta }), leerPapeles(cuenta)])
  const papeles = base.papeles.flatMap((x) => {
    const p = pedidos.peticiones.find((y) => y.id === x.id)
    return !p ? [x] : laLlevaSumied(pedidos, p) ? [] : [{ ...x, faltan: p.faltan }]
  })
  return parteTramites({ ...base, papeles })
}

const probar = async (f: () => Promise<string>): Promise<Hecho> => {
  try { return { bien: true, texto: await f(), seguir: true } } catch (e) { return { bien: false, texto: e instanceof Error ? e.message.replace(/^conta_\w+: /, '') : String(e), seguir: true } }
}

export const repartir = (x: Reparto) => probar(() => reasignarTarea(x.id, x.para))

/** Vuelve a pedir solo lo que sigue faltando ahora mismo; si ya ha llegado todo, lo dice y no manda nada. */
export const volverAPedir = (cuenta: string, x: Papeles, hoy: string) => probar(async () => {
  const faltan = (await leerPapeles(cuenta)).peticiones.find((p) => p.id === x.id)?.faltan ?? []
  if (!faltan.length) return 'Ya ha llegado todo: no se le ha escrito.'
  const t = textoPeticion(x.cliente, faltan.map((r) => r.nombre))
  return (await pedirPapeles(cuenta, x.party_id, {
    requeridos: faltan.filter((r) => !r.suelto).map((r) => r.clave), sueltos: faltan.filter((r) => r.suelto).map((r) => r.nombre), ...t, recordar: proximoLunes(hoy), reclamar: true,
  })).texto
})

export const empujar = (cuenta: string, x: Parado, yo: string | null, hoy: string) => probar(async () => {
  await crearTarea(cuenta, { ...tareaDeParado(x), registro_id: x.id, responsable_id: x.para ?? yo ?? undefined, vence_at: deCampoFecha(siguienteLaborable(hoy)) ?? undefined })
  return tareaPara(x.para, x.para_nombre, yo)
})
