// src/modules/conta/lib/esperaFactura.ts
//
// IVA1 · Por qué espera una factura recibida, y cómo se arregla (Julio, 26/12: «prácticos, rápidos, pero sin errores»).
// Sin React ni red:
//   · lo que dice la base (conta_factura_espera), en filas con su botón: cada pantalla las pinta con su forma;
//   · los motivos de «Por revisar», en grupos, para resolver de una vez las que esperan por lo mismo.
// Las frases son las de la base: aquí no se inventa ninguna.

export interface IvaDudoso { clase: string; texto: string }

export interface EsperaFactura {
  /** false: ya está contabilizada, en los libros o apartada. No hay nada que decir. */
  espera: boolean
  /** «Apuntar solo lo seguro», encendido en la empresa. */
  solas: boolean
  segura: boolean
  motivo: string | null
  /** La pregunta del IVA, sin contestar; null si no la hay. */
  iva: IvaDudoso | null
  noDeducible: boolean
  /** MON1 · Está en otra moneda y nadie ha dicho lo que se cargó en euros: su código y lo que pone el papel. */
  moneda?: { codigo: string; total: number | null } | null
}

export const NO_ESPERA: EsperaFactura = { espera: false, solas: false, segura: false, motivo: null, iva: null, noDeducible: false, moneda: null }

export function esperaDeLaBase(x: unknown): EsperaFactura {
  const o = (x ?? {}) as Record<string, unknown>
  if (o.espera !== true) return NO_ESPERA
  const iva = (o.iva ?? null) as Record<string, unknown> | null
  const moneda = (o.moneda ?? null) as Record<string, unknown> | null
  const motivo = typeof o.motivo === 'string' && o.motivo.trim() ? o.motivo.trim() : null
  return {
    espera: true, solas: o.solas === true, segura: o.segura === true, motivo, noDeducible: o.no_deducible === true,
    iva: iva && typeof iva.texto === 'string' ? { clase: String(iva.clase ?? ''), texto: iva.texto } : null,
    moneda: moneda && typeof moneda.codigo === 'string' ? { codigo: moneda.codigo, total: moneda.total == null ? null : Number(moneda.total) } : null,
  }
}

// ── Los motivos, en grupos ─────────────────────────────────────────────────────

export type GrupoMotivo = 'moneda' | 'cuenta' | 'iva' | 'ficha' | 'nuevo' | 'falta' | 'repetida' | 'nombre' | 'lectura' | 'cegid' | 'otros' | 'lista' | 'sin-mirar'

/** En el orden en que se enseñan: primero lo que se arregla con un botón. */
export const GRUPOS_MOTIVO: readonly { id: GrupoMotivo; texto: string }[] = [
  { id: 'moneda', texto: 'En otra moneda' },
  { id: 'cuenta', texto: 'Falta la cuenta de gasto' },
  { id: 'iva', texto: '¿Se deduce su IVA?' },
  { id: 'ficha', texto: 'Falta un dato del proveedor' },
  { id: 'nuevo', texto: 'Proveedor nuevo' },
  { id: 'falta', texto: 'Falta la factura o el albarán' },
  { id: 'repetida', texto: 'Puede estar repetida' },
  { id: 'nombre', texto: 'A nombre de otro' },
  { id: 'lectura', texto: 'La lectura dudó' },
  { id: 'cegid', texto: 'Cegid no la admite sola' },
  { id: 'otros', texto: 'Otros motivos' },
  { id: 'lista', texto: 'Listas: salen solas' },
  { id: 'sin-mirar', texto: 'Sin motivo todavía' },
]

// El orden importa: gana la primera que casa. Una frase nueva de la base cae en «Otros motivos», nunca se pierde (regla 7).
const REGLAS: readonly [GrupoMotivo, RegExp][] = [
  ['lista', /^Está todo: /],
  ['moneda', /^Está en .+, no en euros/],
  ['cuenta', /^Falta la cuenta de gasto en la ficha de /],
  ['iva', /^Falta decir si su IVA se deduce/],
  ['ficha', /^Falta (la subcuenta|su local) en la ficha de |falta su proveedor|falta saber si estás en el ROI|No sé de qué actividad/],
  ['falta', /^Falta la factura|justificante|albarán/],
  ['repetida', /mismo número|mismo total|mismo importe|ya está en Cegid|estar ya en Cegid/i],
  ['nuevo', /primera vez que llega|No hay nada contabilizado de este proveedor/],
  ['nombre', /a nombre de|la emite la propia empresa/i],
  ['lectura', /lectura dudó|N\.?I\.?F\.? |^Le falta |no suman|no cuadran|No tiene un número de factura/],
  ['cegid', /Cegid/],
]

export function grupoDelMotivo(motivo: string | null | undefined): GrupoMotivo {
  const m = (motivo ?? '').trim()
  if (!m) return 'sin-mirar'
  return REGLAS.find(([, r]) => r.test(m))?.[0] ?? 'otros'
}

/** Los grupos que hay en la lista, con cuántas facturas; ninguno vacío. */
export function gruposConNumero(motivos: readonly (string | null | undefined)[]): { id: GrupoMotivo; texto: string; n: number }[] {
  const n = new Map<GrupoMotivo, number>()
  for (const m of motivos) { const g = grupoDelMotivo(m); n.set(g, (n.get(g) ?? 0) + 1) }
  return GRUPOS_MOTIVO.filter((g) => n.has(g.id)).map((g) => ({ ...g, n: n.get(g.id)! }))
}

// ── En la factura: qué se dice y con qué se arregla ──────────────────────────────

export type ArregloEspera =
  | { que: 'cuenta'; codigo: string }
  | { que: 'iva'; deduce: boolean }
  | { que: 'ficha' }
  | { que: 'ajuste' }
  | { que: 'roi' }
  | { que: 'euros'; total: number }

/** `pideEuros`: la fila lleva una casilla para escribir lo que se cargó. */
export interface FilaEspera { id: 'moneda' | 'iva' | 'motivo'; tono: 'mira' | 'bien'; fuerte: string; texto: string; pideEuros?: true; botones: { texto: string; arreglo: ArregloEspera }[] }

/** MON1 · «20,00 USD», como lo pone el papel. */
export const enSuMoneda = (total: number, codigo: string): string => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(total)} ${codigo}`
const NOMBRE_MONEDA: Record<string, string> = { USD: 'dólares', GBP: 'libras', CHF: 'francos suizos' }

/**
 * Las filas de la factura. `cuenta`: la del gasto que hay puesta (una sola línea); con ella, el botón la guarda en la
 * ficha del proveedor y las siguientes ya la llevan. `yaDicho`: los grupos que la pantalla ya explica con lo suyo.
 */
export function filasDeEspera(e: EsperaFactura, o: { cuenta: string | null; hayProveedor: boolean; yaDicho?: readonly GrupoMotivo[] }): FilaEspera[] {
  if (!e.espera) return []
  const filas: FilaEspera[] = []
  if (e.moneda) {
    const { codigo, total } = e.moneda
    filas.push({ id: 'moneda', tono: 'mira', fuerte: `Está en ${NOMBRE_MONEDA[codigo] ?? codigo}.`, pideEuros: true, botones: [],
      texto: `${total === null ? '' : `La factura pone ${enSuMoneda(total, codigo)}. `}¿Cuánto se cargó en el banco o en la tarjeta?` })
  }
  if (e.iva) {
    filas.push({ id: 'iva', tono: 'mira', fuerte: '¿Se deduce su IVA?', texto: e.iva.texto,
      botones: [{ texto: 'No se deduce', arreglo: { que: 'iva', deduce: false } }, { texto: 'Sí se deduce', arreglo: { que: 'iva', deduce: true } }] })
  }
  if (!e.solas) {
    filas.push({ id: 'motivo', tono: 'bien', fuerte: 'La contabilizas tú.', texto: 'En esta empresa está apagado «Apuntar solo lo seguro».',
      botones: [{ texto: 'Ver el ajuste', arreglo: { que: 'ajuste' } }] })
    return filas
  }
  if (e.segura) {
    filas.push({ id: 'motivo', tono: 'bien', fuerte: 'Está todo.', texto: 'Sumied la contabiliza sola en la próxima media hora, o hazlo tú ahora.', botones: [] })
    return filas
  }
  const g = grupoDelMotivo(e.motivo)
  if (!e.motivo || (g === 'moneda' && e.moneda) || (g === 'iva' && e.iva) || o.yaDicho?.includes(g)) return filas
  const botones: FilaEspera['botones'] = []
  if (g === 'cuenta' && o.cuenta) botones.push({ texto: `Guardar la ${o.cuenta} en su ficha`, arreglo: { que: 'cuenta', codigo: o.cuenta } })
  if (/falta saber si estás en el ROI/.test(e.motivo)) botones.push({ texto: 'Contestarlo', arreglo: { que: 'roi' } })
  else if ((g === 'cuenta' || /en la ficha de /.test(e.motivo)) && o.hayProveedor) botones.push({ texto: 'Abrir su ficha', arreglo: { que: 'ficha' } })
  filas.push({ id: 'motivo', tono: 'mira', fuerte: 'Por qué espera.', texto: e.motivo, botones })
  return filas
}

/** MON1 · Antes de contabilizarla a mano: si está en otra moneda y sin sus euros, qué se dice. null: adelante. */
export const faltanEuros = (e: EsperaFactura | null): string | null =>
  e?.moneda ? `Está en ${NOMBRE_MONEDA[e.moneda.codigo] ?? e.moneda.codigo}: pon antes lo que se cargó en euros, en la franja ámbar.` : null

/** Antes de contabilizarla a mano: si la pregunta del IVA está sin contestar, qué se dice. null: adelante. */
export const faltaContestarIva = (e: EsperaFactura | null): string | null =>
  e?.iva ? 'Di antes si su IVA se deduce: lo pregunto en la franja ámbar.' : null

// ── «Falta la cuenta de gasto», de una vez ──────────────────────────────────────

export interface CuentaPorProveedor { proveedorId: string; nombre: string; facturas: number; cuenta: { codigo: string; nombre: string } | null }

/** Un proveedor por fila, con la cuenta que Sumied propone en TODAS sus facturas; si propone varias, ninguna: la elige una persona en su ficha. */
export function cuentasPorProveedor(xs: readonly { proveedorId: string | null; nombre: string; cuenta: { codigo: string; nombre: string } | null }[]): CuentaPorProveedor[] {
  const m = new Map<string, CuentaPorProveedor & { codigos: Set<string> }>()
  for (const x of xs) {
    if (!x.proveedorId) continue
    const p = m.get(x.proveedorId) ?? { proveedorId: x.proveedorId, nombre: x.nombre, facturas: 0, cuenta: x.cuenta, codigos: new Set<string>() }
    p.facturas += 1
    p.codigos.add(x.cuenta?.codigo ?? '')
    m.set(x.proveedorId, p)
  }
  return [...m.values()].map(({ codigos, ...p }) => ({ ...p, cuenta: codigos.size === 1 ? p.cuenta : null }))
    .sort((a, b) => b.facturas - a.facturas || a.nombre.localeCompare(b.nombre, 'es'))
}
