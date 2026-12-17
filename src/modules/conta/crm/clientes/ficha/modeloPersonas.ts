// FD8 · «Personas y empresas»: lo puro de la sección. Cada persona o empresa relacionada es una fila con su relación y %, una línea
// de contexto de SU ficha (si también es cliente) y, si es una propuesta, quién la propone. Sin red: las lecturas están en
// datosPersonas.ts y las escrituras en relaciones/api.ts. Regla 7: nada se oculta; las propuestas suben, no se esconden las demás.
import type { OrigenRelacion, Papel, RelacionDeFicha } from '@/modules/conta/crm/clientes/relaciones/modelo'
import { mesEnPalabras } from '../../../../../../supabase/functions/_shared/cobro/recibo'
import { euros } from '../../../../../../supabase/functions/_shared/tarifa/precio'
import { ultimaNota, type NotaGuardada } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'
import type { FilaFuente } from '@/modules/conta/crm/clientes/ficha/modelo'

/** Lo que se sabe de la OTRA ficha (conta_crm_cliente_estado): su estado estimado, si el CRM externo lo contradice. */
export interface EstadoOtraFicha {
  party_id: string; estado: 'activo' | 'inactivo'; revisar: boolean; solo_renta: boolean
}

export interface FilaPersona {
  id: string
  nombre: string
  otraFicha: string | null
  /** «Administrador y socio · 100 %», visto desde esta ficha. */
  relacion: string
  papelId: Papel
  porcentaje: number | null
  detalle: string | null
  propuesta: boolean
  origen: OrigenRelacion
  /** Quién la propone, en palabras: «Propuesta de Bitrix24». */
  quienPropone: string | null
  desdeLaOtra: boolean
  /** «También cliente · activo». Null si no tiene ficha propia. */
  contexto: string | null
  /** Ámbar si hay algo que mirar (la otra ficha se ve contradicha por el CRM externo). */
  tonoContexto: 'normal' | 'aviso'
}

/** Lo mínimo de conta_recibo que hace falta para decir lo que paga la otra ficha. */
export type NotaDeOtra = Pick<NotaGuardada, 'mes' | 'numero' | 'estado' | 'total_cent' | 'cobrar_cent'>

/**
 * Lo que paga la otra ficha: el total de su ÚLTIMA nota de cargo no cancelada (cobrar_cent ?? total_cent), nunca las
 * suscripciones antiguas de GoCardless (muertas desde el 4/01). Sin nota lo dice: nunca un 0 ni un hueco.
 */
export function textoPaga(notas: readonly NotaDeOtra[] | undefined): string {
  const u = ultimaNota([...(notas ?? [])] as NotaGuardada[])
  if (!u) return 'sin nota de cargo'
  return `paga ${euros(u.cobrar_cent ?? u.total_cent)} (nota de ${mesEnPalabras(u.mes).replace(/ de \d{4}$/, '')})`
}

/** La línea de contexto de la otra ficha. Sin ficha → null; con ficha pero sin estado calculado, lo dice. */
export function contextoDeLaOtra(otraFicha: string | null, e: EstadoOtraFicha | undefined, notas?: readonly NotaDeOtra[]): { texto: string | null; tono: 'normal' | 'aviso' } {
  if (!otraFicha) return { texto: null, tono: 'normal' }
  if (!e) return { texto: 'También cliente · estado sin calcular todavía', tono: 'normal' }
  const partes = ['También cliente']
  if (e.solo_renta) partes.push('solo renta')
  partes.push(e.estado === 'activo' ? 'activo' : 'inactivo')
  partes.push(textoPaga(notas))
  if (e.revisar) partes.push('por revisar')
  return { texto: partes.join(' · '), tono: e.revisar ? 'aviso' : 'normal' }
}

/** Filas de la sección: propuestas primero (hay que decidirlas), luego las confirmadas; por nombre dentro de cada grupo. */
export function filasPersonas(rels: readonly RelacionDeFicha[], estados: ReadonlyMap<string, EstadoOtraFicha>, notas: ReadonlyMap<string, readonly NotaDeOtra[]> = new Map()): FilaPersona[] {
  return rels.map((r) => {
    const c = contextoDeLaOtra(r.otraFicha, r.otraFicha ? estados.get(r.otraFicha) : undefined, r.otraFicha ? notas.get(r.otraFicha) : undefined)
    return {
      id: r.id, nombre: r.nombre, otraFicha: r.otraFicha, relacion: r.papel, papelId: r.papelId, porcentaje: r.porcentaje, detalle: r.detalle,
      propuesta: r.propuesta, origen: r.origen, quienPropone: r.propuesta ? PROPONE[r.origen] : null, desdeLaOtra: r.desdeLaOtra,
      contexto: c.texto, tonoContexto: c.tono,
    }
  }).sort((a, b) => Number(b.propuesta) - Number(a.propuesta) || a.nombre.localeCompare(b.nombre, 'es'))
}

const PROPONE: Record<OrigenRelacion, string> = { a_mano: 'Propuesta apuntada a mano', bitrix: 'Propuesta de Bitrix24', motor: 'Propuesta de Sumied: comparten teléfono o correo' }

/** El resumen de la barra de sección: «3 personas y empresas · 1 propuesta por decidir». Nada que prometa. */
export function resumenPersonas(confirmadas: number, propuestas: number, contactos: number): string {
  const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`
  const total = confirmadas + propuestas + contactos
  if (total === 0) return 'Socios, administradores, grupo y contactos'
  const partes = [n(confirmadas + contactos, 'persona o empresa', 'personas y empresas')]
  if (propuestas > 0) partes.push(n(propuestas, 'propuesta por decidir', 'propuestas por decidir'))
  return partes.join(' · ')
}

// ── Correos ──────────────────────────────────────────────────────────────────

export interface CorreoDe { correo: string; paraQue: string }

/** «@ 3 correos»: los de la empresa y los de cada contacto de Bitrix24, sin repetir, cada uno con para qué sirve. */
export function correosDe(fuentes: readonly FilaFuente[]): CorreoDe[] {
  const vistos = new Set<string>()
  const fuera: CorreoDe[] = []
  const vivas = fuentes.filter((f) => !f.borrado_externo_at && f.correo?.trim())
  for (const f of [...vivas.filter((x) => x.tipo === 'company'), ...vivas.filter((x) => x.tipo === 'contact')]) {
    const correo = f.correo!.trim()
    const k = correo.toLowerCase()
    if (vistos.has(k)) continue
    vistos.add(k)
    fuera.push({ correo, paraQue: f.tipo === 'company' ? 'Empresa en Bitrix24' : `Contacto: ${f.nombre?.trim() || `Contacto ${f.externo_id}`}` })
  }
  return fuera
}

/** La frase de confirmación al decidir una propuesta (regla 8: dice a quién y qué quedó). */
export function fraseDecision(f: Pick<FilaPersona, 'nombre' | 'relacion'>, confirmar: boolean): string {
  return confirmar
    ? `Confirmada: ${f.nombre} (${f.relacion}). Ya cuenta como relación del cliente.`
    : `Descartada: ${f.nombre}. Sumied no la volverá a proponer.`
}
