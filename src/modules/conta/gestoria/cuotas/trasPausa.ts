// src/modules/conta/gestoria/cuotas/trasPausa.ts
//
// PREV5 (31/12) · «Lo previsto del mes» cuando cobra SUMIED: con las suscripciones de GoCardless pausadas (C4) y algo ya aprobado, la cifra a cobrar es la
// que se aprueba (conta-cobro, «aprobar_vista»), no la de las suscripciones. Antes la pantalla seguía comparando: ninguna cuota tenía suscripción activa
// («90 de 90 no cuadran») y los cargos que Sumied ya había creado en GoCardless para sus notas salían como «fuera de cuota».
// Puro: de las filas de cuotasDelMes, lo que se aprobaría y las notas del mes saca (1) las filas con lo que cobra Sumied, que suman lo mismo que se
// aprueba, y (2) cómo va el cobro: cuánto está ya cargado en GoCardless, a quién le falta y qué cargo sobra. Lo prueba trasPausa.test.ts.
import type { ParaAprobar } from './datos'
import { ESTADOS, type CargoSueltoGc, type FilaCuota } from './cuotasDelMes'

/** Una nota del mes (conta_recibo) o la de un trabajo extra que se cobra aparte (conta_extra_nota, con su extraId). */
export interface NotaConCargo {
  partyId: string
  cliente: string
  numero: string | null
  gcCobroId: string | null
  cent: number
  cargoEl: string | null
  anulada: boolean
  extraId: string | null
}

export interface PorCliente { partyId: string; cliente: string; cent: number; porque: string }
export interface Ordenado { partyId: string; cliente: string; cent: number; conceptos: string[] }
export interface ComoVa {
  totalCent: number
  clientes: number
  cuotas: { n: number; cent: number }
  sueltos: { n: number; cent: number }
  extras: { n: number; cent: number }
  /** Lo que ya está en GoCardless para este mes, de lo que se cobra. */
  cargadoCent: number
  cargadoClientes: number
  primera: string | null
  ultima: string | null
  /** PREV6 · Lo que Sumied HA ORDENADO cobrar y GoCardless va a intentar: cada cliente con su importe. Es la cifra que manda (lo cargado más lo que sobra). */
  ordenadoCent: number
  ordenados: Ordenado[]
  /** A quién no se le cobra porque alguien lo canceló: con su importe y su motivo. No suma en ninguna cifra. */
  noCobrados: PorCliente[]
  /** Lo que se cobraría y todavía no tiene cargo, cliente a cliente. */
  faltan: PorCliente[]
  /** Cargos ya creados que no están en lo que se cobra ahora: el banco los pasará igual. */
  sobran: PorCliente[]
}

/** Un cargo que no se va a cobrar: se canceló, lo denegó el cliente o el banco lo devolvió. */
const SIN_COBRO = new Set(['cancelled', 'customer_approval_denied', 'failed', 'charged_back'])

/** Quien tiene su nota del mes anulada, o su cargo cancelado: no se le cobra porque alguien lo decidió. Se dice, sin pedir que se arregle nada (_conta_cobro_fuera_del_mes). */
export function notasAnuladas(para: Pick<ParaAprobar, 'fuera'> | null): { cliente: string; motivo: string }[] {
  return (para?.fuera ?? []).flatMap((x) => { const m = /su (?:nota(?: NC-[\d-]+)? está anulada|cargo(?: de la nota NC-[\d-]+)? está cancelado)$/.exec(x.motivo); return m ? [{ cliente: x.cliente ?? 'Cliente sin nombre', motivo: m[0] }] : [] })
}

/** ¿Cobra Sumied en este mes? Suscripciones pausadas y algo aprobado: desde ahí manda lo aprobado. */
export const cobraSumied = (para: ParaAprobar | null): para is ParaAprobar => !!para && para.pausada && para.comparada === false

export function filasDeSumied(filas: readonly FilaCuota[], para: ParaAprobar, notas: readonly NotaConCargo[], fuera: readonly { partyId: string }[] = []): FilaCuota[] {
  const deNota = new Set(notas.map((n) => n.gcCobroId).filter(Boolean))
  const clientes = new Map(para.clientes.map((c) => [c.party_id, c]))
  const dejados = new Set(fuera.map((x) => x.partyId))
  const fecha = new Map(notas.filter((n) => !n.anulada && !n.extraId).map((n) => [n.partyId, n.cargoEl]))
  const anulada = new Map(notasAnuladas(para).map((x) => [x.cliente, x.motivo]))
  const suma = new Map<string, number>()
  const modelo = new Map<string, FilaCuota>()
  const salida: FilaCuota[] = []
  for (const f of filas) {
    if (f.clienteId && !modelo.has(f.clienteId)) modelo.set(f.clienteId, f)
    if (f.estado === 'suelto') { if (!deNota.has(f.gcId)) salida.push(f); continue }
    const c = f.clienteId ? clientes.get(f.clienteId) : undefined
    if (f.lineaId && c?.pausada && c.cobrar_cent > 0) {
      suma.set(c.party_id, (suma.get(c.party_id) ?? 0) + (f.sumiedCent ?? 0))
      salida.push({ ...f, estado: 'por_sumied', gcCent: f.sumiedCent, cobrosGc: 1, difCent: 0, fecha: fecha.get(c.party_id) ?? null, motivo: null, igualar: { puede: false } })
    } else if (f.lineaId && f.gcCent === null && (!c || c.pausada)) {
      const suelto = c?.sueltos?.find((s) => s.cent === f.sumiedCent)
      const motivo = f.clienteId && dejados.has(f.clienteId) ? 'Dejado fuera este mes' : anulada.has(f.cliente) ? 'Su nota está anulada o su cargo, cancelado' : suelto ? 'Ya se cobra con un cargo suelto del mismo importe' : 'No entra en el cobro de este mes'
      salida.push({ ...f, estado: 'no_se_cobra', difCent: 0, motivo, igualar: { puede: false } })
    } else salida.push(f)
  }
  const yaEstan = new Set(salida.map((f) => f.gcId))
  const nueva = (partyId: string, cliente: string, x: Pick<FilaCuota, 'clave' | 'estado' | 'concepto' | 'gcCent' | 'fecha' | 'gcId'>): FilaCuota => {
    const m = modelo.get(partyId)
    return { lineaId: null, gcClienteId: m?.gcClienteId ?? null, motivo: null, clienteId: partyId, cliente: m?.cliente ?? cliente, nif: m?.nif ?? null, codigo: m?.codigo ?? null, figura: m?.figura ?? 'Sin NIF',
      baseCent: null, sumiedCent: x.gcCent, difCent: 0, igualar: { puede: false }, propioAntes: null, ...x }
  }
  for (const c of para.clientes) {
    // Lo ya cargado se conserva tal como se aprobó, aunque después cambie su tarifa: la diferencia se dice, y las filas suman lo que se cobra.
    const resto = c.pausada ? c.cobrar_cent - (suma.get(c.party_id) ?? 0) : 0
    if (resto) salida.push(nueva(c.party_id, c.cliente, { clave: `aprobado:${c.party_id}`, estado: 'por_sumied', concepto: suma.has(c.party_id) ? 'Diferencia entre lo aprobado y sus cuotas de ahora' : `${c.conceptos.join(', ') || 'Cuota'} (como se aprobó)`, gcCent: resto, fecha: fecha.get(c.party_id) ?? null, gcId: null }))
    for (const s of c.sueltos ?? []) if (!yaEstan.has(s.gc_id)) salida.push(nueva(c.party_id, c.cliente, { clave: `suelto:${s.gc_id}`, estado: 'suelto', concepto: s.concepto || 'Cargo suelto', gcCent: s.cent, fecha: s.fecha, gcId: s.gc_id }))
    for (const e of c.extras ?? []) salida.push(nueva(c.party_id, c.cliente, { clave: `extra:${e.id}`, estado: 'extra', concepto: e.concepto || 'Trabajo extra', gcCent: e.cent, fecha: e.forma === 'aparte' ? null : fecha.get(c.party_id) ?? null, gcId: null }))
  }
  return salida.sort((x, y) => ESTADOS.indexOf(x.estado) - ESTADOS.indexOf(y.estado) || (x.fecha ?? '9999').localeCompare(y.fecha ?? '9999') || x.cliente.localeCompare(y.cliente, 'es') || x.concepto.localeCompare(y.concepto, 'es'))
}

/** cargos: los de GoCardless del mes sin suscripción (leerCobrosGc), para saber cómo está el de cada nota. */
export function comoVaElCobro(para: ParaAprobar, notas: readonly NotaConCargo[], cargos: readonly CargoSueltoGc[], filas: readonly FilaCuota[] = []): ComoVa {
  const estado = new Map(cargos.map((c) => [c.gcId, c.estado]))
  const vivo = (n: NotaConCargo) => !!n.gcCobroId && !SIN_COBRO.has(estado.get(n.gcCobroId) ?? '')
  const faltan: PorCliente[] = [], sobran: PorCliente[] = []
  let cargadoCent = 0, cargadoClientes = 0
  const fechas = new Set<string>()
  const vistas = new Set<NotaConCargo>()
  const ordenados = new Map<string, Ordenado>()
  const ordena = (partyId: string, cliente: string, cent: number, conceptos: string[]) => {
    const y = ordenados.get(partyId)
    if (cent > 0) ordenados.set(partyId, { partyId, cliente, cent: (y?.cent ?? 0) + cent, conceptos: [...(y?.conceptos ?? []), ...conceptos] })
  }
  for (const c of para.clientes) {
    const aparte = (c.extras ?? []).filter((e) => e.forma === 'aparte')
    const sueltos = (c.sueltos ?? []).reduce((t, x) => t + x.cent, 0)
    for (const x of c.sueltos ?? []) if (x.fecha) fechas.add(x.fecha)
    const total = c.total_cent ?? c.cobrar_cent
    let hecho = sueltos
    const porque: string[] = []
    // Su nota del mes: las cuotas y los trabajos extra que van con ellas. Si aún cobra su suscripción, sus cuotas las pasa GoCardless sola.
    const conNota = total - sueltos - aparte.reduce((t, e) => t + e.cent, 0) - (c.pausada ? 0 : c.cobrar_cent)
    if (!c.pausada) hecho += c.cobrar_cent
    const suyas = notas.filter((n) => n.partyId === c.party_id && !n.extraId)
    const nota = suyas.find((n) => vivo(n)) ?? suyas.find((n) => !n.anulada) ?? suyas[0]
    if (nota && vivo(nota)) {
      vistas.add(nota)
      if (nota.cargoEl) fechas.add(nota.cargoEl)
      hecho += Math.min(nota.cent, conNota)
      if (nota.cent > conNota) sobran.push({ partyId: c.party_id, cliente: c.cliente, cent: nota.cent - conNota, porque: 'su cargo es mayor que lo que se cobra ahora' })
      if (nota.cent < conNota) porque.push('su cargo es menor que lo que se cobra ahora')
    } else if (conNota > 0) {
      porque.push(!nota ? 'no tiene nota de cargo' : nota.anulada ? `su nota${nota.numero ? ` ${nota.numero}` : ''} está anulada` : nota.gcCobroId ? 'su cargo se canceló o vino devuelto' : 'su orden está sin dar')
    }
    for (const e of aparte) {
      const n = notas.find((x) => x.extraId === e.id)
      if (n && vivo(n)) { vistas.add(n); hecho += e.cent; if (n.cargoEl) fechas.add(n.cargoEl) } else porque.push(`trabajo extra que se cobra aparte: ${e.concepto}`)
    }
    if (hecho > 0) cargadoClientes++
    ordena(c.party_id, c.cliente, hecho, [...(c.cobrar_cent > 0 ? c.conceptos : []), ...(c.sueltos ?? []).map((x) => x.concepto || 'Cargo suelto'), ...(c.extras ?? []).map((x) => `${x.concepto || 'Trabajo extra'} (trabajo extra)`)])
    cargadoCent += hecho
    if (total > hecho) faltan.push({ partyId: c.party_id, cliente: c.cliente, cent: total - hecho, porque: porque.join('; ') })
  }
  // Lo que GoCardless cobra a quien no tiene ficha entra en el total y ya está en GoCardless.
  const sinFicha = Math.max(0, para.total_cent - para.clientes.reduce((t, c) => t + (c.total_cent ?? c.cobrar_cent), 0))
  cargadoCent += sinFicha
  ordena('sin-ficha', 'Clientes sin ficha en Sumied', sinFicha, ['Suscripciones de GoCardless'])
  // Un cargo vivo que ya no está en lo que se cobra (una baja después de cargar, o dos cargos del mismo cliente): se dice con su nombre.
  for (const n of notas) if (vivo(n) && !vistas.has(n)) sobran.push({ partyId: n.partyId, cliente: n.cliente, cent: n.cent, porque: 'su cargo ya está creado y no entra en lo que se cobra ahora' })
  for (const x of sobran) ordena(x.partyId, x.cliente, x.cent, ['Orden que no está en el cobro de ahora'])
  const conCuota = new Set(filas.filter((f) => f.lineaId).map((f) => f.clienteId))
  const noCobrados = notasAnuladas(para).map((x) => {
    const n = notas.find((y) => y.cliente === x.cliente && !y.extraId)
    const que = n?.anulada ? 'su nota de cargo se anuló' : 'su orden de cobro se canceló'
    return { partyId: n?.partyId ?? x.cliente, cliente: x.cliente, cent: n?.cent ?? 0, porque: `${n && filas.length && !conCuota.has(n.partyId) ? 'ya no tiene cuota y ' : ''}${que}` }
  })
  const d = para.desglose ?? { cuotas: { n: para.n_cuotas, cent: para.total_cent }, sueltos: { n: 0, cent: 0 }, extras: { n: 0, cent: 0 } }
  const orden = [...fechas].sort(), porNombre = (a: { cliente: string }, b: { cliente: string }) => a.cliente.localeCompare(b.cliente, 'es')
  return { totalCent: para.total_cent, clientes: para.n, cuotas: d.cuotas, sueltos: d.sueltos, extras: d.extras, cargadoCent, cargadoClientes,
    ordenadoCent: [...ordenados.values()].reduce((t, x) => t + x.cent, 0), ordenados: [...ordenados.values()].sort(porNombre),
    primera: orden[0] ?? null, ultima: orden.at(-1) ?? null, noCobrados: noCobrados.sort(porNombre), faltan: faltan.sort(porNombre), sobran: sobran.sort(porNombre) }
}
