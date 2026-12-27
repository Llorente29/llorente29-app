// src/modules/conta/laboral/nominas/nominas.ts
//
// NOM2d · Las cuentas y las palabras de Laboral › Nóminas, sin React ni base.
// Norma de Julio (21/12): una cifra principal y un desglose que la sume a la vista.

import { eurosExactos as euros } from '@/modules/conta/lib/formato'

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export interface Mes { anio: number; mes: number }

export const nombreMes = (m: Mes): string => MESES[m.mes - 1]
export const tituloMes = (m: Mes): string => `${MESES[m.mes - 1][0].toUpperCase()}${MESES[m.mes - 1].slice(1)} ${m.anio}`
export const claveMes = (m: Mes): string => `${m.anio}-${String(m.mes).padStart(2, '0')}`
export const sumaMeses = (m: Mes, n: number): Mes => {
  const t = m.anio * 12 + (m.mes - 1) + n
  return { anio: Math.floor(t / 12), mes: (t % 12) + 1 }
}
/** El mes de la dirección, dentro de lo que se calcula (de 12/2023 al que viene); si no, el de hoy. */
export function leerMesDe(texto: string | null, hoy: Date): Mes {
  const actual: Mes = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 }
  const p = /^(20\d\d)-(0[1-9]|1[0-2])$/.exec(texto ?? '')
  if (!p) return actual
  const m = { anio: Number(p[1]), mes: Number(p[2]) }
  return claveMes(m) < '2023-12' || claveMes(m) > claveMes(sumaMeses(actual, 1)) ? actual : m
}

// ── Lo que devuelve nom_mes_ver ──
export interface Fila {
  recibo_id: string | null
  employee_id: string
  contrato_id: string | null
  nombre: string
  contrato: string | null
  cambios: string[]
  calculado: boolean | null
  provisional: boolean | null
  motivos: string[] | null
  avisos: string[] | null
  dias: number | null
  devengado: number | null
  ss_trabajador: number | null
  irpf: number | null
  otros: number | null
  liquido: number | null
  ss_empresa: number | null
  pago_delegado: number | null
  coste: number | null
}
export interface Totales { devengado: number; ss_trabajador: number; irpf: number; otros: number; liquido: number; ss_empresa: number; pago_delegado: number; coste: number }
export interface LineaImporte { codigo: string; nombre: string; clase: string; importe: number }
export interface PersonaAnterior { employee_id: string; devengado: number; ss_trabajador: number; irpf: number; otros: number; liquido: number; retencion: number | null; lineas: LineaImporte[] }
export interface VistaMes {
  estado: 'borrador' | 'revisado' | 'aprobado' | 'cerrado' | null
  oficial: boolean
  sin_empresa: number
  puede_modificar: boolean
  recibos: number
  personas: number
  calculados: number
  sin_calcular: number
  por_calcular: number
  cambiados: number
  provisionales: number
  calculado_at: string | null
  totales: Totales
  filas: Fila[]
  anterior: { anio: number; mes: number; personas: PersonaAnterior[] } | null
}
/** Lo que se sabe de cada recibo calculado del mes, para explicar qué ha cambiado. */
export interface DelRecibo { retencion: number | null; lineas: LineaImporte[] }

export const calculadas = (v: VistaMes): Fila[] => v.filas.filter((f) => f.calculado === true)
export const fuera = (v: VistaMes): Fila[] => v.filas.filter((f) => f.calculado !== true)

const cent = (n: number): number => Math.round(n * 100)
/** Las cuatro partes del bruto, que lo suman al céntimo. */
export function partesDelBruto(t: Pick<Totales, 'liquido' | 'ss_trabajador' | 'irpf' | 'otros'>) {
  return [
    { id: 'liquido' as const, texto: 'Líquido', importe: t.liquido },
    { id: 'ss_trabajador' as const, texto: 'Su Seguridad Social', importe: t.ss_trabajador },
    { id: 'irpf' as const, texto: 'IRPF', importe: t.irpf },
    { id: 'otros' as const, texto: 'Otros descuentos', importe: t.otros },
  ]
}
export type Parte = ReturnType<typeof partesDelBruto>[number]['id']
export const cuadraElBruto = (t: Totales): boolean => partesDelBruto(t).reduce((s, p) => s + cent(p.importe), 0) === cent(t.devengado)

/** «1.234,56 €» partido en euros y céntimos, para la cifra grande. */
export function cifraGrande(n: number): [string, string] {
  const [e, c] = euros(n).replace(/\s*€/, '').split(',')
  return [e, c ?? '00']
}

const coma = (n: number): string => String(n).replace('.', ',')

/** Qué ha cambiado contra el mes anterior, en palabras. Con varios contratos, por persona. */
export function contraElAnterior(v: VistaMes, del: ReadonlyMap<string, DelRecibo>, persona: string): string {
  const suyas = v.filas.filter((f) => f.employee_id === persona)
  const porRecalcular = [...new Set(suyas.flatMap((f) => f.cambios))]
  if (porRecalcular.length) return `${porRecalcular.join(' ')} Esta cifra es la de antes.`
  if (!v.anterior) return 'Es el primer mes calculado: no hay con qué comparar.'
  const antes = v.anterior.personas.find((p) => p.employee_id === persona)
  const mes = MESES[v.anterior.mes - 1]
  if (!antes) return `En ${mes} no se calculó.`
  const hechas = suyas.filter((f) => f.calculado === true)
  const ahora = hechas.reduce((s, f) => s + cent(f.liquido ?? 0), 0)
  const d = ahora - cent(antes.liquido)
  if (d === 0) return 'Cobra lo mismo.'
  const causas: string[] = []
  const lineas = new Map<string, { nombre: string; antes: number; ahora: number }>()
  const de = (l: LineaImporte) => {
    const k = `${l.clase}:${l.codigo}`
    let x = lineas.get(k)
    if (!x) { x = { nombre: l.nombre, antes: 0, ahora: 0 }; lineas.set(k, x) }
    return x
  }
  for (const l of antes.lineas) de(l).antes += cent(l.importe)
  let retencion: number | null = null
  for (const f of hechas) {
    const r = f.recibo_id ? del.get(f.recibo_id) : undefined
    if (!r) continue
    retencion = r.retencion ?? retencion
    for (const l of r.lineas) de(l).ahora += cent(l.importe)
  }
  if (retencion !== null && antes.retencion !== null && retencion !== Number(antes.retencion)) {
    causas.push(`la retención ${retencion > antes.retencion ? 'sube' : 'baja'} del ${coma(Number(antes.retencion))} % al ${coma(retencion)} %`)
  }
  // Las líneas que más se han movido, con su importe.
  const movidas = [...lineas.values()].map((x) => ({ ...x, d: x.ahora - x.antes })).filter((x) => x.d !== 0).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
  for (const x of movidas.slice(0, 2)) causas.push(`«${x.nombre}» ${x.d > 0 ? 'sube' : 'baja'} ${euros(Math.abs(x.d) / 100)}`)
  const cabeza = `Cobra ${euros(Math.abs(d) / 100)} ${d > 0 ? 'más' : 'menos'}`
  return causas.length ? `${cabeza}: ${causas.join(' y ')}.` : `${cabeza}.`
}

/** Los pasos del mes y en cuál está. */
export const PASOS = [
  { id: 'borrador', nombre: 'Borrador', texto: 'Se calcula y se corrige' },
  { id: 'revisado', nombre: 'Revisado', texto: 'Alguien lo ha mirado entero' },
  { id: 'aprobado', nombre: 'Aprobado', texto: 'Sin nada provisional' },
  { id: 'cerrado', nombre: 'Cerrado', texto: 'Queda guardado' },
] as const

// ── Confirmar antes de calcular (nom_confirmar_ver) ──
export interface Concepto { id: string; codigo: string; nombre: string; importe: number; periodicidad: 'mes' | 'paga'; origen: string; copiado: boolean; toca: boolean; desde: string; hasta: string }
export interface Retencion { cegid: string | null; pedida: string | null; confirmada: string | null; minimo: string | null; maximo: string | null }
export interface PorConfirmar {
  employee_id: string
  contrato_id: string
  nombre: string
  contrato: string | null
  desde: string
  hasta: string
  condicion: { puesto: string | null; jornada: string | null; coef_parcial: string | null; cuenta_cotizacion: string | null } | null
  retencion: Retencion
  falta_base: boolean
  conceptos: Concepto[]
}
export interface Actividad { version: '2009' | '2025'; codigo: string; cuenta: string; desde: string }
export interface VistaConfirmar { puede_modificar: boolean; personas: PorConfirmar[]; actividades: Actividad[] }

export const sueldoPendiente = (p: PorConfirmar): boolean => p.falta_base || p.conceptos.some((c) => c.toca)
export const retencionPendiente = (p: PorConfirmar): boolean => p.retencion.confirmada === null

/** La que se propone: la mayor entre la última de Cegid y la que ha pedido. Nulo si no hay ninguna. */
export function retencionPropuesta(r: Retencion): string | null {
  const hay = [r.cegid, r.pedida].filter((x): x is string => x !== null)
  return hay.length ? hay.reduce((a, b) => (Number(b) > Number(a) ? b : a)) : null
}
export function deDondeLaRetencion(r: Retencion): string {
  if (r.confirmada !== null) return 'Confirmada.'
  const p = retencionPropuesta(r)
  if (p === null) return 'No hay ninguna: escríbela.'
  if (r.pedida !== null && p === r.pedida && r.pedida !== r.cegid) return r.cegid !== null ? `La ha pedido la persona. Cegid llevaba el ${coma(Number(r.cegid))} %.` : 'La ha pedido la persona.'
  return 'La última de Cegid.'
}

/** El bruto de un mes entero sin pagas: lo de cada mes, con lo que rige el último día. */
export function sueldoAlMes(p: PorConfirmar): number {
  const ultimos = new Map<string, Concepto>()
  for (const c of p.conceptos) if (c.periodicidad === 'mes') {
    const x = ultimos.get(c.codigo)
    if (!x || c.desde > x.desde) ultimos.set(c.codigo, c)
  }
  return [...ultimos.values()].reduce((s, c) => s + cent(c.importe), 0) / 100
}
/** Dos sueldos base a la vez: hay que decidir cuál vale. */
export function dudaDeSueldo(p: PorConfirmar): boolean {
  const bases = p.conceptos.filter((c) => c.codigo.toLowerCase() === 'salario_base')
  return bases.some((a, i) => bases.some((b, j) => j > i && a.desde <= b.hasta && b.desde <= a.hasta))
}
/** Se puede confirmar sin escribir nada: tiene sueldo, sin dudas, y una retención que proponer. */
export const sinDudas = (p: PorConfirmar): boolean =>
  (sueldoPendiente(p) || retencionPendiente(p)) && !p.falta_base && p.conceptos.length > 0 && !dudaDeSueldo(p) && (!retencionPendiente(p) || retencionPropuesta(p.retencion) !== null)

export const versionCnae = (anio: number): '2009' | '2025' => (anio >= 2026 ? '2025' : '2009')
export const cuentas = (v: VistaConfirmar): string[] => [...new Set(v.personas.map((p) => p.condicion?.cuenta_cotizacion).filter((x): x is string => !!x))].sort()
export const actividadDe = (v: VistaConfirmar, cuenta: string, anio: number): Actividad | null =>
  v.actividades.find((a) => a.cuenta === cuenta && a.version === versionCnae(anio)) ?? null

/** Cuántos datos hay por confirmar y cuántos son: una actividad por cuenta, y sueldo y retención por contrato. */
export function cuentaDeDatos(v: VistaConfirmar, anio: number) {
  const cs = cuentas(v)
  const actividad = cs.filter((c) => !actividadDe(v, c, anio)).length
  const sueldos = v.personas.filter(sueldoPendiente).length
  const retenciones = v.personas.filter(retencionPendiente).length
  const total = cs.length + v.personas.length * 2
  return { actividad, sueldos, retenciones, pendientes: actividad + sueldos + retenciones, total, cuentas: cs.length, contratos: v.personas.length }
}

/** «1.480,00», «1480» o «14,5» → número; nulo si no se entiende. */
export function leerNumero(t: string): number | null {
  const m = /^\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?\s*(?:€|%)?\s*$/.exec(t)
  return m ? Number(`${m[1].replace(/\./g, '')}.${m[2] ?? '0'}`) : null
}

/** Lo que se manda a nom_confirmar: todos los trozos tal como se ven, con lo que se haya cambiado. */
export function loQueSeManda(p: PorConfirmar, cambios: { importes?: Record<string, number>; base?: number; retencion?: number | null }) {
  const clave = (c: Concepto) => `${c.id}|${c.desde}`
  const sueldo: { id?: string; desde?: string; importe: string }[] = p.conceptos.map((c) => ({ id: c.id, desde: c.desde, importe: String(cambios.importes?.[clave(c)] ?? c.importe) }))
  if (cambios.base !== undefined) sueldo.push({ importe: String(cambios.base) })
  const ret = cambios.retencion ?? (p.retencion.confirmada !== null ? null : retencionPropuesta(p.retencion))
  return { employee_id: p.employee_id, contrato_id: p.contrato_id, sueldo, ...(ret === null || ret === undefined ? {} : { retencion: String(ret) }) }
}

/** El color de cada parte del bruto en la barra. */
export const TONO: Record<Parte, string> = { liquido: 'ok', ss_trabajador: 'sol', irpf: 'falta', otros: 'azul' }
