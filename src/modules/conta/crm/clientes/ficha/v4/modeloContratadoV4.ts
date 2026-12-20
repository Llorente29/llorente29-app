// src/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4.ts
//
// Ficha v4 con datos reales (19/12) · «Al mes» y «Contratado» con UNA sola fuente (regla 30). En producción, con un cliente
// real, arriba salía «Al mes 435,60 €» (la última nota de cargo) y a la derecha «Contratado 832,79 €/mes» (la suma de sus
// suscripciones de GoCardless, que se pausan desde el 4/01): dos cifras para lo mismo. Y Contratado listaba doce líneas
// crudas (tres «Servicios Contables - Fiscal», seis «Gestión laboral»…), una por suscripción.
//
// Ahora las dos salen de aquí:
//   · con nota de cargo, lo contratado son las líneas de la última nota (lo que de verdad se cobra), y la cifra es la de la
//     nota (cobrar_cent, si no total_cent: la misma que daba cifraPaga);
//   · sin nota, las cuotas activas de GoCardless (cuotasDe), y la cifra es su suma, «según contrato».
// Y en los dos casos, UNA LÍNEA POR SERVICIO con su total, y el detalle (cuántas cuotas, cuántos trabajadores, «18 × 24,20 €»)
// en gris. Si la otra fuente dice otra cosa, no se esconde: va en una línea gris debajo («Las cuotas de GoCardless suman…»).
// Lo PURO, sin React ni base: se prueba en tests/unit/modules/conta/crm/fichaV4DatosReales.test.ts.
import type { CuotasContratado } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'

/** Lo que se usa de una línea de la nota de cargo (LineaDeRecibo de supabase/functions/_shared/cobro/recibo.ts). */
export interface LineaNotaV4 { texto: string; importeCent: number | null; cuenta: string; trabajadores: readonly unknown[] | null }
/** Lo que se usa de una nota de cargo guardada (conta_recibo). */
export interface NotaV4 { mes: string; numero: string | null; estado: string; lineas: readonly LineaNotaV4[] | null; total_cent: number; cobrar_cent: number | null; company_id?: string | null }

export interface ServicioContratado {
  servicio: string
  alMesCent: number
  /** En gris: «6 cuotas», «4 trabajadores», «18 × 24,20 €»; null si es una sola línea sin más. */
  detalle: string | null
  /** Alguna línea sin precio (no se suma, y se dice). */
  sinPrecio: boolean
}

export interface ContratadoFicha {
  origen: 'nota' | 'cuotas' | null
  /** LA cifra: la de «Al mes» en la cabecera y la del total de Contratado. null: no hay ni nota ni cuotas. */
  alMesCent: number | null
  servicios: ServicioContratado[]
  /** De dónde sale, para el tooltip: «Nota de cargo de noviembre · SC-2026-0012» o «Según contrato: sus cuotas». */
  deDonde: string | null
  /** La otra fuente, si dice otra cosa (más de 1 €): una frase gris, nunca escondida. */
  otraFuente: string | null
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesEnPalabras = (mes: string) => { const [, m] = mes.split('-').map(Number); return MESES[(m ?? 1) - 1] ?? mes }
const pl = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
/** Un importe de la ficha v4: entero sin decimales («185 €»), con céntimos solo si los tiene («24,20 €»). */
export const eurV4 = (cent: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: cent % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cent / 100)} €`
const eurMes = (cent: number) => `${eurV4(cent)}/mes`

/** La última nota que cuenta (no cancelada) de UNA empresa: la más reciente con número; si ninguna lo tiene, la más reciente. */
export function ultimaNotaV4<N extends NotaV4>(notas: readonly N[]): N | null {
  const vivas = notas.filter((n) => n.estado !== 'cancelado').sort((a, b) => (a.mes < b.mes ? 1 : a.mes > b.mes ? -1 : 0))
  return vivas.find((n) => !!n.numero) ?? vivas[0] ?? null
}

/**
 * Las notas del último mes vivo, UNA por empresa (company_id): un cliente puede tener nota de cargo de varias empresas del
 * despacho en el mismo mes (conta_recibo), y «Al mes» es la suma de todas, no la de una sola.
 */
export function notasDelUltimoMes<N extends NotaV4>(notas: readonly N[]): N[] {
  const vivas = notas.filter((n) => n.estado !== 'cancelado')
  const mes = vivas.map((n) => n.mes).sort().pop()
  if (!mes) return []
  const por = new Map<string, N[]>()
  for (const n of vivas.filter((x) => x.mes === mes)) {
    const k = n.company_id ?? ''
    por.set(k, [...(por.get(k) ?? []), n])
  }
  return [...por.values()].map((ns) => ultimaNotaV4(ns)).filter((n): n is N => !!n)
}

/** El texto de una línea sin su « · N trabajadores» del final (recibo.ts lo añade): así se agrupa por servicio. */
export const servicioDeLinea = (texto: string) => texto.replace(/ · \d+ trabajador(es)?$/, '').trim()

/** Las líneas de una nota, una por servicio (por su texto), con su total y el detalle en gris. */
export function serviciosDeNota(lineas: readonly LineaNotaV4[]): ServicioContratado[] {
  const por = new Map<string, { cent: number; n: number; trab: number; cuentas: string[]; sinPrecio: boolean }>()
  for (const l of lineas) {
    const k = servicioDeLinea(l.texto) || 'Servicio'
    const x = por.get(k) ?? { cent: 0, n: 0, trab: 0, cuentas: [], sinPrecio: false }
    x.n += 1
    if (l.importeCent == null) x.sinPrecio = true
    else x.cent += l.importeCent
    x.trab += l.trabajadores?.length ?? 0
    if (l.cuenta?.trim()) x.cuentas.push(l.cuenta.trim())
    por.set(k, x)
  }
  return [...por.entries()].map(([servicio, x]): ServicioContratado => {
    const partes = [
      x.trab ? pl(x.trab, 'trabajador', 'trabajadores') : null,
      x.n > 1 ? pl(x.n, 'línea', 'líneas') : x.cuentas[0] && x.cuentas[0] !== eur2(x.cent) ? x.cuentas[0] : null,
      x.sinPrecio ? 'sin precio' : null,
    ].filter(Boolean)
    return { servicio, alMesCent: x.cent, detalle: partes.length ? partes.join(' · ') : null, sinPrecio: x.sinPrecio }
  }).sort((a, b) => b.alMesCent - a.alMesCent || a.servicio.localeCompare(b.servicio, 'es'))
}

/** Las cuotas de GoCardless, una por servicio: «6 cuotas» en gris (y cuántos trabajadores, si se sabe). */
export function serviciosDeCuotas(c: CuotasContratado, trabajadores: ReadonlyMap<string, number> = new Map()): ServicioContratado[] {
  const por = new Map<string, { cent: number; n: number }>()
  for (const f of c.filas) {
    const x = por.get(f.servicio) ?? { cent: 0, n: 0 }
    x.cent += f.alMesCent; x.n += 1
    por.set(f.servicio, x)
  }
  return [...por.entries()].map(([servicio, x]): ServicioContratado => {
    const t = trabajadores.get(servicio) ?? 0
    const partes = [t ? pl(t, 'trabajador', 'trabajadores') : null, x.n > 1 ? pl(x.n, 'cuota', 'cuotas') : null].filter(Boolean)
    return { servicio, alMesCent: x.cent, detalle: partes.length ? partes.join(' · ') : null, sinPrecio: false }
  }).sort((a, b) => b.alMesCent - a.alMesCent || a.servicio.localeCompare(b.servicio, 'es'))
}

/** LA cifra de «Al mes» y de Contratado, y sus servicios. `cuotas` null: aún se están leyendo. */
export function contratadoDeFicha(notas: readonly NotaV4[] | null, cuotas: CuotasContratado | null, trabajadores?: ReadonlyMap<string, number>): ContratadoFicha {
  const del = notas ? notasDelUltimoMes(notas) : []
  const cuotasCent = cuotas && cuotas.filas.length ? cuotas.totalCent : null
  if (del.length) {
    const cent = del.reduce((t, n) => t + (n.cobrar_cent ?? n.total_cent), 0)
    const servicios = serviciosDeNota(del.flatMap((n) => n.lineas ?? []))
    const otra = cuotasCent != null && Math.abs(cuotasCent - cent) > 100
      ? `Las cuotas de GoCardless suman ${eurMes(cuotasCent)}: se cobra lo de la nota de cargo.` : null
    const numeros = del.map((n) => n.numero).filter(Boolean)
    const deDonde = `${del.length > 1 ? `${del.length} notas de cargo` : 'Nota de cargo'} de ${mesEnPalabras(del[0].mes)}${numeros.length ? ` · ${numeros.join(', ')}` : ''}`
    return { origen: 'nota', alMesCent: cent, servicios, deDonde, otraFuente: otra }
  }
  if (cuotas && cuotas.filas.length) {
    return { origen: 'cuotas', alMesCent: cuotas.totalCent, servicios: serviciosDeCuotas(cuotas, trabajadores), deDonde: 'Según contrato: aún no hay nota de cargo, es la suma de sus cuotas', otraFuente: null }
  }
  return { origen: null, alMesCent: null, servicios: [], deDonde: null, otraFuente: null }
}

/** Cuántos trabajadores distintos tiene cada servicio en sus líneas vivas (conta_linea.employee_id o empleado_nombre). */
export function trabajadoresPorServicio(lineas: readonly { servicio_id: string | null; baja_el: string | null; employee_id?: string | null; empleado_nombre?: string | null }[],
  servicios: ReadonlyMap<string, string>): Map<string, number> {
  const por = new Map<string, Set<string>>()
  for (const l of lineas) {
    const quien = l.employee_id || l.empleado_nombre?.trim()
    const nombre = l.servicio_id ? servicios.get(l.servicio_id) : null
    if (l.baja_el || !quien || !nombre) continue
    por.set(nombre, (por.get(nombre) ?? new Set()).add(quien))
  }
  return new Map([...por.entries()].map(([k, v]) => [k, v.size]))
}

/** «Cliente desde»: la fecha más antigua entre la suscripción más antigua y la primera factura (AAAA-MM-DD), o null. */
export const desdeReal = (suscripcion: string | null, primeraFactura: string | null): string | null =>
  [suscripcion, primeraFactura].filter((x): x is string => !!x && /^\d{4}-\d{2}-\d{2}/.test(x)).sort()[0]?.slice(0, 10) ?? null

/**
 * Revisión 2 (20/12) · Las filas de la tabla «Lo contratado»: el total es SIEMPRE la suma de sus filas. Si lo que cobra la
 * nota (cobrar_cent, la cifra de la cabecera) y la suma de sus líneas difieren (un descuento, un redondeo, una línea sin
 * precio), sale una fila más, «Ajuste de la nota de cargo» (alMesCent − Σ líneas), a la vista y nunca escondida.
 */
export function filasContratado(k: Pick<ContratadoFicha, 'origen' | 'alMesCent' | 'servicios'>): ServicioContratado[] {
  if (k.alMesCent == null || !k.servicios.length) return [...k.servicios]
  const suma = k.servicios.reduce((t, s) => t + s.alMesCent, 0)
  const ajuste = k.alMesCent - suma
  if (ajuste === 0) return [...k.servicios]
  return [...k.servicios, {
    servicio: k.origen === 'cuotas' ? 'Ajuste de las cuotas' : 'Ajuste de la nota de cargo', alMesCent: ajuste, sinPrecio: false,
    detalle: k.origen === 'cuotas' ? 'lo que suman las cuotas menos sus servicios' : 'lo que se cobra menos la suma de sus líneas',
  }]
}
