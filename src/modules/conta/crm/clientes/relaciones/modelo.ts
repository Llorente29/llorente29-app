// src/modules/conta/crm/clientes/relaciones/modelo.ts
//
// CRM25 · Relaciones de cada cliente y bandeja de duplicados (módulo 3 del mapa, PR 4). Lo puro: cómo se dice cada papel
// (visto desde las dos fichas), la lista de relaciones de una ficha y las frases de lo que ha pasado al unir. Sin red.

export type Papel = 'administrador' | 'socio' | 'admin_socio' | 'titular' | 'conyuge' | 'familiar' | 'representante' | 'empleado' | 'recomendo' | 'otro'
export type EstadoRelacion = 'propuesta' | 'confirmada' | 'descartada'
export type OrigenRelacion = 'a_mano' | 'bitrix' | 'motor'

/** Lo que es la otra parte para el cliente (la fila dice: con_party ES <papel> DE party_id). */
export const PAPELES: { id: Papel; etiqueta: string; deLaOtra: string; conPorcentaje?: boolean }[] = [
  { id: 'administrador', etiqueta: 'Administrador', deLaOtra: 'Administra' },
  { id: 'socio', etiqueta: 'Socio', deLaOtra: 'Socio de', conPorcentaje: true },
  { id: 'admin_socio', etiqueta: 'Administrador y socio', deLaOtra: 'Administra y es socio de', conPorcentaje: true },
  { id: 'titular', etiqueta: 'Titular (autónomo de la sociedad)', deLaOtra: 'Su sociedad' },
  { id: 'conyuge', etiqueta: 'Cónyuge', deLaOtra: 'Cónyuge' },
  { id: 'familiar', etiqueta: 'Familiar', deLaOtra: 'Familiar' },
  { id: 'representante', etiqueta: 'Representante', deLaOtra: 'Representa a' },
  { id: 'empleado', etiqueta: 'Empleado', deLaOtra: 'Trabaja en' },
  { id: 'recomendo', etiqueta: 'Lo recomendó', deLaOtra: 'Recomendó a' },
  { id: 'otro', etiqueta: 'Otra relación', deLaOtra: 'Otra relación' },
]
const POR_ID = new Map(PAPELES.map((p) => [p.id, p]))
export const llevaPorcentaje = (p: Papel): boolean => !!POR_ID.get(p)?.conPorcentaje

const pct = (n: number | string | null): string | null => {
  if (n === null || n === undefined || n === '') return null
  const v = typeof n === 'number' ? n : Number(n)
  return Number.isFinite(v) ? `${v.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %` : null
}

/** El papel en palabras, visto desde una ficha: desde party_id, lo que es la otra; desde con_party, lo que es ella de party_id. */
export function papelEnPalabras(papel: Papel, porcentaje: number | string | null, desdeLaOtra: boolean): string {
  const p = POR_ID.get(papel)
  const base = p ? (desdeLaOtra ? p.deLaOtra : p.etiqueta) : papel
  const conPct = p?.conPorcentaje ? pct(porcentaje) : null
  return conPct ? `${base} · ${conPct}` : base
}

export const ORIGEN: Record<OrigenRelacion, string> = { a_mano: 'Apuntada a mano', bitrix: 'Lo dice Bitrix24', motor: 'Comparten teléfono o correo' }

export interface FilaRelacion {
  id: string; party_id: string; con_party: string | null; con_nombre: string | null; papel: Papel; porcentaje: number | string | null
  detalle: string | null; estado: EstadoRelacion; origen: OrigenRelacion; duplicado_id: string | null
}

export interface RelacionDeFicha {
  id: string; nombre: string; otraFicha: string | null; papel: string; detalle: string | null; propuesta: boolean; origen: OrigenRelacion
  /** Para editarla: el papel tal cual y si se ve desde la otra ficha. */
  papelId: Papel; porcentaje: number | null; desdeLaOtra: boolean
}

/**
 * Las relaciones de una ficha (confirmadas y propuestas; nunca las descartadas), vistas desde ella: las suyas y las que
 * otras fichas apuntaron hacia ella. Primero las confirmadas, luego las propuestas; por nombre.
 */
export function relacionesDeFicha(partyId: string, filas: readonly FilaRelacion[], nombres: ReadonlyMap<string, string>): RelacionDeFicha[] {
  const fuera: RelacionDeFicha[] = []
  for (const r of filas) {
    if (r.estado === 'descartada') continue
    const desdeLaOtra = r.party_id !== partyId
    if (desdeLaOtra && r.con_party !== partyId) continue
    const otra = desdeLaOtra ? r.party_id : r.con_party
    const nombre = otra ? nombres.get(otra) ?? 'Otra ficha de cliente' : r.con_nombre?.trim() || 'Sin nombre'
    const n = r.porcentaje === null || r.porcentaje === '' ? null : Number(r.porcentaje)
    fuera.push({
      id: r.id, nombre, otraFicha: otra, papel: papelEnPalabras(r.papel, r.porcentaje, desdeLaOtra), detalle: r.detalle,
      propuesta: r.estado === 'propuesta', origen: r.origen, papelId: r.papel, porcentaje: Number.isFinite(n) ? n : null, desdeLaOtra,
    })
  }
  return fuera.sort((a, b) => Number(a.propuesta) - Number(b.propuesta) || a.nombre.localeCompare(b.nombre, 'es'))
}

// ── La bandeja ───────────────────────────────────────────────────────────────

export interface LadoDuplicado {
  party: string | null; nombre: string | null; nif: string | null; archivada: boolean; correo: string | null; telefono: string | null; url: string | null
  creado: string | null; externo: string | null; estado: 'activo' | 'inactivo' | null; revisar: boolean | null; cobroAlMes: number | string | null
  soloRenta: boolean | null; fuentes: number | null; codigo: number | null; contabilidad: boolean
}
export interface PropuestaDuplicado { id: string; clase: 'confirmar' | 'revisar' | 'relacion'; motivo: string; papel: 'administrador' | 'familia' | null; detectado: string; a: LadoDuplicado; b: LadoDuplicado }
export interface PropuestaRelacion {
  id: string; papel: Papel; porcentaje: number | string | null; detalle: string | null; origen: OrigenRelacion
  party: string; nombre: string | null; nif: string | null; conParty: string | null; conNombre: string | null; conNif: string | null
}
export interface UnionHecha { id: string; resumen: string; quien: string; at: string; queda: string; deshecha: boolean }
export interface Bandeja {
  duplicados: PropuestaDuplicado[]; relaciones: PropuestaRelacion[]; uniones: UnionHecha[]
  decididas: { unidas: number; descartadas: number; relaciones: number }
}

export type PestanaBandeja = 'confirmar' | 'revisar' | 'relaciones' | 'hechas'
export const PESTANAS: { id: PestanaBandeja; etiqueta: string; ayuda: string }[] = [
  { id: 'confirmar', etiqueta: 'Mismo cliente', ayuda: 'Se llaman igual y una de las dos no tiene NIF válido: casi seguro que son el mismo. Únelas en un clic.' },
  { id: 'revisar', etiqueta: 'Por revisar', ayuda: 'Se llaman igual pero tienen NIF distinto: puede ser el mismo cliente con un NIF mal puesto, o dos personas que se llaman igual.' },
  { id: 'relaciones', etiqueta: 'Relaciones', ayuda: 'Fichas distintas que comparten teléfono o correo, y los administradores y socios que dice Bitrix24. Nunca se unen: se relacionan.' },
  { id: 'hechas', etiqueta: 'Hechas', ayuda: 'Las últimas uniones, con «Deshacer» mientras nada de lo movido haya cambiado.' },
]

/** Cuántas hay en cada pestaña (las relaciones suman las del motor y las de Bitrix24). */
export function contarBandeja(b: Bandeja | undefined): Record<PestanaBandeja, number> {
  const d = b?.duplicados ?? []
  return {
    confirmar: d.filter((x) => x.clase === 'confirmar').length,
    revisar: d.filter((x) => x.clase === 'revisar').length,
    relaciones: d.filter((x) => x.clase === 'relacion').length + (b?.relaciones.length ?? 0),
    hechas: b?.uniones.filter((u) => !u.deshecha).length ?? 0,
  }
}

/** El papel que se propone por defecto al relacionar dos fichas que comparten teléfono o correo. */
export const papelPorDefecto = (p: PropuestaDuplicado['papel']): Papel => (p === 'administrador' ? 'admin_socio' : 'familiar')

/** Lo que pasaría (o ha pasado) al unir, en una frase para el botón y la confirmación. */
export interface ResultadoUnir {
  puede?: boolean; porque?: string; crmUnion?: string
  queda: { id: string; nombre: string; nif: string | null }; seVa: { id: string; nombre: string; nif: string | null }
  porqueQueda: string; movidos: { que: string; tabla: string; n: number }[]; avisos: { que: string; texto: string }[]
  crm: { fuentes: number; registros: number; tareas: number; notas: number }; frase: string; fraseCrm: string
}

/** Lo que pasa a la ficha que queda, en una lista corta (lo de facturar y lo del CRM). */
export function loQuePasa(r: ResultadoUnir): string[] {
  const fuera = r.movidos.map((m) => (['conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_cliente_cp_buscado'].includes(m.tabla) ? m.que : `${m.que} (${m.n})`))
  const c = r.crm
  if (c.fuentes) fuera.push(`${c.fuentes} ${c.fuentes === 1 ? 'ficha' : 'fichas'} de Bitrix24`)
  if (c.registros) fuera.push(`${c.registros} de embudo`)
  if (c.tareas) fuera.push(`${c.tareas} ${c.tareas === 1 ? 'tarea' : 'tareas'}`)
  if (c.notas) fuera.push(`${c.notas} ${c.notas === 1 ? 'nota' : 'notas'}`)
  return fuera
}
