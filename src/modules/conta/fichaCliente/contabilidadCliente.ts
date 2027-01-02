// src/modules/conta/fichaCliente/contabilidadCliente.ts
//
// Sumied (21/12) · Lo que dice la sección «Contabilidad» de la ficha del cliente, puro, para la prueba.
// SeccionContabilidad.tsx lee y pinta; services/fichaClienteService.ts lee.
//
// Cuenta con la MISMA vara que Hoy y la Bandeja (regla 31): lo que espera tu sí sale de la Bandeja (los mismos elementos
// que se aprueban allí) y lo que necesita a la persona, de conta_pendientes (lo que cuenta Hoy).

import type { EmpresaResumen } from '@/modules/conta/empresa/contexto'
import type { CuentaMia } from '@/modules/multitenancy/lib/misEmpresas'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import { TRABAJOS, numeroEs, pluralEs, type ClaveTrabajo } from '@/modules/conta/hoy/hoyDespacho'
import { NOMBRE_TIPO, TIPOS_BANDEJA, itemsDe, type BandejaEmpresa, type ItemBandeja, type TipoBandeja } from '@/modules/conta/bandeja/bandeja'

/** Lo leído de un cliente. null en una parte: no se ha podido leer. */
export interface TrabajoCliente {
  pendientes: Pendientes | null
  bandeja: BandejaEmpresa
}

// ── De la ficha del CRM a su contabilidad ─────────────────────────────────────────────────────────

/** La fila de conta_despacho_empresa del cliente. */
export interface FilaDespacho { company_id: string | null }

export type ContabilidadDe =
  | { que: 'empresa'; empresa: EmpresaResumen }
  /** Sin fila en el despacho: no tiene NIF o quedó dudosa en la unión. */
  | { que: 'sin_unir' }
  /** Está en el despacho, pero su contabilidad aún no está en Sumied (las de ERP10 sin traer, las de solo renta). */
  | { que: 'sin_contabilidad' }
  /** La lleva en su propia cuenta de Sumied: desde esta no se lee. */
  | { que: 'otra_cuenta'; companyId: string }

/**
 * La empresa de contabilidad de un cliente. Solo vale una de las de ESTA cuenta (activas o inactivas): las lecturas
 * filtran por la cuenta (regla 9), y una de otra saldría vacía, como si no tuviera nada pendiente.
 */
export function contabilidadDe(fila: FilaDespacho | null, empresas: readonly EmpresaResumen[]): ContabilidadDe {
  if (!fila) return { que: 'sin_unir' }
  if (!fila.company_id) return { que: 'sin_contabilidad' }
  const empresa = empresas.find((e) => e.id === fila.company_id)
  return empresa ? { que: 'empresa', empresa } : { que: 'otra_cuenta', companyId: fila.company_id }
}

/** La cuenta de las tuyas que tiene esa empresa, o null. */
export function cuentaDeLaEmpresa(cuentas: readonly CuentaMia[], companyId: string): CuentaMia | null {
  return cuentas.find((c) => c.sociedades.some((s) => s.id === companyId)) ?? null
}

// ── «Solo necesito que me digas esto», de este cliente ───────────────────────────────────────────

export interface FilaCliente {
  clave: ClaveTrabajo
  numero: number
  titulo: string
  quien: string
  tono: 'accion' | 'duda'
  /** Lo que se aprueba con «Aprobar N» (solo los tres tipos de la Bandeja). */
  listas: ItemBandeja[]
  /** El tipo de la Bandeja, si lo es. */
  tipo: TipoBandeja | null
}

const esTipoBandeja = (c: ClaveTrabajo): c is TipoBandeja => (TIPOS_BANDEJA as readonly string[]).includes(c)

/** «8 listas para aprobar; 1 factura para mirar tú». */
function quienDe(tipo: TipoBandeja, total: number, listas: number): string {
  const t = NOMBRE_TIPO[tipo]
  if (listas === total) return total === 1 ? 'Lo he dejado listo yo' : 'Todo lo he dejado listo yo'
  if (listas > 0) return `${numeroEs(listas)} ${listas === 1 ? 'lista' : 'listas'} para aprobar; ${pluralEs(total - listas, t.uno, t.varios)} para mirar tú`
  return total === 1 ? 'Necesito que lo mires tú' : 'Necesito que los mires tú'
}

/**
 * Una fila por trabajo con algo, en el orden de Hoy. Lo que se aprueba se cuenta con los elementos de la Bandeja, quitando
 * lo ya aprobado en esta pantalla (`fuera`); lo que necesita a la persona, con conta_pendientes. Lo que no se ha podido
 * leer va en `sinLeer`, con su nombre: nunca pasa por «nada pendiente».
 */
export function filasDelCliente(l: TrabajoCliente, fuera: ReadonlySet<string> = new Set()): { filas: FilaCliente[]; sinLeer: string[] } {
  const filas: FilaCliente[] = []
  const sinLeer: string[] = []
  for (const t of TRABAJOS) {
    if (esTipoBandeja(t.clave)) {
      if (l.bandeja.items[t.clave] === null) { sinLeer.push(NOMBRE_TIPO[t.clave].titulo.toLowerCase()); continue }
      const xs = itemsDe([l.bandeja], t.clave, fuera)
      if (xs.length === 0) continue
      const listas = xs.filter((x) => x.deConfianza)
      filas.push({ clave: t.clave, numero: xs.length, titulo: t.titulo(xs.length), quien: quienDe(t.clave, xs.length, listas.length),
        tono: listas.length > 0 ? 'accion' : 'duda', listas, tipo: t.clave })
      continue
    }
    const v = l.pendientes ? t.de(l.pendientes) : null
    if (v === null) { sinLeer.push(t.titulo(2).replace(/^2 /, '')); continue }
    if (v === 0) continue
    // Las compras por decidir son de la cuenta, no de la empresa: se dice (Hoy las cuenta una vez).
    filas.push({ clave: t.clave, numero: v, titulo: t.titulo(v), quien: t.deLaCuenta ? `${t.apoyo} · de toda la cuenta, no solo de este cliente` : t.apoyo,
      tono: t.tono, listas: [], tipo: null })
  }
  return { filas, sinLeer }
}
