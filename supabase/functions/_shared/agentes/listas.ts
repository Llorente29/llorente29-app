// supabase/functions/_shared/agentes/listas.ts
//
// IAN4 · LAS LISTAS DEL DESPACHO que lee un agente. La base las da enteras (conta_crm_agente_lista, conta_cobro_agente_lista) y AQUÍ se
// filtran, se agrupan, se ordenan y se suman: la IA dice qué quiere y Sumied hace las cuentas. Puro, se prueba sin base.
//   · La IA ve unas pocas filas y los totales; la persona ve la tabla entera, que se pone donde la IA escribe {{T1}} (conTablas).

import { euros } from '../cobros/desgloseCarta.ts'
import { fecha, limpio } from '../conector/respuestas.ts'

export type TipoCampo = 'texto' | 'euros' | 'numero' | 'fecha' | 'mes' | 'si_no'
export interface Campo { nombre: string; tipo: TipoCampo; /** No sale en la tabla salvo que se pida. */ oculto?: true }
export type NombreLista = 'clientes' | 'deudas' | 'servicios' | 'tareas' | 'tramites' | 'obligaciones' | 'facturas' | 'recibos'
export type Fila = Record<string, string | number | boolean | null>

const t = (nombre: string, tipo: TipoCampo = 'texto'): Campo => ({ nombre, tipo })
const o = (nombre: string, tipo: TipoCampo = 'texto'): Campo => ({ nombre, tipo, oculto: true })

export const LISTAS: Readonly<Record<NombreLista, { que: string; campos: Readonly<Record<string, Campo>> }>> = {
  clientes: { que: 'todos los clientes del despacho. Sin fechas', campos: {
    cliente: t('Cliente'), tipo: t('Tipo'), ciudad: t('Ciudad'), provincia: o('Provincia'), correo: o('Correo'), telefono: o('Teléfono'), estado: t('Estado'),
    cobro_al_mes: t('Cobro al mes', 'euros'), solo_renta: o('Solo renta', 'si_no'), por_revisar: o('Por revisar', 'si_no'), responsable: o('Responsable'), lo_llevan: t('Lo llevan') } },
  deudas: { que: 'los clientes que deben hoy, con el importe total de cada uno. Sin fechas', campos: {
    cliente: t('Cliente'), debe: t('Debe', 'euros'), partidas: t('Partidas', 'numero'), desde: t('La más antigua', 'fecha'), responsable: o('Responsable'), lo_llevan: t('Lo llevan') } },
  servicios: { que: 'lo que cada cliente tiene contratado y de alta. «importe» solo viene cuando es un precio propio de ese cliente. Fechas: las del periodo; sin ellas, hoy', campos: {
    cliente: t('Cliente'), servicio: t('Servicio'), detalle: t('Detalle'), importe: t('Importe propio', 'euros'), cada: t('Cada'), desde: t('Desde', 'fecha'), hasta: o('Hasta', 'fecha'),
    empresa: o('Empresa'), responsable: o('Responsable'), lo_llevan: t('Lo llevan') } },
  tareas: { que: 'las tareas del equipo. estado: pendiente, en_curso, esperando, revision, hecha o cancelada. Fechas: las que vencen o se hicieron en ellas; sin fechas, las abiertas y las hechas en 30 días', campos: {
    tarea: t('Tarea'), estado: t('Estado'), vence: t('Vence', 'fecha'), vencida: t('Vencida', 'si_no'), responsable: t('Responsable'), cliente: t('Cliente'), tramite: o('Trámite'), area: o('Área'),
    prioridad: o('Prioridad', 'numero'), hecha_el: o('Hecha el', 'fecha'), creada_el: o('Creada el', 'fecha'), esperando: o('Esperando a'), lo_llevan: o('Llevan al cliente') } },
  tramites: { que: 'los trámites. estado: abierto, terminado o cancelado. Fechas: los abiertos o movidos en ellas; sin fechas, los abiertos y los cerrados en 90 días', campos: {
    tramite: t('Trámite'), tipo: t('Tipo'), paso: t('Paso'), estado: t('Estado'), cliente: t('Cliente'), abierto_el: t('Abierto el', 'fecha'), en_este_paso_desde: t('En este paso desde', 'fecha'),
    responsable: t('Responsable'), importe: o('Importe', 'euros'), lo_llevan: o('Llevan al cliente') } },
  obligaciones: { que: 'los modelos de impuestos que vencen y los atrasados. estado: pendiente, preparada o el que tenga. Fechas: sin ellas, los próximos 30 días', campos: {
    cliente: t('Cliente'), modelo: t('Modelo'), ejercicio: t('Ejercicio', 'numero'), periodo: t('Periodo'), fecha_limite: t('Fecha límite', 'fecha'), estado: t('Estado'), atrasada: t('Atrasada', 'si_no'),
    fecha_domiciliar: o('Para domiciliar', 'fecha'), motivo: o('Motivo'), hecho_por: o('Hecho por'), responsable: o('Responsable'), lo_llevan: t('Lo llevan') } },
  facturas: { que: 'las facturas emitidas por el despacho a sus clientes. estado: emitida o anulada. Fechas: las de emisión; sin ellas, los últimos 12 meses', campos: {
    numero: t('Número'), fecha: t('Fecha', 'fecha'), cliente: t('Cliente'), tipo: o('Tipo'), estado: o('Estado'), base: t('Base', 'euros'), iva: o('IVA', 'euros'), total: t('Total', 'euros'),
    pendiente: t('Pendiente', 'euros'), vence_cobro: o('Vence el cobro', 'fecha'), empresa: o('Empresa'), responsable: o('Responsable'), lo_llevan: o('Lo llevan') } },
  recibos: { que: 'los recibos de la cuota de cada mes. estado: previsto, mandado, cobrado, devuelto, reclamado, pagado, incobrable o anulado. Fechas: sus meses; sin ellas, los últimos 12', campos: {
    mes: t('Mes', 'mes'), cliente: t('Cliente'), estado: t('Estado'), previsto: t('Previsto', 'euros'), cobrado: t('Cobrado', 'euros'), devuelto: t('Devuelto', 'euros'),
    cobrado_el: o('Cobrado el', 'fecha'), devuelto_el: o('Devuelto el', 'fecha'), motivo_devuelto: o('Motivo'), forma_pago: o('Forma de pago'), empresa: o('Empresa'), responsable: o('Responsable'), lo_llevan: o('Lo llevan') } },
}
export const NOMBRES_LISTA = Object.keys(LISTAS) as NombreLista[]

export const OPERADORES = ['igual', 'distinto', 'contiene', 'no_contiene', 'mayor', 'menor', 'desde', 'hasta', 'vacio', 'con_dato'] as const
export interface Filtro { campo: string; es: (typeof OPERADORES)[number]; valor?: string }
export interface Pedido {
  lista: NombreLista; desde?: string; hasta?: string; filtros?: Filtro[]; agrupar_por?: string[]; columnas?: string[]; ordenar_por?: string; descendente?: boolean; titulo?: string
}
export interface Tabla { titulo: string; columnas: { clave: string; nombre: string; tipo: TipoCampo }[]; filas: Fila[]; total: number; sumas: { nombre: string; valor: number }[] }

/** Un pedido que no se entiende: el texto va a la IA para que lo corrija. */
export class PedidoMal extends Error {}

const plano = (x: unknown) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const centimos = (n: number) => Math.round(n * 100) / 100
const FECHA = /^\d{4}-\d{2}-\d{2}$/
export const esFecha = (x: unknown): x is string => typeof x === 'string' && FECHA.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x

function comparable(v: unknown, tipo: TipoCampo): string | number | null {
  if (v === null || v === undefined || v === '') return null
  if (tipo === 'euros' || tipo === 'numero') { const n = Number(v); return Number.isFinite(n) ? n : null }
  if (tipo === 'si_no') return v === true || plano(v) === 'si' || plano(v) === 'true' ? 'si' : 'no'
  return plano(v)
}

function valorPedido(f: Filtro, tipo: TipoCampo): string | number {
  const crudo = String(f.valor ?? '').trim()
  if (!crudo) throw new PedidoMal(`El filtro de «${f.campo}» no lleva valor.`)
  if (tipo === 'euros' || tipo === 'numero') {
    const n = Number(/,\d{1,2}$/.test(crudo) ? crudo.replace(/\./g, '').replace(',', '.') : crudo)
    if (!Number.isFinite(n)) throw new PedidoMal(`«${crudo}» no es un número, y «${f.campo}» lo es.`)
    return n
  }
  if (tipo === 'fecha' && !esFecha(crudo)) throw new PedidoMal(`«${crudo}» no es una fecha AAAA-MM-DD, y «${f.campo}» lo es.`)
  return comparable(crudo, tipo)!
}

function pasa(fila: Fila, f: Filtro, tipo: TipoCampo, pedido: string | number | null): boolean {
  const v = comparable(fila[f.campo], tipo)
  if (f.es === 'vacio') return v === null
  if (f.es === 'con_dato') return v !== null
  if (f.es === 'distinto') return v !== pedido
  if (f.es === 'no_contiene') return !String(v ?? '').includes(String(pedido))
  if (v === null || pedido === null) return false
  switch (f.es) {
    case 'igual': return v === pedido
    case 'contiene': return String(v).includes(String(pedido))
    case 'mayor': return v > pedido
    case 'menor': return v < pedido
    case 'desde': return v >= pedido
    case 'hasta': return v <= pedido
  }
}

export function armarTabla(p: Pedido, crudas: readonly Fila[]): Tabla {
  const def = LISTAS[p.lista]
  const campo = (c: string): Campo => {
    const x = Object.hasOwn(def.campos, c) ? def.campos[c] : null
    if (!x) throw new PedidoMal(`La lista «${p.lista}» no tiene «${c}». Tiene: ${Object.keys(def.campos).join(', ')}.`)
    return x
  }
  const filtros = (p.filtros ?? []).map((f) => {
    const { tipo } = campo(f.campo)
    if (!OPERADORES.includes(f.es)) throw new PedidoMal(`El filtro «${String(f.es)}» no existe. Vale: ${OPERADORES.join(', ')}.`)
    return { f, tipo, valor: f.es === 'vacio' || f.es === 'con_dato' ? null : valorPedido(f, tipo) }
  })
  let filas = crudas.filter((x) => filtros.every(({ f, tipo, valor }) => pasa(x, f, tipo, valor)))
  const total = filas.length
  const deEuros = Object.entries(def.campos).filter(([, c]) => c.tipo === 'euros')
  const suma = (xs: readonly Fila[], c: string) => centimos(xs.reduce((n, x) => n + (Number(x[c]) || 0), 0))
  let columnas: Tabla['columnas']

  if (p.agrupar_por?.length) {
    const claves = [...new Set(p.agrupar_por)]
    claves.forEach(campo)
    const grupos = new Map<string, Fila[]>()
    for (const x of filas) { const k = JSON.stringify(claves.map((c) => x[c] ?? null)); const g = grupos.get(k); if (g) g.push(x); else grupos.set(k, [x]) }
    filas = [...grupos.values()].map((g) => ({
      ...Object.fromEntries(claves.map((c) => [c, g[0][c] ?? null])), cuantos: g.length, ...Object.fromEntries(deEuros.map(([c]) => [c, suma(g, c)])),
    }))
    columnas = [...claves.map((c) => ({ clave: c, ...campo(c) })), { clave: 'cuantos', nombre: 'Cuántos', tipo: 'numero' as const }, ...deEuros.map(([clave, c]) => ({ clave, ...c }))]
  } else {
    const elegidas = p.columnas?.length ? [...new Set(p.columnas)] : Object.keys(def.campos).filter((c) => !def.campos[c].oculto)
    columnas = elegidas.map((c) => ({ clave: c, ...campo(c) }))
  }

  if (p.ordenar_por) {
    const c = p.ordenar_por
    const tipo = c === 'cuantos' && p.agrupar_por?.length ? 'numero' : campo(c).tipo
    const s = p.descendente ? -1 : 1
    // Lo que no tiene dato, siempre al final.
    filas = [...filas].sort((a, b) => {
      const x = comparable(a[c], tipo), y = comparable(b[c], tipo)
      return x === y ? 0 : x === null ? 1 : y === null ? -1 : (typeof x === 'string' ? x.localeCompare(String(y), 'es') : x - Number(y)) * s
    })
  }
  return {
    titulo: limpio(p.titulo).slice(0, 120), columnas: columnas.map(({ clave, nombre, tipo }) => ({ clave, nombre, tipo })), filas, total,
    sumas: total ? deEuros.map(([c, x]) => ({ nombre: x.nombre, valor: suma(crudas.filter((y) => filtros.every(({ f, tipo, valor }) => pasa(y, f, tipo, valor))), c) })) : [],
  }
}

function celda(v: Fila[string] | undefined, tipo: TipoCampo): string {
  if (v === null || v === undefined || v === '') return ''
  if (tipo === 'euros') return euros(Math.round(Number(v) * 100))
  if (tipo === 'fecha') return fecha(String(v))
  if (tipo === 'mes') return `${String(v).slice(5)}/${String(v).slice(0, 4)}`
  if (tipo === 'si_no') return comparable(v, tipo) === 'si' ? 'Sí' : 'No'
  return limpio(v).replace(/\|/g, '/')
}

export function tablaMarkdown(x: Tabla, tope: number): string {
  const derecha = (tipo: TipoCampo) => tipo === 'euros' || tipo === 'numero'
  return [
    `| ${x.columnas.map((c) => c.nombre).join(' | ')} |`, `| ${x.columnas.map((c) => (derecha(c.tipo) ? '---:' : '---')).join(' | ')} |`,
    ...x.filas.slice(0, tope).map((f) => `| ${x.columnas.map((c) => celda(f[c.clave], c.tipo)).join(' | ')} |`),
  ].join('\n')
}

const FILAS_PARA_LA_IA = 60
/** Lo que se le enseña a la IA: cuántas hay, lo que suman y las primeras filas. */
export function textoParaIA(x: Tabla, id: string, cortada: boolean): string {
  if (!x.total) return 'No hay nada con esos filtros.'
  const sumas = x.sumas.length ? ` Suman: ${x.sumas.map((s) => `${s.nombre}, ${euros(Math.round(s.valor * 100))}`).join('; ')}.` : ''
  const corte = x.filas.length > FILAS_PARA_LA_IA ? ` Aquí ves las ${FILAS_PARA_LA_IA} primeras de ${x.filas.length}; la persona ve la tabla entera.` : ''
  return `Tabla ${id}: ${x.total} en total${x.filas.length !== x.total ? `, en ${x.filas.length} grupos` : ''}.${sumas}${corte}${cortada ? ' OJO: hay más de los que Sumied lee de una vez (5.000); acota las fechas y dilo.' : ''}\nPara enseñarla, escribe {{${id}}} sola en una línea.\n\n${tablaMarkdown(x, FILAS_PARA_LA_IA)}`
}

const FILAS_EN_PANTALLA = 5000
/** Cambia cada {{T1}} por su tabla entera. Una que no existe se quita. */
export function conTablas(texto: string, tablas: ReadonlyMap<string, Tabla>): string {
  return texto.replace(/[ \t]*\{\{\s*(T\d+)\s*\}\}[ \t]*/g, (_, id: string) => {
    const x = tablas.get(id)
    return x?.total ? `\n\n${x.titulo ? `**${x.titulo}**\n\n` : ''}${tablaMarkdown(x, FILAS_EN_PANTALLA)}\n\n` : ''
  }).replace(/\n{3,}/g, '\n\n').trim()
}

/** Una respuesta de antes, para recordarla: las tablas largas, solo el principio. Si hace falta el resto, el agente vuelve a mirar. */
export function paraRecordar(respuesta: string, filas = 15): string {
  let seguidas = 0, fuera = 0
  const out: string[] = []
  const cerrar = () => { if (fuera) out.push(`(y ${fuera} filas más que vio la persona)`); fuera = 0; seguidas = 0 }
  for (const l of respuesta.split('\n')) {
    if (!l.startsWith('|')) { cerrar(); out.push(l); continue }
    if (++seguidas <= filas + 2) out.push(l); else fuera++
  }
  cerrar()
  return out.join('\n')
}
