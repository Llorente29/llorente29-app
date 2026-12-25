// src/modules/conta/renta/mesa/acciones.ts
//
// REN6 · Lo que se hace con un cliente de la campaña desde el inicio, la lista de clientes o la mesa. Cada una devuelve lo que se dice (regla 8) y,
// si se puede, cómo deshacerlo. Nada de aquí escribe a un cliente.
import * as api from './api'
import { conLoPropuesto, personalDe, type ClienteRenta, type Sabe } from './guia'
import type { PersonaRenta, RentaMesa } from './modelo'

export interface Hecho { texto: string; deshacer?: () => Promise<string> }
const cuantas = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** Abre la renta de quien no la tenga. Devuelve el id de la de cada uno y las que son nuevas. */
async function conRenta(cuenta: string, ejercicio: number, cs: readonly ClienteRenta[]): Promise<{ ids: string[]; nuevas: string[]; no: string[] }> {
  const sin = cs.flatMap((c) => (c.declaracion || !c.cliente ? [] : [c.cliente]))
  const ya = cs.flatMap((c) => (c.declaracion ? [c.declaracion] : []))
  if (!sin.length) return { ids: ya, nuevas: [], no: [] }
  const r = await api.abrir(cuenta, ejercicio, sin)
  return { ids: [...ya, ...r.abiertas], nuevas: r.abiertas, no: r.no.map((x) => `${x.nombre ?? 'sin nombre'} (${x.porque})`) }
}

export async function confirmarClientes(cuenta: string, ejercicio: number, cs: readonly ClienteRenta[]): Promise<Hecho> {
  const r = await conRenta(cuenta, ejercicio, cs)
  if (!r.ids.length) throw new Error(`No se ha podido confirmar: ${r.no.join(', ') || 'su renta ya la ha abierto otra persona. Vuelve a mirar la lista.'}`)
  await api.confirmar(cuenta, r.ids, true)
  const quien = cs.length === 1 ? `${cs[0].nombre}, confirmado` : `${cuantas(r.ids.length, 'cliente confirmado', 'clientes confirmados')}`
  return {
    texto: `${quien}.${r.nuevas.length ? ` ${r.nuevas.length === 1 ? 'Se ha abierto su renta' : `Se han abierto ${cuantas(r.nuevas.length, 'renta', 'rentas')}`} de ${ejercicio}.` : ''}${r.no.length ? ` No se ha podido: ${r.no.join(', ')}.` : ''}`,
    deshacer: async () => {
      await api.confirmar(cuenta, r.ids, false)
      if (r.nuevas.length) await api.quitar(cuenta, r.nuevas)
      return cs.length === 1 ? `${cs[0].nombre} vuelve a potencial.` : `${cuantas(r.ids.length, 'cliente vuelve', 'clientes vuelven')} a potenciales.`
    },
  }
}

export async function dejarDeConfirmar(cuenta: string, c: ClienteRenta): Promise<Hecho> {
  await api.confirmar(cuenta, [c.declaracion!], false)
  return { texto: `${c.nombre} vuelve a potencial.`, deshacer: async () => { await api.confirmar(cuenta, [c.declaracion!], true); return `${c.nombre}, confirmado otra vez.` } }
}

/** «No la quiere»: su renta queda en «No la hacemos», para no volver a preguntarle. */
export async function noLaHace(cuenta: string, ejercicio: number, c: ClienteRenta, r: RentaMesa | null): Promise<Hecho> {
  const x = await conRenta(cuenta, ejercicio, [c])
  if (!x.ids[0]) throw new Error(`No se ha podido apuntar: ${x.no.join(', ') || 'vuelve a mirar la lista.'}`)
  // Los pasos nacen con la primera renta: se leen ahora.
  const pasos = await api.leerPasos(cuenta), no = pasos.find((p) => p.cierre === 'perdido')
  if (!no) throw new Error('El embudo de Renta no tiene el paso «No la hacemos».')
  await api.mover(x.ids[0], no.id)
  return {
    texto: `${c.nombre}: no se la hacéis este año. Queda en «${no.nombre}».`,
    deshacer: async () => {
      const antes = r?.paso_id ?? pasos.find((p) => !p.cierre)!.id
      if (r) await api.devolver(r, antes); else await api.mover(x.ids[0], antes)
      if (x.nuevas.length) await api.quitar(cuenta, x.nuevas)
      return `${c.nombre} vuelve a donde estaba.`
    },
  }
}

export async function volverAPotencial(cuenta: string, c: ClienteRenta): Promise<Hecho> {
  const pasos = await api.leerPasos(cuenta), primero = pasos.find((p) => !p.cierre)
  if (!primero || !c.declaracion) throw new Error('No se ha encontrado su renta.')
  await api.mover(c.declaracion, primero.id)
  return { texto: `${c.nombre} vuelve a la lista, en «${primero.nombre}».` }
}

/** Da por bueno lo que ya está en la ficha de cada cliente: su nacimiento y su comunidad. Nunca pisa lo apuntado. */
export async function completarDesdeLaFicha(cuenta: string, rentas: readonly RentaMesa[], sabe: ReadonlyMap<string, Sabe>, alAvanzar?: (hechas: number) => void): Promise<Hecho> {
  let hechas = 0
  const fallos: string[] = [], antes: { r: RentaMesa; familia: PersonaRenta[] }[] = []
  for (const r of rentas) {
    try {
      const p = personalDe(r, sabe.get(r.id) ?? null).propone
      const familia = await api.leerFamilia(cuenta, r.id)
      await api.guardarFamilia(r.id, r.modalidad, conLoPropuesto(familia, p))
      antes.push({ r, familia })
      hechas++
      alAvanzar?.(hechas)
    } catch (e) { fallos.push(`${r.quien ?? 'sin nombre'} (${e instanceof Error ? e.message : String(e)})`) }
  }
  if (!hechas) throw new Error(`No se ha podido completar ninguna: ${fallos.slice(0, 3).join(', ')}.`)
  return { texto: `${cuantas(hechas, 'renta completada', 'rentas completadas')} con el nacimiento y la comunidad de su ficha.${fallos.length ? ` No se ha podido: ${fallos.slice(0, 3).join(', ')}${fallos.length > 3 ? ` y ${fallos.length - 3} más` : ''}.` : ''}`,
    deshacer: async () => { for (const a of antes) await api.guardarFamilia(a.r.id, a.r.modalidad, a.familia); return `${cuantas(antes.length, 'renta vuelve', 'rentas vuelven')} a como estaba${antes.length === 1 ? '' : 'n'}.` } }
}
