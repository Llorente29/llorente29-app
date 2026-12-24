// src/modules/conta/crm/embudos/clientes/modelo.ts
//
// EMB2 · «Clientes nuevos»: el embudo de ventas (maqueta «Embudos y Tareas», aprobada por Julio el 23/12). Quién puede ser
// cliente, cuánto vale, qué toca hacer con él y cuándo. Lo siguiente de cada uno es su próxima tarea: moverlo de día en
// «Actividades» o en el calendario cambia la fecha de esa tarea. Los embudos copiados de Bitrix24 se ven igual, pero solo se
// mueven allí. Núcleo puro: tests/unit/modules/conta/crm/embudos/clientes.test.ts.
import { diaMadrid, columna, COLUMNAS, diaDeColumna, type Columna } from '@/modules/conta/crm/tareas/modelo'
import type { TareaDeTarjeta } from '@/modules/conta/crm/cobros/modelo'
import { proximas } from '@/modules/conta/crm/cobros/modelo'
import { momentoDe } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { Actividad } from '@/modules/conta/crm/modelo'
import { tareaProxima, type PasoEmbudo, type TarjetaEmbudo } from '../modelo'

export interface Prospecto {
  id: string; titulo: string; paso_id: string | null; paso_desde: string; creado_at: string; actualizado_at: string
  responsable_id: string | null; party_id: string | null; telefono: string | null; correo: string | null; nif: string | null
  importe: number | string | null; origen: string | null; datos: Record<string, unknown> | null; externo_crm: string | null; externo_url: string | null
}
/** Un embudo que se puede ver aquí: el de Sumied o uno copiado de Bitrix24. */
export interface Fuente { id: string; objetoId: string; clave: string; nombre: string; deBitrix: boolean }
/** EMB3 · Un embudo creado en el despacho: tiene su pestaña. «Ventas» y los de Bitrix24 comparten la de «Clientes nuevos». */
export const esPropio = (f: Pick<Fuente, 'clave' | 'deBitrix'>) => !f.deBitrix && f.clave !== 'ventas'
/** Un campo de la ficha (conta_crm_atributo); los de lista traen sus opciones y, si lo tienen, su precio. */
export interface Campo { clave: string; nombre: string; tipo: string; opciones: Record<string, unknown> }
export interface Opcion { clave: string; nombre: string; precio?: number; /** Se quitó de la lista: solo sirve para leer lo que ya lo tenía. */ fuera?: boolean }

export const opcionesDe = (campos: readonly Campo[], clave: string): Opcion[] => {
  const l = campos.find((c) => c.clave === clave)?.opciones?.opciones
  return Array.isArray(l) ? (l as Opcion[]) : []
}

export interface TarjetaCliente extends TarjetaEmbudo {
  telefono: string | null; correo: string | null; tipo: string | null; origen: string | null; sinContestar: boolean
  url: string | null; ficha: Prospecto
}
export interface ColumnaClientes { paso: PasoEmbudo; tarjetas: TarjetaCliente[]; totalCent: number; color: string }

const DIA = 86_400_000
const ORIGENES: Record<string, string> = { whatsapp: 'WhatsApp', correo: 'Correo', web: 'Web', llamada: 'Llamada', bitrix24: 'Bitrix24', pantalla: 'A mano' }
export const origenDe = (f: Pick<Prospecto, 'origen' | 'datos'>, campos: readonly Campo[]): string | null => {
  const canal = f.datos?.canal
  if (typeof canal === 'string' && canal) return opcionesDe(campos, 'canal').find((o) => o.clave === canal)?.nombre ?? canal
  return f.origen ? ORIGENES[f.origen] ?? f.origen : null
}

export const enCent = (v: number | string | null | undefined): number => { const n = Number(v ?? 0); return Number.isFinite(n) ? Math.round(n * 100) : 0 }
/** «1.200 €», y con céntimos solo si los tiene. */
export const eur = (cent: number): string =>
  `${(cent / 100).toLocaleString('es-ES', { minimumFractionDigits: cent % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: 'always' })} €`
/** Lo escrito en una caja de importe, en euros: null si está vacía; NaN si no se entiende. */
export function leerImporte(texto: string): number | null {
  const t = texto.replace(/[\s€]/g, '')
  if (!t) return null
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return NaN
  return Number(/^\d{1,3}(\.\d{3})+(,|$)/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.'))
}

// ── El color de cada paso ──────────────────────────────────────────────────────────────────────────────────────────
const PALETA = ['#2f5fe8', '#b85c0c', '#6b4be0', '#0b7c9c', '#a32a6b', '#4d6b0f']
const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrasteConBlanco = (hex: string) => 1.05 / (luz(hex) + 0.05)
/** El color del paso, oscurecido lo justo para que su nombre se lea en blanco (4,5 a 1). Sin color suyo, uno por su orden. */
export function colorDePaso(p: Pick<PasoEmbudo, 'cierre'> & { color?: string | null }, i: number): string {
  let c = /^#[0-9a-f]{6}$/i.test(p.color ?? '') ? p.color! : p.cierre === 'ganado' ? '#157f4e' : p.cierre === 'perdido' ? '#5a6172' : PALETA[i % PALETA.length]
  while (contrasteConBlanco(c) < 4.5) c = `#${[1, 3, 5].map((k) => Math.floor(parseInt(c.slice(k, k + 2), 16) * 0.94).toString(16).padStart(2, '0')).join('')}`
  return c
}

/** Lo que llega sin paso (de Bitrix24 o de un paso que ya no existe) va delante, en su columna: nada se queda sin ver (regla 7). */
const SIN_PASO: PasoEmbudo = { id: 'sin-paso', clave: 'sin_paso', nombre: 'Sin paso', orden: -1, dias_max: null, cierre: null }

/** `tareas` sin definir: aún no se han leído, y la tarjeta no dice nada de ellas. */
export function columnasClientes(pasos: readonly (PasoEmbudo & { color?: string | null })[], fichas: readonly Prospecto[], tareas: readonly TareaDeTarjeta[] | undefined,
  sinContestar: ReadonlySet<string>, campos: readonly Campo[], ahora: Date): ColumnaClientes[] {
  const suya = tareas && proximas(tareas)
  const orden = [...pasos].sort((a, b) => Number(!!a.cierre) - Number(!!b.cierre) || a.orden - b.orden)
  const conocidos = new Set(pasos.map((p) => p.id))
  const todos = fichas.some((f) => !f.paso_id || !conocidos.has(f.paso_id)) ? [SIN_PASO, ...orden] : orden
  const tipos = opcionesDe(campos, 'servicio')
  return todos.map((paso, i) => {
    const tarjetas = fichas.filter((f) => (paso === SIN_PASO ? !f.paso_id || !conocidos.has(f.paso_id) : f.paso_id === paso.id)).map((f): TarjetaCliente => {
      const dias = Math.max(0, Math.floor((ahora.getTime() - Date.parse(f.paso_desde)) / DIA)), cent = enCent(f.importe)
      const servicio = f.datos?.servicio
      return {
        id: f.id, nombre: f.titulo, paso, pasoDesde: f.paso_desde, dias, parada: !paso.cierre && paso.dias_max != null && dias > paso.dias_max,
        responsableId: f.responsable_id, partyId: f.party_id, puntos: [], importe: cent ? eur(cent) : null, importeCent: cent, apoyo: null,
        tarea: suya && tareaProxima(suya.get(f.id), ahora), pideTarea: !paso.cierre,
        telefono: f.telefono, correo: f.correo, tipo: typeof servicio === 'string' && servicio ? tipos.find((o) => o.clave === servicio)?.nombre ?? servicio : null,
        origen: origenDe(f, campos), sinContestar: sinContestar.has(f.id), url: f.externo_url, ficha: f,
      }
    })
    return { paso, tarjetas, totalCent: tarjetas.reduce((s, t) => s + t.importeCent, 0), color: colorDePaso(paso, i) }
  })
}

/** EMB3 · Cuántas fichas sin cerrar hay en un embudo y cuántas pasan de los días de su paso. */
export function cifrasDe(r: { pasos: readonly { id: string; embudo_id: string; dias_max: number | null }[]; fichas: readonly { embudo_id: string; paso_id: string | null; paso_desde: string }[] } | null, embudo: string, ahora: number): { vivas: number; paradas: number } {
  const max = new Map((r?.pasos ?? []).filter((p) => p.embudo_id === embudo).map((p) => [p.id, p.dias_max]))
  const suyas = (r?.fichas ?? []).filter((f) => f.paso_id && max.has(f.paso_id))
  return { vivas: suyas.length, paradas: suyas.filter((f) => { const d = max.get(f.paso_id!); return d != null && Math.floor((ahora - Date.parse(f.paso_desde)) / DIA) > d }).length }
}

// ── Buscar y filtrar ───────────────────────────────────────────────────────────────────────────────────────────────
export type Aparte = 'vencidas' | 'nada' | 'sin_contestar' | 'parados' | 'mios'
export const APARTES: readonly { clave: Aparte; nombre: string }[] = [
  { clave: 'vencidas', nombre: 'Vencidos' }, { clave: 'nada', nombre: 'Sin nada previsto' }, { clave: 'sin_contestar', nombre: 'Sin contestar' }, { clave: 'parados', nombre: 'Parados' }, { clave: 'mios', nombre: 'Míos' },
]
export const esDe = (a: Aparte, t: TarjetaCliente, yo: string | null): boolean =>
  !t.paso.cierre && (a === 'vencidas' ? t.tarea?.plazo === 'vencidas' : a === 'nada' ? t.tarea === null : a === 'sin_contestar' ? t.sinContestar : a === 'parados' ? t.parada : !!yo && t.responsableId === yo)

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Por nombre, correo, tipo o NIF; y por teléfono aunque se escriba con espacios o sin prefijo. */
export function encaja(t: TarjetaCliente, texto: string): boolean {
  const q = llano(texto.trim())
  if (!q) return true
  const cifras = q.replace(/\D/g, '')
  return llano([t.nombre, t.correo, t.tipo, t.ficha.nif].filter(Boolean).join(' ')).includes(q)
    || (cifras.length >= 3 && /^[\d\s+().-]+$/.test(q) && (t.telefono ?? '').replace(/\D/g, '').includes(cifras))
}
export const filtrarClientes = (cols: readonly ColumnaClientes[], f: { texto: string; aparte: Aparte | null }, yo: string | null): ColumnaClientes[] =>
  (!f.texto.trim() && !f.aparte ? [...cols] : cols.map((c) => {
    const tarjetas = c.tarjetas.filter((t) => encaja(t, f.texto) && (!f.aparte || esDe(f.aparte, t, yo)))
    return { ...c, tarjetas, totalCent: tarjetas.reduce((s, t) => s + t.importeCent, 0) }
  }))
export const todosClientes = (cols: readonly ColumnaClientes[]): TarjetaCliente[] => cols.flatMap((c) => c.tarjetas)

// ── Por lo siguiente que toca ──────────────────────────────────────────────────────────────────────────────────────
export type ClavePlazo = Exclude<Columna, 'cerradas'> | 'nada'
export interface ColumnaPlazo { clave: ClavePlazo; nombre: string; tarjetas: TarjetaCliente[]; totalCent: number; dia: string | null | undefined }
/** Los vivos por la fecha de su próxima tarea. «Sin fecha» solo sale si hay alguno; al final, los que no tienen nada previsto. */
export function porLoSiguiente(cols: readonly ColumnaClientes[], ahora: Date): ColumnaPlazo[] {
  const grupos = new Map<ClavePlazo, TarjetaCliente[]>()
  for (const t of todosClientes(cols)) {
    if (t.paso.cierre || t.tarea === undefined) continue
    const k = t.tarea ? columna({ estado: 'pendiente', vence_at: t.tarea.vence }, ahora) as ClavePlazo : 'nada'
    grupos.set(k, [...(grupos.get(k) ?? []), t])
  }
  const vence = (t: TarjetaCliente) => t.tarea?.vence ?? ''
  const hecha = (clave: ClavePlazo, nombre: string): ColumnaPlazo => {
    const tarjetas = (grupos.get(clave) ?? []).sort((a, b) => vence(a).localeCompare(vence(b)) || b.dias - a.dias)
    return { clave, nombre, tarjetas, totalCent: tarjetas.reduce((s, t) => s + t.importeCent, 0), dia: clave === 'nada' ? undefined : diaDeColumna(clave, ahora) }
  }
  return [...COLUMNAS.filter((c) => c.clave !== 'cerradas' && (c.clave !== 'sin_fecha' || grupos.has('sin_fecha'))).map((c) => hecha(c.clave as ClavePlazo, c.nombre)), hecha('nada', 'Sin nada previsto')]
}

/** Los vivos por el día (de Madrid) de su próxima tarea. */
export function porDiaClientes(cols: readonly ColumnaClientes[]): Map<string, TarjetaCliente[]> {
  const m = new Map<string, TarjetaCliente[]>()
  for (const t of todosClientes(cols)) if (!t.paso.cierre && t.tarea?.vence) { const d = diaMadrid(new Date(t.tarea.vence)); m.set(d, [...(m.get(d) ?? []), t]) }
  return m
}

// ── Lo que se lee ──────────────────────────────────────────────────────────────────────────────────────────────────
export const tiempoEnPaso = (t: Pick<TarjetaEmbudo, 'dias' | 'parada'>) =>
  (t.parada ? `Parado ${t.dias === 1 ? '1 día' : `${t.dias} días`}` : t.dias ? `${t.dias === 1 ? '1 día' : `${t.dias} días`} en el paso` : 'Entró hoy')

/** Pasados 24 horas desde lo último que escribió el cliente, WhatsApp solo deja mandar una plantilla aprobada. */
export const dejaWhatsApp = (ultimaEntrada: string | null | undefined, ahora: Date) => !!ultimaEntrada && ahora.getTime() - Date.parse(ultimaEntrada) < DIA

export type IconoHecho = 'whatsapp' | 'correo' | 'llamada' | 'nota' | 'tarea' | 'paso' | 'cambio' | 'pago' | 'firma'
export interface Hecho { id: string; at: string; icono: IconoHecho; clase: 'conversacion' | 'cambio'; titulo: string; texto: string | null; quien: string | null }
const CAMPOS: Record<string, string> = { titulo: 'Nombre', telefono: 'Teléfono', correo: 'Correo', nif: 'NIF', importe: 'Importe', responsable_id: 'Quién lo lleva', party_id: 'Su ficha de cliente', archivado_at: 'Archivado', origen: 'Origen' }

/** EMB8 · Lo contestado en un formulario, una pregunta por línea. */
function respuestasDe(r: unknown): string | null {
  return (Array.isArray(r) ? (r as { pregunta?: unknown; dice?: unknown }[]) : []).map((x) => `${String(x.pregunta ?? '')}: ${String(x.dice ?? '')}`).join('\n') || null
}

/** El historial de una ficha en frases que se entienden: «Pasa a «Propuesta enviada»», «Importe: 1.200 €». */
export function historialDe(actividad: readonly Actividad[], n: { pasos: readonly PasoEmbudo[]; campos: readonly Campo[]; persona: (u: string) => string }): Hecho[] {
  const valor = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return 'vacío'
    if (k === 'importe') return eur(enCent(v as number))
    if (k === 'responsable_id') return n.persona(String(v))
    if (k.startsWith('datos.')) return opcionesDe(n.campos, k.slice(6)).find((o) => o.clave === v)?.nombre ?? String(v)
    return String(v)
  }
  return actividad.map((a): Hecho => {
    const quien = a.autor_id ? n.persona(a.autor_id) : a.origen === 'copia_bitrix' ? 'Bitrix24' : a.origen === 'automatizacion' ? 'Automatización' : null
    const base = { id: a.id, at: a.at, quien, texto: null as string | null }
    const texto = typeof a.datos?.texto === 'string' ? a.datos.texto : null
    if (a.tipo === 'llamada') return { ...base, icono: 'llamada', clase: 'conversacion', titulo: 'Llamada', texto }
    if (a.tipo === 'pago') return { ...base, icono: 'pago', clase: 'cambio', titulo: 'Ha pagado', texto }
    if (a.tipo === 'sistema' && a.datos?.firma) return { ...base, icono: 'firma', clase: 'conversacion', titulo: 'Documento firmado', texto }
    if (a.tipo === 'sistema' && a.datos?.formulario) return { ...base, icono: 'nota', clase: 'conversacion', titulo: texto ?? 'Ha rellenado un formulario', texto: respuestasDe(a.datos.respuestas) }
    if (a.tipo === 'sistema' && a.datos?.respuesta) return { ...base, icono: a.datos.respuesta === 'acepta' ? 'pago' : 'cambio', clase: 'conversacion', titulo: a.datos.respuesta === 'acepta' ? 'Acepta el presupuesto' : 'No le interesa el presupuesto', texto }
    if (a.tipo === 'sistema' && a.origen === 'cita' && texto) return { ...base, icono: 'tarea', clase: 'conversacion', titulo: texto }
    if (a.tipo === 'cambio') {
      const c = (a.datos?.cambios ?? {}) as Record<string, { antes?: unknown; despues?: unknown }>
      const resto = Object.keys(c).filter((k) => k !== 'paso_id' && !(k === 'embudo_id' && 'paso_id' in c) && !k.startsWith('externo_'))
        .map((k) => {
          const nombre = CAMPOS[k] ?? n.campos.find((x) => `datos.${x.clave}` === k)?.nombre ?? k.replace(/^datos\./, '')
          return k === 'archivado_at' ? (c[k].despues ? 'Quitado del tablero' : 'Vuelve al tablero') : k === 'party_id' ? nombre : `${nombre}: ${valor(k, c[k].despues)}`
        })
      if ('paso_id' in c) return { ...base, icono: 'paso', clase: 'cambio', titulo: `Pasa a «${n.pasos.find((p) => p.id === c.paso_id.despues)?.nombre ?? 'otro paso'}»`, texto: resto.join(' · ') || null }
      return { ...base, icono: 'cambio', clase: 'cambio', titulo: resto.join(' · ') || 'Datos al día' }
    }
    const m = momentoDe(a, new Map())
    const icono: IconoHecho = a.tipo.startsWith('wa_') ? 'whatsapp' : a.tipo.startsWith('correo_') ? 'correo' : a.tipo === 'nota' ? 'nota' : a.tipo === 'tarea' ? 'tarea' : 'cambio'
    return { ...base, icono, clase: m.clase === 'conversacion' ? 'conversacion' : 'cambio', titulo: a.tipo === 'sistema' && a.datos?.accion === 'creada' ? 'Entra en el embudo' : m.titulo, texto: m.texto }
  })
}
