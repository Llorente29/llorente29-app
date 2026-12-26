// src/modules/conta/renta/mesa/modelo.ts
//
// REN3 · La mesa de rentas: lo que se calcula de lo leído, sin red ni pantalla (tests/unit/modules/conta/renta/mesa.test.ts).
// El tablero, la lista y el panel son los de «Embudos» del CRM: aquí una renta se pasa a su tarjeta.
import type { Apuntado } from '@/modules/conta/renta/prerenta/apuntado'
import type { Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import { diasDesde } from '@/modules/conta/crm/hoy/modelo'
import type { ColumnaEmbudo, PasoEmbudo, TarjetaEmbudo } from '@/modules/conta/crm/embudos/modelo'
import { tareaProxima } from '@/modules/conta/crm/embudos/modelo'
import { proximas, type TareaDeTarjeta } from '@/modules/conta/crm/cobros/modelo'
import { ETIQUETA_SENTIDO, euros, sentido } from '@/modules/conta/renta/pantalla/formato'

export type Modalidad = 'individual' | 'conjunta'
export type Papel = 'declarante' | 'conyuge' | 'descendiente' | 'ascendiente'

/** Una fila de conta_renta_lista. */
export interface RentaMesa {
  id: string; estado: string; modalidad: Modalidad; titular_party_id: string | null; quien: string | null; conyuge: string | null; hijos: number; mayores: number; comunidad: string | null
  registro_id: string | null; paso_id: string | null; paso_desde: string | null; responsable_id: string | null; datos: number; resultado_cents: number | null; calculado_at: string | null
  presentada_at: string | null; justificante: string | null; creado_at: string
}
/** Una fila de conta_renta_candidatos. */
export interface Candidato {
  cliente: string; nombre: string; nif: string | null; activo: boolean; solo_renta: boolean; renta_erp10: boolean; autonomo: boolean; socio: boolean; el_ano_antes: boolean
  responsable_id: string | null; abierta: boolean
}
export interface PersonaRenta { id?: string; papel: Papel; nombre: string; nacimiento: string; fallecimiento: string; discapacidad: number | null; comunidad: string; /** REN11 · Del declarante: lo que da derecho a deducciones (prerenta/apuntado.ts). Sin poner, no se toca lo guardado. */ renta?: Apuntado; /** REN13 · Del declarante y del cónyuge: sueldos, bancos, casas… (prerenta/ingresos.ts). Sin poner, no se toca lo guardado. */ ingresos?: Ingresos }

/** Hoy en Madrid, AAAA-MM-DD. */
export const hoyEnMadrid = (ahora: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)

/** El ejercicio con el que se entra: hasta junio se hace el del año pasado (la campaña acaba el 30 de junio); después, el que corre. */
export function ejercicioDeEntrada(ahora: Date): number {
  const [y, m] = hoyEnMadrid(ahora).split('-').map(Number)
  return m >= 7 ? y : y - 1
}
/** Los ejercicios que se pueden elegir: los que ya tienen rentas, el de entrada y el anterior; el más nuevo, primero. */
export function ejerciciosParaElegir(conRentas: readonly number[], ahora: Date): number[] {
  const e = ejercicioDeEntrada(ahora)
  return [...new Set([...conRentas, e, e - 1])].sort((a, b) => b - a)
}
/** `?ano=` de la dirección, si es un año que vale. */
export function leerEjercicio(v: string | null, ahora: Date): number {
  const n = v && /^20\d\d$/.test(v) ? Number(v) : NaN
  return n >= 2020 && n <= Number(hoyEnMadrid(ahora).slice(0, 4)) ? n : ejercicioDeEntrada(ahora)
}

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** «Conjunta con Marta Inventada, 2 hijos»; sin nada apuntado, se dice. */
export function lineaFamilia(r: Pick<RentaMesa, 'modalidad' | 'conyuge' | 'hijos' | 'mayores'>): string {
  const mas = [r.hijos ? cuantos(r.hijos, 'hijo', 'hijos') : null, r.mayores ? cuantos(r.mayores, 'mayor a cargo', 'mayores a cargo') : null].filter(Boolean)
  const como = r.modalidad === 'conjunta' ? 'Conjunta' : 'Individual'
  if (!r.conyuge && !mas.length) return `${como}, sin familia apuntada`
  return [r.conyuge ? `${como}, cónyuge ${r.conyuge}` : como, ...mas].join(', ')
}

/** «A devolver 312,40 €». Null si aún no hay resultado. */
export function textoResultado(cents: number | null): string | null {
  return cents == null ? null : cents === 0 ? 'Ni a pagar ni a devolver' : `${ETIQUETA_SENTIDO[sentido(cents)]} ${euros(Math.abs(cents))}`
}

/** La tarjeta lleva el id de su ficha del CRM: de ella cuelgan las tareas y la conversación. */
export const idTarjeta = (r: Pick<RentaMesa, 'id' | 'registro_id'>) => r.registro_id ?? r.id
export const nombreDe = (r: Pick<RentaMesa, 'quien'>) => r.quien ?? 'Sin nombre'

/** Una renta sin ficha del CRM, o en un paso que ya no existe, sale en el primer paso: nunca se esconde (regla 7). */
export function columnas(pasos: readonly PasoEmbudo[], rentas: readonly RentaMesa[], tareas: readonly TareaDeTarjeta[] | undefined, ahora: Date, aproximado: (id: string) => { texto: string; cents: number } | null = () => null): ColumnaEmbudo[] {
  const orden = [...pasos].sort((a, b) => a.orden - b.orden)
  const enOrden = [...orden.filter((p) => !p.cierre), ...orden.filter((p) => p.cierre)]
  const suya = tareas && proximas(tareas)
  const conocidos = new Set(enOrden.map((p) => p.id))
  return enOrden.map((paso, i) => ({
    paso, total: null,
    tarjetas: rentas.filter((r) => (r.paso_id && conocidos.has(r.paso_id) ? r.paso_id === paso.id : i === 0)).map((r): TarjetaEmbudo => {
      const desde = r.paso_desde ?? r.creado_at
      const dias = diasDesde(desde, ahora)
      const pre = r.resultado_cents == null ? aproximado(r.id) : null
      return {
        id: idTarjeta(r), nombre: nombreDe(r), paso, pasoDesde: desde, dias, parada: !paso.cierre && paso.dias_max != null && dias > paso.dias_max,
        responsableId: r.responsable_id, partyId: r.titular_party_id, puntos: [], importe: textoResultado(r.resultado_cents) ?? pre?.texto ?? null, importeCent: Math.abs(r.resultado_cents ?? pre?.cents ?? 0), apoyo: lineaFamilia(r),
        tarea: suya && r.registro_id ? tareaProxima(suya.get(r.registro_id), ahora) : undefined, pideTarea: false,
      }
    }),
  }))
}

export interface CifrasMesa { total: number; vivas: number; paradas: number; presentadas: number; sinResponsable: number }
export function cifras(cols: readonly ColumnaEmbudo[]): CifrasMesa {
  const t = cols.flatMap((c) => c.tarjetas), vivas = t.filter((x) => !x.paso.cierre)
  return { total: t.length, vivas: vivas.length, paradas: vivas.filter((x) => x.parada).length, presentadas: t.filter((x) => x.paso.cierre === 'ganado').length, sinResponsable: vivas.filter((x) => !x.responsableId).length }
}

// ── Abrir ──
export type FiltroCandidato = 'todos' | 'ano_antes' | 'solo_renta' | 'erp10' | 'autonomos' | 'socios'
export const FILTROS: readonly { clave: FiltroCandidato; nombre: string; vale: (c: Candidato) => boolean }[] = [
  { clave: 'todos', nombre: 'Todos', vale: () => true },
  { clave: 'ano_antes', nombre: 'Del año anterior', vale: (c) => c.el_ano_antes },
  { clave: 'solo_renta', nombre: 'Solo Renta', vale: (c) => c.solo_renta },
  { clave: 'erp10', nombre: 'Marcados en ERP10', vale: (c) => c.renta_erp10 },
  { clave: 'autonomos', nombre: 'Autónomos', vale: (c) => c.autonomo },
  { clave: 'socios', nombre: 'Socios y administradores', vale: (c) => c.socio },
]
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function candidatosQueSalen(cs: readonly Candidato[], filtro: FiltroCandidato, texto: string): Candidato[] {
  const f = FILTROS.find((x) => x.clave === filtro) ?? FILTROS[0]
  const q = llano(texto.trim())
  // Las que ya están abiertas, al final: se ven, pero no estorban para elegir.
  return cs.filter((c) => f.vale(c) && (!q || llano(`${c.nombre} ${c.nif ?? ''}`).includes(q))).sort((a, b) => Number(a.abierta) - Number(b.abierta))
}
/** Por qué está en la lista, para elegir sin abrir su ficha. */
export function marcasDe(c: Candidato): string[] {
  return [c.el_ano_antes ? 'año anterior' : null, c.solo_renta ? 'solo Renta' : null, c.renta_erp10 ? 'marcado en ERP10' : null, c.autonomo ? 'autónomo' : null, c.socio ? 'socio o administrador' : null, c.activo ? null : 'sin cliente activo']
    .filter((x): x is string => !!x)
}
export interface Abiertas { abiertas: string[]; ya_estaban: number; no: { cliente: string; nombre: string | null; porque: string }[] }
/** Lo que se dice al abrir (regla 8): cuántas, las que ya estaban y las que no han podido ser, con su porqué. */
export function fraseDeAbrir(r: Abiertas, ejercicio: number): string {
  const n = r.abiertas.length
  return [
    n === 0 ? 'No se ha abierto ninguna renta nueva.' : `${n === 1 ? 'Abierta 1 renta' : `Abiertas ${n.toLocaleString('es-ES')} rentas`} de ${ejercicio}.`,
    r.ya_estaban ? `${r.ya_estaban === 1 ? 'Una ya estaba abierta' : `${r.ya_estaban} ya estaban abiertas`}.` : null,
    r.no.length ? `No se ha podido: ${r.no.map((x) => `${x.nombre ?? 'sin nombre'} (${x.porque})`).join(', ')}.` : null,
  ].filter(Boolean).join(' ')
}

// ── La familia ──
export const PAPELES: Readonly<Record<Papel, string>> = { declarante: 'Declarante', conyuge: 'Cónyuge', descendiente: 'Hijo o descendiente', ascendiente: 'Ascendiente a cargo' }
export const personaNueva = (papel: Papel): PersonaRenta => ({ papel, nombre: '', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '' })

/** Lo primero que está mal, en palabras; null si se puede guardar. La base lo vuelve a mirar. */
export function errorFamilia(modalidad: Modalidad, ps: readonly PersonaRenta[], ejercicio: number): string | null {
  for (const p of ps) {
    if (!p.nombre.trim()) return `Escribe el nombre: ${PAPELES[p.papel].toLowerCase()}.`
    if (p.nacimiento && (p.nacimiento < '1900-01-01' || p.nacimiento > `${ejercicio}-12-31`)) return `La fecha de nacimiento de ${p.nombre.trim()} no vale para la renta de ${ejercicio}.`
  }
  if (modalidad === 'conjunta' && !ps.some((p) => p.papel === 'conyuge' || p.papel === 'descendiente')) return 'Para la conjunta hace falta el cónyuge o un hijo.'
  return null
}
export const paraGuardar = (ps: readonly PersonaRenta[]) => ps.map((p) => ({
  ...(p.id ? { id: p.id } : {}), papel: p.papel, nombre: p.nombre.trim(), nacimiento: p.nacimiento || null, fallecimiento: p.fallecimiento || null, discapacidad: p.discapacidad,
  // «persona»: lo que se guarda a mano deja de ser lo que puso Sumied con la renta anterior, y ya no se quita sin avisar.
  datos: { origen: 'persona', ...(p.papel === 'declarante' ? { comunidad: p.comunidad || null, ...(p.renta ? { renta: p.renta } : {}) } : {}), ...(p.ingresos ? { ingresos: p.ingresos } : {}) },
}))
/** La edad al acabar el ejercicio: es la que mira Hacienda para los mínimos. */
export const edadAlCierre = (nacimiento: string, ejercicio: number): number | null => (/^\d{4}-/.test(nacimiento) ? ejercicio - Number(nacimiento.slice(0, 4)) : null)

// ── Presentada ──
/** «1.234,56» → 123456; null si no es un importe. */
export function leerCentimos(t: string): number | null {
  const s = t.replace(/[€\s]/g, '')
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null
  return Math.round(Number(s.replace(/\./g, '').replace(',', '.')) * 100)
}
