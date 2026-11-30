// src/modules/conta/gestoria/r23h/juntar.ts
//
// R23m · «Juntar con…»: dos fichas del mismo cliente, en una. Los tipos de lo que contestan las funciones de la 2200
// (conta_cliente_juntar_buscar, _ver, conta_cliente_juntar y _deshacer) y las frases de la pantalla. Solo modelo: la
// pantalla es JuntarCon.tsx.

export interface Candidata {
  id: string
  nombre: string
  nif: string | null
  /** Su código de cliente de Cegid en esta empresa. */
  codigo: number | null
  /** Tiene facturas, apuntes o su cuenta de cliente. */
  contabilidad: boolean
  facturas: number
  porque: string
}
export interface FichaJunta { id: string; nombre: string; nif: string | null }
export interface Movido { que: string; tabla: string; n: number }
export interface Aviso { que: string; texto: string }
/** Lo que pasaría (ver) o lo que ha pasado (juntar). */
export interface Junta {
  puede?: boolean
  porque?: string
  union?: string
  queda?: FichaJunta
  seVa?: FichaJunta
  porqueQueda?: string
  movidos?: Movido[]
  avisos?: Aviso[]
  frase?: string
}

export interface AccionesJuntar {
  buscar: (cliente: string, texto: string | null) => Promise<Candidata[]>
  ver: (cliente: string, otra: string) => Promise<Junta>
  juntar: (cliente: string, otra: string) => Promise<Junta>
  deshacer: (union: string) => Promise<string>
}

// Lo que se cuenta de una vez (sin número): es una cosa sola.
const UNA = new Set(['conta_cobro_cliente', 'customer_fiscal', 'conta_gestoria_cliente', 'conta_cliente_cp_buscado'])

/** «líneas de cuota (3)» o «los datos fiscales». */
export function lineaMovido(m: Movido): string {
  return UNA.has(m.tabla) ? m.que : `${m.que} (${m.n.toLocaleString('es-ES')})`
}

/** Cómo se presenta una candidata, debajo de su nombre. */
export function detalleCandidata(c: Candidata): string {
  return [
    c.nif ? `NIF ${c.nif}` : 'Sin NIF',
    c.codigo != null ? `código ${c.codigo} en Cegid` : null,
    c.contabilidad ? (c.facturas > 0 ? `con contabilidad (${c.facturas.toLocaleString('es-ES')} ${c.facturas === 1 ? 'factura' : 'facturas'})` : 'con contabilidad') : null,
  ].filter(Boolean).join(' · ')
}

/** Si un fallo de «Aplicar» es de los que se arreglan juntando dos fichas. */
export const fallaPorFichaRepetida = (porque: string): boolean => /hay que juntarlas/i.test(porque)
