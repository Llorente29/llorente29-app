// src/modules/conta/inicio/marco/configInicio.ts
//
// D5 · El sistema del Inicio configurable, el mismo para todos los módulos (sale del D4b, el Inicio de Contabilidad). Puro,
// sin React. Cada módulo pone su catálogo (qué tarjetas hay, qué dice cada una y de dónde sale su cifra) y su lo de serie;
// todo lo demás (leer y escribir lo guardado, quitar, añadir, ordenar, cambiar de tamaño, «Restablecer estándar») es esto.
//
// Regla de Julio (06/12, 13:41): de serie completo y útil, sin tocar nada; configurar es opcional y discreto.
// Una tarjeta puede ser solo de un despacho (`solo`/`soloAlguna`, como los botones de la cinta): para una empresa que no lo
// es, no sale ni de serie ni en «Puedes añadir» (paraElContexto).

import { cumple, type Condicion, type Contexto } from '@/modules/conta/esqueleto/productos'

export type Tamano = 'estrecho' | 'medio' | 'ancho' | 'entero'

/** Las columnas (de 12) de cada tamaño. */
export const COLUMNAS: Record<Tamano, number> = { estrecho: 4, medio: 6, ancho: 8, entero: 12 }
export const TAMANOS: readonly { clave: Tamano; texto: string }[] = [
  { clave: 'estrecho', texto: 'Estrecho' }, { clave: 'medio', texto: 'Medio' }, { clave: 'ancho', texto: 'Ancho' }, { clave: 'entero', texto: 'Entero' },
]

export interface DefTarjeta<I extends string = string> {
  id: I
  titulo: string
  /** Lo que enseña, en una línea (el panel de «Personalizar»). */
  dice: string
  /** De dónde sale cada cifra: nada inventado. */
  fuente: string
  /** Solo si la empresa o la cuenta cumple esto (como los botones de la cinta). */
  solo?: Condicion
  /** Solo si cumple ALGUNA (asesoría o gestoría). */
  soloAlguna?: Condicion[]
}

export interface PuestoTarjeta<I extends string = string> { id: I; tamano: Tamano }
export interface ConfigInicio<I extends string = string> { version: 1; tarjetas: PuestoTarjeta<I>[] }
export interface Catalogo<I extends string = string> { tarjetas: readonly DefTarjeta<I>[]; estandar: ConfigInicio<I> }

/** «1 tarjeta», «3 tarjetas». */
export const veces = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

const ES_TAMANO = new Set<string>(Object.keys(COLUMNAS))

/** ¿Sale esta tarjeta para esta empresa? Sin contexto leído aún, solo las que no piden nada. */
export function tarjetaVisible(t: Pick<DefTarjeta, 'solo' | 'soloAlguna'>, ctx: Contexto | null): boolean {
  if (!t.solo && !t.soloAlguna) return true
  if (!ctx) return false
  if (t.soloAlguna && !t.soloAlguna.some((c) => cumple(c, ctx))) return false
  return cumple(t.solo, ctx)
}

/**
 * El catálogo de esta empresa: sin las tarjetas que no son para ella, tampoco en lo de serie. Lo de serie que se queda
 * con una fila a medias (al quitar las de despacho) estira su última tarjeta hasta llenarla: de serie, sin huecos.
 */
export function paraElContexto<I extends string>(cat: Catalogo<I>, ctx: Contexto | null): Catalogo<I> {
  const tarjetas = cat.tarjetas.filter((t) => tarjetaVisible(t, ctx))
  const hay = new Set<string>(tarjetas.map((t) => t.id))
  return { tarjetas, estandar: { version: 1, tarjetas: llenarFilas(cat.estandar.tarjetas.filter((t) => hay.has(t.id))) } }
}

/** Reparte en filas de 12 columnas, en orden; la última tarjeta de una fila que no llega a 12 crece hasta llenarla. */
export function llenarFilas<I extends string>(ts: readonly PuestoTarjeta<I>[]): PuestoTarjeta<I>[] {
  const out = ts.map((t) => ({ ...t }))
  let fila: number[] = []
  let suma = 0
  const cerrar = () => {
    const ultima = fila[fila.length - 1]
    if (ultima === undefined || suma >= 12) return
    const quiere = COLUMNAS[out[ultima].tamano] + (12 - suma)
    const t = (Object.keys(COLUMNAS) as Tamano[]).find((k) => COLUMNAS[k] === quiere)
    if (t) out[ultima].tamano = t
  }
  out.forEach((t, i) => {
    const c = COLUMNAS[t.tamano]
    if (suma + c > 12) { cerrar(); fila = []; suma = 0 }
    fila.push(i); suma += c
  })
  cerrar()
  return out
}

export function tamanoDeSerie<I extends string>(cat: Catalogo<I>, id: I): Tamano {
  return cat.estandar.tarjetas.find((t) => t.id === id)?.tamano ?? 'medio'
}

/** La configuración guardada, entendida: lo que no se entienda (o no sea de este catálogo), fuera; sin nada que valga, lo de serie. */
export function leerConfig<I extends string>(cat: Catalogo<I>, texto: unknown): ConfigInicio<I> {
  let crudo: unknown = texto
  if (typeof texto === 'string') { try { crudo = JSON.parse(texto) } catch { return cat.estandar } }
  const ts = (crudo as { tarjetas?: unknown } | null)?.tarjetas
  if (!Array.isArray(ts)) return cat.estandar
  const valen = new Set<string>(cat.tarjetas.map((t) => t.id))
  const vistas = new Set<string>()
  const tarjetas: PuestoTarjeta<I>[] = []
  for (const t of ts) {
    const id = (t as { id?: unknown })?.id, tamano = (t as { tamano?: unknown })?.tamano
    if (typeof id !== 'string' || !valen.has(id) || vistas.has(id)) continue
    vistas.add(id)
    tarjetas.push({ id: id as I, tamano: typeof tamano === 'string' && ES_TAMANO.has(tamano) ? tamano as Tamano : tamanoDeSerie(cat, id as I) })
  }
  return { version: 1, tarjetas }
}

export const escribirConfig = <I extends string>(c: ConfigInicio<I>): string =>
  JSON.stringify({ version: 1, tarjetas: c.tarjetas.map(({ id, tamano }) => ({ id, tamano })) })

/** ¿Es la de serie? (Para la etiqueta de la ventana: «Configuración estándar» o «Tu Inicio».) */
export const esEstandar = <I extends string>(cat: Catalogo<I>, c: ConfigInicio<I>): boolean => escribirConfig(c) === escribirConfig(cat.estandar)

/** Las que se pueden añadir: las que no están puestas, en el orden del catálogo. */
export const quePuedesAnadir = <I extends string>(cat: Catalogo<I>, c: ConfigInicio<I>): DefTarjeta<I>[] =>
  cat.tarjetas.filter((t) => !c.tarjetas.some((x) => x.id === t.id))

/** Mueve una tarjeta a otro sitio (arrastrando: delante de `antesDe`; con null, al final). */
export function moverA<I extends string>(c: ConfigInicio<I>, id: I, antesDe: I | null): ConfigInicio<I> {
  const esta = c.tarjetas.find((t) => t.id === id)
  if (!esta || id === antesDe) return c
  const sin = c.tarjetas.filter((t) => t.id !== id)
  const i = antesDe ? sin.findIndex((t) => t.id === antesDe) : -1
  return { ...c, tarjetas: i < 0 ? [...sin, esta] : [...sin.slice(0, i), esta, ...sin.slice(i)] }
}

/** Sube (−1) o baja (+1) una tarjeta un puesto (las flechas, y Alt ↑ / Alt ↓). */
export function moverUno<I extends string>(c: ConfigInicio<I>, id: I, paso: -1 | 1): ConfigInicio<I> {
  const i = c.tarjetas.findIndex((t) => t.id === id)
  const j = i + paso
  if (i < 0 || j < 0 || j >= c.tarjetas.length) return c
  const ts = [...c.tarjetas]; [ts[i], ts[j]] = [ts[j], ts[i]]
  return { ...c, tarjetas: ts }
}

export const cambiarTamano = <I extends string>(c: ConfigInicio<I>, id: I, tamano: Tamano): ConfigInicio<I> =>
  ({ ...c, tarjetas: c.tarjetas.map((t) => (t.id === id ? { ...t, tamano } : t)) })

export const quitar = <I extends string>(c: ConfigInicio<I>, id: I): ConfigInicio<I> => ({ ...c, tarjetas: c.tarjetas.filter((t) => t.id !== id) })

/** Añade una tarjeta al final, con su tamaño de serie. */
export const anadir = <I extends string>(cat: Catalogo<I>, c: ConfigInicio<I>, id: I): ConfigInicio<I> =>
  (c.tarjetas.some((t) => t.id === id) ? c : { ...c, tarjetas: [...c.tarjetas, { id, tamano: tamanoDeSerie(cat, id) }] })
