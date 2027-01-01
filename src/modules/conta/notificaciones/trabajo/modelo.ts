// src/modules/conta/notificaciones/trabajo/modelo.ts
//
// NOT5 · Lo que decide «Mi trabajo» y las vistas de Cartas sin leer nada: qué toca hacer en cada carta, cuál va primero, qué cifra manda y en qué
// día o semana cae cada una. Los días, en hora de Madrid. Nada se queda fuera: lo que no tiene fecha y lo que ya pasó salen aparte (regla 7).
import { diaMadrid } from '@/modules/conta/certificados/modelo'
import { claseDe, compararLiquidacion, datosDe, euros, repartirProveedor, retenerSueldo, type Comprobacion } from '../comprobar/modelo'
import type { Fuera } from '@/modules/conta/crm/equipo/horarios'
import { dia, noPideNada, ordenar, pendiente, plazo, type Notificacion, type Prisa } from '../modelo'

/** Lo que le toca a la persona en esta carta, y lo que dice el botón que la lleva allí. */
export function toca(n: Pick<Notificacion, 'party_id' | 'estado' | 'plazo_hasta'> & Partial<Pick<Notificacion, 'tipo' | 'origen' | 'asunto' | 'detalle' | 'propuesta' | 'calculo'>>): { que: string; boton: string } {
  if (!n.party_id) return { que: 'Decir de qué cliente es', boton: 'Ver de quién es' }
  if (n.estado === 'por_revisar') return noPideNada(n) ? { que: 'Comprobar que no hay que contestarla', boton: 'Comprobarla' } : n.calculo?.que === 'recurso' ? { que: 'Decidir si se recurre. La carta no obliga a contestar', boton: 'Verla' } : { que: n.propuesta?.plazo ? `Confirmar el plazo: la carta dice «${n.propuesta.plazo}»` : 'Ponerle el plazo', boton: 'Poner el plazo' }
  if (n.estado === 'sin_abrir') return { que: 'Abrirla en la sede del organismo y apuntar su plazo', boton: 'Ver cómo abrirla' }
  if (n.estado === 'caducada') return { que: 'Abrirla y ponerle el plazo: ya está corriendo', boton: 'Poner el plazo' }
  if (n.tipo === 'embargo' && n.plazo_hasta) return { que: 'Revisar cuánto hay que retener y contestarla', boton: 'Revisarla' }
  return n.plazo_hasta ? { que: 'Compararla con sus libros y contestarla', boton: 'Seguir' } : { que: 'No hay que contestarla: archivarla cuando esté vista', boton: 'Verla' }
}

/** AUS1 · Quién está fuera hoy (vacaciones, baja, permiso…) y quién le cubre, tal como lo dice Equipo › Horarios. Estar fuera de horario no cuenta. */
export type Ausencias = ReadonlyMap<string, { texto: string; cubre: string | null }>
export const ausentes = (fuera: readonly Fuera[] | undefined): Ausencias =>
  new Map((fuera ?? []).filter((f) => f.motivo === 'ausencia').map((f) => [f.user_id, { texto: f.texto, cubre: f.cubre }]))
const NADIE: Ausencias = new Map()

export interface Cola { mias: Notificacion[]; sinDueno: Notificacion[]; todas: Notificacion[]; sinSuplente: Notificacion[] }
/** Lo pendiente, por lo que vence antes: lo de esta persona (y lo de quien cubre hoy), lo que no lleva nadie, lo de quien está fuera sin que nadie le cubra, y todo. */
export function cola(filas: readonly Notificacion[], yo: string | null, fuera: Ausencias = NADIE): Cola {
  const todas = ordenar(filas.filter((f) => pendiente(f.estado)))
  return { todas, mias: yo ? todas.filter((f) => f.responsable_id === yo || (!!f.responsable_id && fuera.get(f.responsable_id)?.cubre === yo)) : [], sinDueno: todas.filter((f) => !f.responsable_id),
    sinSuplente: todas.filter((f) => { const a = f.responsable_id && f.responsable_id !== yo ? fuera.get(f.responsable_id) : undefined; return !!a && !a.cubre }) }
}

const n1 = (n: number, una: string, varias: string) => (n === 1 ? una : `${n.toLocaleString('es-ES')} ${varias}`)
/** El titular de la página: lo que hay que saber antes de leer nada más. */
export function titular(filas: readonly Notificacion[], ahora: Date, todo: boolean): string {
  const vencidas = filas.filter((f) => f.estado === 'por_revisar' && f.calculo?.pasada).length
  const urgentes = filas.filter((f) => plazo(f, ahora).prisa === 'falta').length
  if (!filas.length) return todo ? 'No hay ninguna carta pendiente' : 'No llevas ninguna carta pendiente'
  if (vencidas) return n1(vencidas, 'Hay una carta que puede estar vencida', 'cartas pueden estar vencidas')
  if (urgentes) return n1(urgentes, 'Hay una carta que no puede esperar', 'cartas no pueden esperar')
  return `${n1(filas.length, todo ? 'Hay una carta' : 'Tienes una carta', 'cartas pendientes')}${filas.length === 1 ? ' pendiente' : ''}, sin prisa hoy`
}

/** La cifra que manda en una carta comprobada, si hay una sola que de verdad resuma lo que pasa. */
export function cifra(tipo: string, c: Comprobacion | undefined): { etiqueta: string; valor: string; nota: string } | null {
  if (!c) return null
  const d = datosDe(c), clase = claseDe(tipo, d)
  if (clase === 'sueldo') {
    const liquido = d.liquido ?? c.trabajador?.nomina?.liquido ?? null
    if (liquido === null || !c.smi) return null
    return { etiqueta: 'Retener al mes', valor: euros(retenerSueldo(liquido, c.smi.valor, d.pagas ?? 'aparte', d.embargo?.importe ?? null).total), nota: `de un líquido de ${euros(liquido)}` }
  }
  if (clase === 'creditos' && c.empresa && d.embargo?.deudor_nif) {
    const r = repartirProveedor(c.facturas, d.embargo.importe ?? null, c.hoy)
    return { etiqueta: 'Retener al proveedor', valor: euros(r.retener), nota: `se le deben ${euros(r.debe)}` }
  }
  if (clase === 'liquidacion') {
    const distintas = compararLiquidacion(d, c.declaraciones).filter((f) => f.diferencia)
    // Con varias casillas distintas no se suman: la cuota y las bases no son lo mismo, y saldría una cifra falsa.
    if (distintas.length === 1) return { etiqueta: 'Hacienda cambia', valor: euros(distintas[0].diferencia), nota: distintas[0].concepto }
  }
  return null
}

const suma = (dia: string, n: number): string => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** 1 lunes … 7 domingo. */
const semanal = (d: string): number => new Date(`${d}T12:00:00Z`).getUTCDay() || 7
export const lunes = (d: string): string => suma(d, 1 - semanal(d))
export const esFinde = (d: string): boolean => semanal(d) > 5
const CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
/** «Jue 31». */
export const diaCorto = (d: string): string => `${CORTO[semanal(d) - 1]} ${Number(d.slice(8))}`

/** Los cinco próximos días entre semana, con cuántas vencen en cada uno. Lo que cae en fin de semana cuenta en el viernes de antes. */
export function proximos(filas: readonly Notificacion[], ahora: Date): { dia: string; n: number; prisa: Prisa }[] {
  const hoy = diaMadrid(ahora), dias: string[] = []
  for (let d = hoy; dias.length < 5; d = suma(d, 1)) if (!esFinde(d)) dias.push(d)
  return dias.map((d) => {
    const suyas = filas.filter((f) => { const x = dia(f); return !!x && (x === d || (semanal(d) === 5 && (x === suma(d, 1) || x === suma(d, 2)))) })
    const p = suyas.map((f) => plazo(f, ahora).prisa)
    return { dia: d, n: suyas.length, prisa: !suyas.length ? 'nada' : p.includes('falta') ? 'falta' : p.includes('duda') ? 'duda' : 'normal' }
  })
}

export interface Semanas { sinFecha: Notificacion[]; dias: { dia: string; filas: Notificacion[] }[]; despues: Notificacion[] }
/** Tres semanas desde el lunes de esta, y aparte lo que no tiene fecha o ya se pasó, y lo que vence más adelante. */
export function semanas(filas: readonly Notificacion[], ahora: Date): Semanas {
  const hoy = diaMadrid(ahora), desde = lunes(hoy), fin = suma(desde, 21), vivas = ordenar(filas.filter((f) => pendiente(f.estado)))
  const sale = (f: Notificacion): string | null => { const d = dia(f); return !d || d < hoy || f.estado === 'caducada' ? null : d }
  return {
    sinFecha: vivas.filter((f) => !sale(f)),
    dias: Array.from({ length: 21 }, (_, i) => { const d = suma(desde, i); return { dia: d, filas: vivas.filter((f) => sale(f) === d) } }),
    despues: vivas.filter((f) => { const d = sale(f); return !!d && d >= fin }),
  }
}

export interface FilaPersona { id: string | null; nombre: string; total: number; ya: Notificacion[]; esta: Notificacion[]; despues: Notificacion[] }
/** Quién lleva qué: lo que ya corre o vence esta semana, la que viene y lo demás. Primero lo que no lleva nadie; quien no lleva ninguna, al final. */
export function porPersona(filas: readonly Notificacion[], personas: readonly { user_id: string; nombre: string }[], ahora: Date): FilaPersona[] {
  const l = lunes(diaMadrid(ahora)), prox = suma(l, 7), otra = suma(l, 14), vivas = ordenar(filas.filter((f) => pendiente(f.estado)))
  const nombres = new Map<string, string>(personas.map((p) => [p.user_id, p.nombre]))
  // Quien ya no está en el equipo y aún lleva alguna sale igual.
  for (const f of vivas) if (f.responsable_id && !nombres.has(f.responsable_id)) nombres.set(f.responsable_id, f.responsable ?? 'Alguien que ya no está')
  const fila = (id: string | null, nombre: string): FilaPersona => {
    const suyas = vivas.filter((f) => f.responsable_id === id), cuando = (f: Notificacion) => { const d = dia(f); return f.estado === 'por_revisar' || f.estado === 'caducada' ? '' : d ?? '9999' }
    return { id, nombre, total: suyas.length, ya: suyas.filter((f) => cuando(f) < prox), esta: suyas.filter((f) => cuando(f) >= prox && cuando(f) < otra), despues: suyas.filter((f) => cuando(f) >= otra) }
  }
  const nadie = fila(null, 'Sin nadie que la lleve')
  const gente = [...nombres].map(([id, nombre]) => fila(id, nombre)).sort((a, b) => Number(!a.total) - Number(!b.total) || a.nombre.localeCompare(b.nombre, 'es'))
  return [...(nadie.total ? [nadie] : []), ...gente]
}

/** Las que han entrado en las últimas 24 horas. */
export const recientes = (filas: readonly Notificacion[], ahora: Date): Notificacion[] => filas.filter((f) => ahora.getTime() - Date.parse(f.creado_at) < 86_400_000)
