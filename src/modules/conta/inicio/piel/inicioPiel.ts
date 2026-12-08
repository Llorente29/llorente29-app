// src/modules/conta/inicio/piel/inicioPiel.ts
//
// D4b · El «Inicio» de Contabilidad con el aspecto nuevo (la v0 del Inicio y la maqueta «Inicio de Contabilidad ·
// configuración estándar», 06/12), sin React. Regla de Julio (06/12, 13:41): de serie completo y útil, sin tocar nada;
// «Personalizar» discreto; las tarjetas se eligen, se ordenan arrastrando (o con las flechas), cambian de tamaño y se
// guardan por persona; «Restablecer» vuelve a lo de serie. Lo prueba tests/unit/modules/conta/d4inicio.
//
//   · TARJETAS: las que hay, con lo que enseñan y de dónde sale cada cifra (nada inventado).
//   · La configuración: qué tarjetas, en qué orden y de qué tamaño. Se guarda como texto (JSON) en el perfil de la
//     persona; lo que no se entienda (una tarjeta que ya no existe, un tamaño raro) se ignora y se completa con lo de serie.
//   · El estado del año mes a mes: cerrado (y por qué), con asientos por revisar, en curso o por llegar.

import type { CierreMes } from '@/modules/conta/lib/diario'

export type IdTarjeta = 'anio' | 'pendiente' | 'asientos' | 'bancos' | 'iva' | 'saldos'
export type Tamano = 'estrecho' | 'medio' | 'ancho' | 'entero'

/** Las columnas (de 12) de cada tamaño. */
export const COLUMNAS: Record<Tamano, number> = { estrecho: 4, medio: 6, ancho: 8, entero: 12 }
export const TAMANOS: readonly { clave: Tamano; texto: string }[] = [
  { clave: 'estrecho', texto: 'Estrecho' }, { clave: 'medio', texto: 'Medio' }, { clave: 'ancho', texto: 'Ancho' }, { clave: 'entero', texto: 'Entero' },
]

export interface Tarjeta { id: IdTarjeta; titulo: string; dice: string; fuente: string }

export const TARJETAS: readonly Tarjeta[] = [
  { id: 'anio', titulo: 'Estado del año', dice: 'Cada mes del ejercicio: cerrado, con asientos por revisar o en curso', fuente: 'Los cierres de mes y los asientos propuestos del libro' },
  { id: 'pendiente', titulo: 'Pendiente de ti', dice: 'Lo que espera una decisión tuya, con su botón', fuente: 'La misma cuenta que los globos de la cinta (lo pendiente de la contabilidad)' },
  { id: 'asientos', titulo: 'Últimos asientos', dice: 'Los últimos contabilizados del diario', fuente: 'El libro diario: los asientos validados' },
  { id: 'bancos', titulo: 'Bancos por conciliar', dice: 'Saldo de cada banco y movimientos sin casar', fuente: 'La 572 de cada banco y su último extracto (lo mismo que Bancos)' },
  { id: 'iva', titulo: 'IVA del trimestre', dice: 'Repercutido, soportado y el resultado hasta hoy', fuente: 'Las cuentas 477 y 472 de lo contabilizado en el trimestre' },
  { id: 'saldos', titulo: 'Te deben y debes', dice: 'Lo que te deben los clientes y lo que debes a proveedores', fuente: 'Los saldos de las 43 y 40/41 del libro' },
]

export interface PuestoTarjeta { id: IdTarjeta; tamano: Tamano }
export interface ConfigInicio { version: 1; tarjetas: PuestoTarjeta[] }

/** Lo de serie: completo y útil sin tocar nada. Fila 1, el año entero; luego lo pendiente y el diario; luego bancos e IVA. */
export const ESTANDAR: ConfigInicio = {
  version: 1,
  tarjetas: [
    { id: 'anio', tamano: 'entero' },
    { id: 'pendiente', tamano: 'estrecho' }, { id: 'asientos', tamano: 'ancho' },
    { id: 'bancos', tamano: 'medio' }, { id: 'iva', tamano: 'medio' },
  ],
}

const ES_ID = new Set<string>(TARJETAS.map((t) => t.id))
const ES_TAMANO = new Set<string>(Object.keys(COLUMNAS))

/** La configuración guardada, entendida: lo que no se entienda, fuera; sin nada que valga, lo de serie. */
export function leerConfig(texto: unknown): ConfigInicio {
  let crudo: unknown = texto
  if (typeof texto === 'string') { try { crudo = JSON.parse(texto) } catch { return ESTANDAR } }
  const ts = (crudo as { tarjetas?: unknown } | null)?.tarjetas
  if (!Array.isArray(ts)) return ESTANDAR
  const vistas = new Set<string>()
  const tarjetas: PuestoTarjeta[] = []
  for (const t of ts) {
    const id = (t as { id?: unknown })?.id, tamano = (t as { tamano?: unknown })?.tamano
    if (typeof id !== 'string' || !ES_ID.has(id) || vistas.has(id)) continue
    vistas.add(id)
    tarjetas.push({ id: id as IdTarjeta, tamano: typeof tamano === 'string' && ES_TAMANO.has(tamano) ? tamano as Tamano : tamanoDeSerie(id as IdTarjeta) })
  }
  return { version: 1, tarjetas }
}

export const escribirConfig = (c: ConfigInicio): string => JSON.stringify({ version: 1, tarjetas: c.tarjetas.map(({ id, tamano }) => ({ id, tamano })) })

/** ¿Es la de serie? (Para la etiqueta de la ventana: «Configuración estándar» o «Tu Inicio».) */
export const esEstandar = (c: ConfigInicio): boolean => escribirConfig(c) === escribirConfig(ESTANDAR)

export function tamanoDeSerie(id: IdTarjeta): Tamano {
  return ESTANDAR.tarjetas.find((t) => t.id === id)?.tamano ?? 'medio'
}

/** Las que se pueden añadir: las que no están puestas, en el orden del catálogo. */
export const quePuedesAnadir = (c: ConfigInicio): Tarjeta[] => TARJETAS.filter((t) => !c.tarjetas.some((x) => x.id === t.id))

/** Mueve una tarjeta a otro sitio (arrastrando: delante de `antesDe`; con null, al final). */
export function moverA(c: ConfigInicio, id: IdTarjeta, antesDe: IdTarjeta | null): ConfigInicio {
  const esta = c.tarjetas.find((t) => t.id === id)
  if (!esta || id === antesDe) return c
  const sin = c.tarjetas.filter((t) => t.id !== id)
  const i = antesDe ? sin.findIndex((t) => t.id === antesDe) : -1
  return { ...c, tarjetas: i < 0 ? [...sin, esta] : [...sin.slice(0, i), esta, ...sin.slice(i)] }
}

/** Sube (−1) o baja (+1) una tarjeta un puesto (las flechas, y Alt ↑ / Alt ↓). */
export function moverUno(c: ConfigInicio, id: IdTarjeta, paso: -1 | 1): ConfigInicio {
  const i = c.tarjetas.findIndex((t) => t.id === id)
  const j = i + paso
  if (i < 0 || j < 0 || j >= c.tarjetas.length) return c
  const ts = [...c.tarjetas]; [ts[i], ts[j]] = [ts[j], ts[i]]
  return { ...c, tarjetas: ts }
}

export const cambiarTamano = (c: ConfigInicio, id: IdTarjeta, tamano: Tamano): ConfigInicio =>
  ({ ...c, tarjetas: c.tarjetas.map((t) => (t.id === id ? { ...t, tamano } : t)) })

export const quitar = (c: ConfigInicio, id: IdTarjeta): ConfigInicio => ({ ...c, tarjetas: c.tarjetas.filter((t) => t.id !== id) })

/** Añade una tarjeta al final, con su tamaño de serie. */
export const anadir = (c: ConfigInicio, id: IdTarjeta): ConfigInicio =>
  (c.tarjetas.some((t) => t.id === id) ? c : { ...c, tarjetas: [...c.tarjetas, { id, tamano: tamanoDeSerie(id) }] })

// ── El estado del año, mes a mes ─────────────────────────────────────────────────────────────────────────────────

export type EstadoDelMes = 'cerrado' | 'revisar' | 'curso' | 'abierto' | 'futuro'
/** `texto`: lo que cabe en la casilla; `detalle`: lo que dice al pasar el ratón. */
export interface MesDelAnio { mes: string; corto: string; estado: EstadoDelMes; texto: string; detalle: string; porRevisar: number }

const CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

/** Los meses (AAAA-MM) de un ejercicio, de su inicio a su fin. */
export function mesesDelEjercicio(inicio: string, fin: string): string[] {
  const out: string[] = []
  let y = Number(inicio.slice(0, 4)), m = Number(inicio.slice(5, 7))
  const yf = Number(fin.slice(0, 4)), mf = Number(fin.slice(5, 7))
  while ((y < yf || (y === yf && m <= mf)) && out.length < 24) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m += 1; if (m > 12) { m = 1; y += 1 }
  }
  return out
}

/**
 * Cada mes: cerrado (con lo que dice su cierre: traído de otro programa, impuestos presentados); si no, con asientos
 * propuestos por revisar, el mes de hoy en curso, uno pasado sin cerrar «abierto», y lo que viene «por llegar».
 * `porRevisar`: los asientos propuestos (o en borrador) de cada mes, por AAAA-MM.
 */
export function estadoDelAnio(meses: readonly string[], hoy: string, cierres: readonly CierreMes[], porRevisar: ReadonlyMap<string, number>): MesDelAnio[] {
  const actual = hoy.slice(0, 7)
  return meses.map((mes) => {
    const corto = CORTOS[Number(mes.slice(5, 7)) - 1] ?? mes
    const c = cierres.find((x) => x.mes.slice(0, 7) === mes)
    const n = porRevisar.get(mes) ?? 0
    const pr = n > 0 ? `${n.toLocaleString('es-ES')} por revisar` : ''
    if (c) {
      const detalle = c.tipo === 'migrated' ? 'Cerrado: traído de otro programa' : c.tipo === 'tax_filed' ? 'Cerrado: impuestos presentados' : `Cerrado${c.quien ? ` por ${c.quien}` : ''}`
      return { mes, corto, porRevisar: 0, estado: 'cerrado', texto: 'Cerrado', detalle }
    }
    if (mes > actual) return { mes, corto, porRevisar: 0, estado: 'futuro', texto: 'Por llegar', detalle: 'Aún no ha empezado' }
    if (mes === actual) return { mes, corto, porRevisar: n, estado: 'curso', texto: pr || 'En curso', detalle: `En curso${pr ? `: ${pr}` : ''}` }
    if (n > 0) return { mes, corto, porRevisar: n, estado: 'revisar', texto: pr, detalle: `Sin cerrar: ${pr}` }
    return { mes, corto, porRevisar: 0, estado: 'abierto', texto: 'Sin cerrar', detalle: 'Sin cerrar: nada por revisar' }
  })
}

/** La frase de debajo del saludo: el primer mes pasado sin cerrar y lo que le queda, o que todo lo de atrás está cerrado. */
export function fraseDelAnio(meses: readonly MesDelAnio[], hoy: string, nombreMes: (mes: string) => string): string {
  const Mes = (m: string) => { const t = nombreMes(m); return t.charAt(0).toUpperCase() + t.slice(1) }
  const pasados = meses.filter((m) => m.mes < hoy.slice(0, 7))
  const primero = pasados.find((m) => m.estado !== 'cerrado')
  if (!primero) return pasados.length ? `Todo cerrado hasta ${nombreMes(pasados[pasados.length - 1].mes).toLowerCase()}.` : 'El ejercicio acaba de empezar.'
  if (primero.estado === 'revisar') return `${Mes(primero.mes)} está sin cerrar: ${primero.porRevisar === 1 ? 'le queda 1 asiento' : `le quedan ${primero.porRevisar.toLocaleString('es-ES')} asientos`} por revisar.`
  return `${Mes(primero.mes)} está sin cerrar.`
}
