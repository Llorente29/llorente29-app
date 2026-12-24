// supabase/functions/_shared/cobro/frenos.ts
//
// C3 (16/12/2026) · LOS FRENOS ANTES DE CREAR UN CARGO EN GOCARDLESS, sin red.
// Plan «Enero de Anny desde Sumied», apartado «Cómo no se cobra dos veces»:
// pausar o cancelar una suscripción NO anula un cargo que GoCardless ya haya
// creado, así que, justo antes de crear el cargo de una nota, se lee en vivo lo
// que GoCardless tiene de ese cliente y se decide:
//
//   · «sale»:   no hay nada suyo en ese mes; se crea el cargo de la nota.
//   · «ya_esta»: el cargo de ESTA nota ya existe (lleva su clave en los
//                metadatos): se apunta, no se crea otro.
//   · «se_une»: hay UN cargo vivo en ese mes de una suscripción (creado antes
//                de pausarla) y del MISMO importe que la nota: se une a la nota
//                y no se crea otro.
//
// GC1 (19/12/2026) · Regla de Julio, «GoCardless manda»: un CARGO SUELTO ya
// creado en GoCardless (sin suscripción y sin clave de una nota de Sumied, p. ej.
// los de 53 € y 48,40 € del 4/01) es un cobro aparte que GoCardless hace tal cual:
// no se une a la nota, no la para y no se repite. Va en «aparte», para que se vea.
// EP1 (24/12/2026) · Salvo que ese suelto REPITA la cuota (mismo importe y mismo
// concepto, repetido.ts): entonces la nota de ese cliente se para.
//   · «parado»: con su porqué, en palabras. Una suscripción activa que aún
//                cobraría en ese mes; un cargo vivo de otro importe; varios
//                cargos vivos; un día de cargo fuera del mes o ya pasado.
//
// Lo que se lee de GoCardless (docs.gocardless.com, 16/12): GET /subscriptions
// ?customer=CU… (status: pending_customer_approval, customer_approval_denied,
// active, finished, cancelled, paused; upcoming_payments: [{ charge_date,
// amount }]) y GET /payments?customer=CU…&charge_date[gte]=…&charge_date[lte]=…
// (status; metadata; links.subscription). Un día de cargo que no es hábil lo
// corre GoCardless al siguiente hábil; uno anterior al next_possible_charge_date
// del mandato lo rechaza (y se apunta en la nota).
//
// En pantalla, palabras de oficina: cargo, nota, suscripción. Lo prueba
// tests/unit/modules/conta/c3/frenos.test.ts.

import { euros } from '../tarifa/precio.ts'
import { sueltoRepetido } from './repetido.ts'

/** Los estados de un cargo que siguen vivos: se van a cobrar o ya se cobraron. */
export const CARGO_VIVO = ['pending_customer_approval', 'pending_submission', 'submitted', 'confirmed', 'paid_out'] as const

export interface SuscripcionEnVivo { id: string; estado: string; importeCent: number; proximos: string[]
  /** Cómo se llama en GoCardless. */ nombre?: string | null }
export interface CargoEnVivo { id: string; estado: string; importeCent: number; fecha: string | null; recibo: string | null; suscripcion: string | null
  /** Lo que ve el cliente (description). */ concepto?: string | null
  /** Lo creó Sumied para un trabajo extra (metadata.extra): nunca es la cuota. */ extra?: boolean }

export interface NotaParaCargar { clave: string; numero: string; mes: string; importeCent: number; cargoEl: string | null
  /** Las líneas de la nota (con impuestos) y su cliente, para ver si un cargo suelto la repite. */
  lineas?: readonly { texto: string; importeCent: number | null }[]; cliente?: string | null }

/** Lo que GoCardless cobra aparte ese mes (cargos sueltos ya creados): no se toca ni se repite; se enseña. */
export interface Aparte { aparte?: CargoEnVivo[] }

export type Veredicto =
  | ({ tipo: 'sale' } & Aparte)
  | ({ tipo: 'ya_esta'; cargo: CargoEnVivo } & Aparte)
  | ({ tipo: 'se_une'; cargo: CargoEnVivo } & Aparte)
  | ({ tipo: 'parado'; porque: string } & Aparte)

/** GC1 · Un cargo suelto ya creado en GoCardless: ni de una suscripción ni de una nota de Sumied (sin clave de recibo). */
export const esSuelto = (c: CargoEnVivo): boolean => !c.suscripcion && !c.recibo

const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** El primer y el último día del mes AAAA-MM, como AAAA-MM-DD. */
export function limitesDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, '0')}` }
}

/** EP1 · Cómo se llama su cuota en GoCardless: los nombres de sus suscripciones, también las ya pausadas (la pausa es de Sumied). */
const nombresDeSuCuota = (subs: readonly SuscripcionEnVivo[]) => subs.filter((s) => s.estado === 'active' || s.estado === 'paused').flatMap((s) => (s.nombre ? [s.nombre] : []))

/** Lee la lista de suscripciones que contesta GoCardless. */
export function leerSuscripciones(cuerpo: unknown): SuscripcionEnVivo[] {
  const lista = (cuerpo as { subscriptions?: unknown[] } | null)?.subscriptions
  if (!Array.isArray(lista)) throw new Error('GoCardless no ha devuelto las suscripciones del cliente.')
  return lista.map((x) => {
    const s = x as { id?: string; status?: string; amount?: number; name?: string | null; upcoming_payments?: { charge_date?: string }[] }
    return { id: String(s.id ?? ''), estado: String(s.status ?? ''), importeCent: Number(s.amount ?? 0),
      proximos: (s.upcoming_payments ?? []).map((p) => String(p.charge_date ?? '')).filter(Boolean), ...(s.name ? { nombre: s.name } : {}) }
  })
}

/** Lee la lista de cargos que contesta GoCardless. */
export function leerCargos(cuerpo: unknown): CargoEnVivo[] {
  const lista = (cuerpo as { payments?: unknown[] } | null)?.payments
  if (!Array.isArray(lista)) throw new Error('GoCardless no ha devuelto los cargos del cliente.')
  return lista.map((x) => {
    const p = x as { id?: string; status?: string; amount?: number; charge_date?: string | null; description?: string | null; metadata?: Record<string, string>; links?: { subscription?: string } }
    return { id: String(p.id ?? ''), estado: String(p.status ?? ''), importeCent: Number(p.amount ?? 0), fecha: p.charge_date ?? null,
      recibo: p.metadata?.recibo ?? null, suscripcion: p.links?.subscription ?? null,
      ...(p.description ? { concepto: p.description } : {}), ...(p.metadata?.extra ? { extra: true } : {}) }
  })
}

/**
 * El freno de una nota: con lo leído en vivo de GoCardless para su cliente, si
 * se crea el cargo, si ya está, si se une uno que ya existe o por qué se para.
 * `hoy`: AAAA-MM-DD en Madrid. `enPruebas`: en el sandbox el cargo va «lo antes
 * posible» y no se mira el día.
 */
export function frenoDeLaNota(n: NotaParaCargar, subs: readonly SuscripcionEnVivo[], cargos: readonly CargoEnVivo[], hoy: string, enPruebas = false): Veredicto {
  const { desde, hasta } = limitesDelMes(n.mes)
  if (!enPruebas) {
    if (!n.cargoEl) return { tipo: 'parado', porque: 'Sin día de cargo: no se crea el cargo.' }
    if (n.cargoEl < desde || n.cargoEl > hasta) return { tipo: 'parado', porque: `El día de cargo (${n.cargoEl}) no es del mes de la nota.` }
    if (n.cargoEl < hoy) return { tipo: 'parado', porque: `El día de cargo (${fechaCorta(n.cargoEl)}) ya ha pasado.` }
  }
  const delMes = (f: string | null) => !!f && f >= desde && f <= hasta
  // 1 · Una suscripción que sigue activa y cobraría en este mes: GoCardless crearía su propio cargo. Pausarla antes (C4).
  const activas = subs.filter((s) => s.estado === 'active' && s.proximos.some(delMes))
  if (activas.length) {
    const s = activas[0]
    return { tipo: 'parado', porque: `La suscripción ${s.id} sigue activa en GoCardless y cobraría ${euros(s.importeCent)} el ${fechaCorta(s.proximos.find(delMes)!)}: hay que pausarla antes. No se crea el cargo para no cobrar dos veces.` }
  }
  // 2 · Los cargos vivos de este cliente en este mes. Los sueltos (GC1) van aparte: GoCardless los cobra tal cual.
  const delMesVivos = cargos.filter((c) => (CARGO_VIVO as readonly string[]).includes(c.estado) && delMes(c.fecha))
  const aparte = delMesVivos.filter(esSuelto)
  const v = decidir(n, delMesVivos.filter((c) => !esSuelto(c)))
  // EP1 · Un suelto que repite la cuota: no se crea ni se une nada. Si el cargo de la nota ya está hecho, no hay nada que parar.
  const repetido = v.tipo === 'sale' || v.tipo === 'se_une' ? sueltoRepetido({ mes: n.mes, importeCent: n.importeCent, lineas: n.lineas ?? [], cliente: n.cliente, conceptos: nombresDeSuCuota(subs) },
    aparte.filter((c) => !c.extra)) : null
  if (repetido) return { tipo: 'parado', porque: repetido.porque, ...(aparte.length > 1 ? { aparte: aparte.filter((c) => c !== repetido.suelto) } : {}) }
  return aparte.length ? { ...v, aparte } : v
}

/** Con los cargos vivos del mes que no son sueltos: si ya está, se une, se para o sale. */
function decidir(n: NotaParaCargar, vivos: readonly CargoEnVivo[]): Veredicto {
  const suyo = vivos.find((c) => c.recibo === n.clave)
  if (suyo) return vivos.length === 1 ? { tipo: 'ya_esta', cargo: suyo }
    : { tipo: 'parado', porque: `Ya hay ${vivos.length} cargos vivos de este cliente en el mes en GoCardless (uno es el de esta nota): revísalo antes.` }
  if (vivos.length > 1) {
    return { tipo: 'parado', porque: `Ya hay ${vivos.length} cargos vivos de este cliente en el mes en GoCardless (${vivos.map((c) => `${euros(c.importeCent)} el ${c.fecha ? fechaCorta(c.fecha) : '—'}`).join(', ')}): no se crea otro.` }
  }
  if (vivos.length === 1) {
    const c = vivos[0]
    if (c.importeCent === n.importeCent) return { tipo: 'se_une', cargo: c }
    return { tipo: 'parado', porque: `Ya hay un cargo de ${euros(c.importeCent)} para el ${c.fecha ? fechaCorta(c.fecha) : '—'} (${c.id}) en GoCardless y la nota es de ${euros(n.importeCent)}: no se crea otro. Cancélalo en GoCardless o anula la nota.` }
  }
  return { tipo: 'sale' }
}

/** Lo que dice la comprobación de todo el mes, para la pantalla y para la confirmación. */
export interface Resumen { salen: number; seUnen: number; parados: number; cargosCent: number; frase: string; sueltos: number; sueltosCent: number }

export function resumenDeFrenos(v: readonly { veredicto: Veredicto; importeCent: number }[]): Resumen {
  const salen = v.filter((x) => x.veredicto.tipo === 'sale')
  const unen = v.filter((x) => x.veredicto.tipo === 'se_une' || x.veredicto.tipo === 'ya_esta')
  const parados = v.filter((x) => x.veredicto.tipo === 'parado').length
  const cargosCent = salen.reduce((s, x) => s + x.importeCent, 0)
  // GC1 · Los sueltos, una vez cada uno aunque el cliente tenga dos notas.
  const sueltosPorId = new Map(v.flatMap((x) => x.veredicto.aparte ?? []).map((c) => [c.id, c]))
  const sueltosCent = [...sueltosPorId.values()].reduce((s, c) => s + c.importeCent, 0)
  const frase = `${salen.length} ${salen.length === 1 ? 'cargo nuevo' : 'cargos nuevos'} por ${euros(cargosCent)}`
    + (unen.length ? `; ${unen.length} ${unen.length === 1 ? 'nota se une a un cargo' : 'notas se unen a cargos'} que ya estaba${unen.length === 1 ? '' : 'n'} en GoCardless` : '')
    + (parados ? `; ${parados} ${parados === 1 ? 'parada' : 'paradas'}, con su porqué` : '')
    + (sueltosPorId.size ? `; además, GoCardless cobra aparte ${sueltosPorId.size} ${sueltosPorId.size === 1 ? 'cargo suelto' : 'cargos sueltos'} ya creado${sueltosPorId.size === 1 ? '' : 's'} por ${euros(sueltosCent)} (no se repite${sueltosPorId.size === 1 ? '' : 'n'})` : '') + '.'
  return { salen: salen.length, seUnen: unen.length, parados, cargosCent, frase, sueltos: sueltosPorId.size, sueltosCent }
}

/**
 * Lo que la persona confirmó en pantalla tiene que ser lo mismo que sale ahora:
 * si entre la comprobación y el «sí» cambió algo, no se crea nada.
 */
export function confirmacionCuadra(r: Resumen, confirmado: { salen?: unknown; cargos_cent?: unknown } | null | undefined): boolean {
  return !!confirmado && Number(confirmado.salen) === r.salen && Number(confirmado.cargos_cent) === r.cargosCent
}

/** ¿Está esta empresa en la lista del secreto COBRO_GC_REAL (ids separados por comas)? */
export function empresaEnLista(lista: string | null | undefined, empresa: string): boolean {
  return (lista ?? '').split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).includes(empresa.toLowerCase())
}
