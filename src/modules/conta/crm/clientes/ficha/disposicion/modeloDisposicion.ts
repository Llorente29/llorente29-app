// FD16 · Personalizar la ficha (§4.17): qué secciones salen, en qué orden y cuáles van plegadas, por despacho y tipo de
// cliente. Todo el cálculo, sin red ni pantalla (tests/unit/modules/conta/crm/fichaGestoriaFD16.test.ts).
// Reglas: lo que el despacho no ha elegido para un tipo se toma de «Todos los clientes» y, si tampoco, de lo de serie del
// código (todo a la vista, plegado nada). «Datos» y «Actividad» son fijas. Una sección apagada NO se borra ni borra
// datos (regla 7): sigue en el índice, la ficha dice cuántas hay ocultas y se pueden volver a mostrar.

export interface TipoCliente { clave: string; nombre: string }
/** Las claves de la lista «tipo_cliente» de la plantilla «asesoria» (CRM26); '' = todos los clientes. */
export const TIPOS_CLIENTE: readonly TipoCliente[] = [
  { clave: '', nombre: 'Todos los clientes' }, { clave: 'autonomo', nombre: 'Autónomo' }, { clave: 'sociedad', nombre: 'Sociedad' },
  { clave: 'particular', nombre: 'Particular' }, { clave: 'comunidad_bienes', nombre: 'Comunidad de bienes' }, { clave: 'asociacion', nombre: 'Asociación o fundación' },
]
export const nombreTipo = (clave: string): string => TIPOS_CLIENTE.find((t) => t.clave === clave)?.nombre ?? clave

/** Las dos que nunca se apagan. */
export const SECCIONES_FIJAS: readonly string[] = ['datos', 'actividad']
export const esFija = (id: string): boolean => SECCIONES_FIJAS.includes(id)

/** Una fila de conta_crm_ficha_disposicion (tipo '' = todos). */
export interface FilaDisposicion { tipo_cliente: string; seccion: string; visible: boolean; plegada: boolean; orden: number }

/** Lo que el editor y la ficha saben de cada sección una vez resuelta. */
export interface Entrada { id: string; titulo: string; modulo: string; visible: boolean; plegada: boolean; /** ¿viene de lo de serie (sin elección del despacho)? */ deSerie: boolean }

interface Basica { id: string; titulo: string; modulo: string; orden: number }

const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[\s-]+/g, '_')

/** El tipo de una ficha según el dato «tipo_cliente»: la clave si es conocida, o su nombre; si no se conoce, '' (todos). */
export function tipoDeDatos(valor: unknown): string {
  if (typeof valor !== 'string' || !valor.trim()) return ''
  const n = normal(valor)
  const t = TIPOS_CLIENTE.find((x) => x.clave && (x.clave === n || normal(x.nombre) === n))
  return t?.clave ?? ''
}

/** Las secciones en el orden y con las marcas de este tipo. Por sección: su fila del tipo, si no la de «todos», si no lo de serie. */
export function resolverDisposicion<T extends Basica>(secciones: readonly T[], filas: readonly FilaDisposicion[], tipo: string): (T & Entrada)[] {
  const delTipo = new Map(filas.filter((f) => f.tipo_cliente === tipo && tipo !== '').map((f) => [f.seccion, f]))
  const deTodos = new Map(filas.filter((f) => f.tipo_cliente === '').map((f) => [f.seccion, f]))
  return secciones
    .map((s) => {
      const f = delTipo.get(s.id) ?? deTodos.get(s.id)
      return { s, f, o: f ? f.orden : s.orden }
    })
    .sort((a, b) => a.o - b.o || a.s.orden - b.s.orden || a.s.id.localeCompare(b.s.id))
    .map(({ s, f }) => ({ ...s, visible: esFija(s.id) ? true : (f?.visible ?? true), plegada: f?.plegada ?? false, deSerie: !f }))
}

/** Lo que se manda a guardar: todas las secciones del editor, con su posición (de 10 en 10, para que quepa algo entre medias). */
export function aFilas(entradas: readonly Entrada[]): { seccion: string; visible: boolean; plegada: boolean; orden: number }[] {
  return entradas.map((e, i) => ({ seccion: e.id, visible: esFija(e.id) ? true : e.visible, plegada: e.plegada, orden: (i + 1) * 10 }))
}

/** Sube (-1) o baja (+1) una sección un puesto; en los extremos no hace nada. */
export function mover<T extends { id: string }>(lista: readonly T[], id: string, delta: -1 | 1): T[] {
  const i = lista.findIndex((x) => x.id === id), j = i + delta
  if (i < 0 || j < 0 || j >= lista.length) return [...lista]
  const r = [...lista]; [r[i], r[j]] = [r[j], r[i]]
  return r
}

export const cuantas = (entradas: readonly Entrada[]) => ({
  total: entradas.length, ocultas: entradas.filter((e) => !e.visible).length, plegadas: entradas.filter((e) => e.visible && e.plegada).length,
})
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** ¿Hay diferencias entre lo que se ve y lo guardado (orden, visibilidad o plegado)? */
export function difiere(a: readonly Entrada[], b: readonly Entrada[]): boolean {
  return a.length !== b.length || a.some((e, i) => e.id !== b[i].id || e.visible !== b[i].visible || e.plegada !== b[i].plegada)
}

/** Regla 8: guardar dice qué quedó, no «Hecho». */
export function textoGuardado(tipo: string, entradas: readonly Entrada[]): string {
  const c = cuantas(entradas)
  const partes = [`${plural(c.total - c.ocultas, 'sección a la vista', 'secciones a la vista')}`, c.ocultas ? plural(c.ocultas, 'oculta', 'ocultas') : 'ninguna oculta',
    c.plegadas ? plural(c.plegadas, 'plegada', 'plegadas') : 'ninguna plegada']
  return `Guardado para ${nombreTipo(tipo).toLowerCase()}: ${partes.join(', ')}.`
}
export function textoDeSerie(tipo: string, n: number): string {
  return tipo
    ? `Vuelto a lo de «Todos los clientes» para ${nombreTipo(tipo).toLowerCase()}: ${plural(n, 'sección', 'secciones')} con el orden y las marcas generales.`
    : `Vuelto a lo de serie para todos los clientes: ${plural(n, 'sección a la vista', 'secciones a la vista')}, ninguna plegada, en el orden de siempre.`
}

/** La franja de la ficha (regla 7): cuántas hay ocultas y por qué. */
export function textoOcultas(titulos: readonly string[], tipo: string): string {
  const donde = tipo ? `en los clientes de tipo ${nombreTipo(tipo).toLowerCase()}` : 'en todos los clientes'
  return `${plural(titulos.length, 'sección oculta', 'secciones ocultas')} por tu despacho ${donde}: ${titulos.join(', ')}`
}

/** El número de la franja del cajón: «2 ocultas» o nada. */
export const resumenDisposicion = (entradas: readonly Entrada[]): string => {
  const c = cuantas(entradas)
  return `${plural(c.total - c.ocultas, 'a la vista', 'a la vista')}${c.ocultas ? ` · ${plural(c.ocultas, 'oculta', 'ocultas')}` : ''}${c.plegadas ? ` · ${plural(c.plegadas, 'plegada', 'plegadas')}` : ''}`
}

/** La elección de plegado de cada persona: gana a la del despacho. true = plegada, false = desplegada. */
export type PlegadoPersona = Readonly<Record<string, boolean>>
export function estaPlegada(id: string, deDespacho: ReadonlySet<string>, persona: PlegadoPersona): boolean {
  return id in persona ? persona[id] : deDespacho.has(id)
}
/** Tras pulsar: guarda la elección salvo que coincida con la del despacho (entonces la quita, y vale lo del despacho). */
export function alternarPlegado(id: string, deDespacho: ReadonlySet<string>, persona: PlegadoPersona): PlegadoPersona {
  const nueva = !estaPlegada(id, deDespacho, persona)
  const r: Record<string, boolean> = { ...persona }
  if (nueva === deDespacho.has(id)) delete r[id]; else r[id] = nueva
  return r
}
