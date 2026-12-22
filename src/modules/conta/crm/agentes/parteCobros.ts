// src/modules/conta/crm/agentes/parteCobros.ts
//
// CLA1 · El parte de cobros de Clara, sin navegador ni base: de las filas de «Recibos y cobros» (las mismas, con sus mismos frenos) salen
// dos lotes para aprobar de una vez (los avisos que tocan hoy y los ingresos del banco que pagan una deuda) y, aparte, lo que necesita a una
// persona, con el motivo y lo que propone. No usa IA. Nadie se esconde (regla 7): los clientes que se están subiendo de ERP10 se apartan, se
// cuentan y se nombran. Núcleo puro.
import { ddmm, euros, type FilaRecibo, type PropuestaBd } from '@/modules/conta/facturacion/recibos/modelo'
import { loQuePaga, puedeOtraVia } from '@/modules/conta/facturacion/recibos/otraVia'
import { clasificarHoy, totalAPagar, type PreparadoHoy } from '@/modules/conta/facturacion/recibos/reclamar'
import { esReclamado } from '@/modules/conta/facturacion/recibos/seleccionRecobro'

export interface Ingreso { f: FilaRecibo; p: PropuestaBd }
export type Motivo = 'reclamado' | 'promesa' | 'dice' | 'decide' | 'ingreso' | 'sin_correo' | 'crece' | 'sin_ficha'
export interface Excepcion { f: FilaRecibo; motivo: Motivo; porque: string; propone: string }
export interface Parte { avisos: PreparadoHoy[]; ingresos: Ingreso[]; personas: Excepcion[]; apartados: FilaRecibo[]; deben: number; debenCent: number }

export interface DatosParte { filas: readonly FilaRecibo[]; suspendidos: ReadonlySet<string>; caminoEncendido: boolean; subiendo: ReadonlySet<string> }

const debe = (f: FilaRecibo) => !f.anulado && f.fase !== 'incobrable' && f.debeCent > 0

/** Por qué un cliente necesita a una persona, lo más grave primero; null si no la necesita. */
function motivoDe(f: FilaRecibo, x: { caminoEncendido: boolean; sinCorreo: boolean; dudoso: PropuestaBd | null }): Omit<Excepcion, 'f'> | null {
  if (f.sinFicha || !f.partyId) return { motivo: 'sin_ficha', porque: 'Paga desde una cuenta que no está unida a ningún cliente', propone: 'Unir el pagador a su cliente' }
  if (esReclamado(f, x.caminoEncendido)) return { motivo: 'reclamado', porque: 'Reclamó el recibo a su banco', propone: 'Llamarle antes de escribirle' }
  if (f.sinDineroA5Dias) return { motivo: 'dice', porque: `Dijo que había pagado${f.diceDesde ? ` el ${ddmm(f.diceDesde)}` : ''} y el dinero no ha llegado`, propone: 'Pedirle el justificante' }
  if (x.dudoso) return { motivo: 'ingreso', porque: `El ${ddmm(x.dudoso.fecha)} entraron ${euros(x.dudoso.cent)} que podrían ser suyos`, propone: 'Mirar el ingreso antes de reclamarle' }
  if (f.gestionCrm?.tipo === 'promesa' && !f.promesaCrm) return { motivo: 'promesa', porque: `No ha cumplido su promesa de pago (${f.gestionCrm.texto})`, propone: 'Llamarle para acordar otra fecha' }
  if (f.fase === 'decide') return { motivo: 'decide', porque: 'Ya han salido todos los avisos y sigue sin pagar', propone: 'Decidir si se le sigue dando servicio' }
  if (x.sinCorreo) return { motivo: 'sin_correo', porque: 'Hoy toca avisarle y no tiene correo en su ficha', propone: 'Conseguir su correo o llamarle' }
  if (f.mesesAnteriores.length >= 2 && !f.promesaCrm) return { motivo: 'crece', porque: `Debe de ${f.mesesAnteriores.length + (f.debeCent > f.arrastradoCent ? 1 : 0)} meses y va a más`, propone: 'Acordar un plan de pago antes de seguir' }
  return null
}

export function parteDe(d: DatosParte): Parte {
  const deudores = d.filas.filter(debe), apartado = (f: FilaRecibo) => !!f.partyId && d.subiendo.has(f.partyId)
  const mias = deudores.filter((f) => !apartado(f))
  const veces = new Map<string, number>()
  for (const f of mias) for (const p of f.propuestas) veces.set(p.movement_id, (veces.get(p.movement_id) ?? 0) + 1)

  // Al lote del banco solo lo que no admite duda: un único ingreso, de ese cliente, que nadie más reclama y que lo paga todo.
  const ingresos: Ingreso[] = [], dudosos = new Map<string, PropuestaBd>()
  for (const f of mias) {
    if (!f.propuestas.length || !puedeOtraVia(f).puede) continue
    const p = f.propuestas[0]
    const claro = f.propuestas.length === 1 && p.por === 'cliente' && veces.get(p.movement_id) === 1 && loQuePaga(p, f).quedaCent === 0
    if (claro) ingresos.push({ f, p }); else dudosos.set(f.clave, p)
  }
  // A quien puede haber pagado ya no se le reclama hasta mirarlo.
  const pagan = new Set(ingresos.map((x) => x.f.clave))
  const hoy = clasificarHoy(mias, d.suspendidos)
  const avisos = hoy.listos.filter((p) => !esReclamado(p.f, d.caminoEncendido) && !pagan.has(p.f.clave) && !dudosos.has(p.f.clave))
  const sinCorreo = new Set(hoy.sinCorreo.map((p) => p.f.clave))
  const personas = mias.filter((f) => !pagan.has(f.clave)).flatMap((f): Excepcion[] => {
    const m = motivoDe(f, { caminoEncendido: d.caminoEncendido, sinCorreo: sinCorreo.has(f.clave), dudoso: dudosos.get(f.clave) ?? null })
    return m ? [{ f, ...m }] : []
  }).sort((a, b) => totalAPagar(b.f) - totalAPagar(a.f))
  return { avisos, ingresos, personas, apartados: deudores.filter(apartado), deben: deudores.length, debenCent: deudores.reduce((t, f) => t + f.debeCent, 0) }
}

/** La tarea que se crea para una excepción: el título empieza por «Cobros · », que es como mañana se sabe que ya la tiene. */
export function tareaDeExcepcion(e: Excepcion, empresa: string): { titulo: string; detalle: string } {
  return { titulo: `Cobros · ${e.propone}`, detalle: `${e.porque}. Debe ${euros(totalAPagar(e.f))}${e.f.recargoCent > 0 ? ' con el recargo' : ''} a ${empresa}. Recibo ${e.f.numero}.` }
}

/** El día siguiente que no sea sábado ni domingo («2026-12-25» → «2026-12-28»). */
export function siguienteLaborable(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() % 6 === 0)
  return d.toISOString().slice(0, 10)
}
