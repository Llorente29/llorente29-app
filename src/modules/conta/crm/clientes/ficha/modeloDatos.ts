// src/modules/conta/crm/clientes/ficha/modeloDatos.ts
//
// CRM28 · Ficha de gestoría F2. Lo PURO de la sección «Datos»: qué filas salen en cada sección (Empresa, Fiscal, Contacto,
// Cobro y banco, Socios y administradores, Laboral, Alta y origen y, al final, Otros datos), de dónde viene cada dato y cuál
// se puede cambiar en el sitio. Sin React ni base. Los campos del sector (conta_crm_atributo) caen en la sección que dice su
// «seccion»; los fiscales, en Empresa y Contacto. Plan: «Ficha de cliente de gestoría», F2.
import { SECCIONES_DATOS, SECCION_OTROS, esSeccionDatos, verValor, type Campo } from '@/modules/conta/crm/clientes/campos/modelo'
import type { FiscalCliente } from '@/modules/conta/crm/clientes/ficha/api'

export type OrigenDato = 'sumied' | 'bitrix' | 'cegid' | 'gocardless'
export const ORIGENES: { id: OrigenDato; nombre: string }[] = [
  { id: 'sumied', nombre: 'Sumied' }, { id: 'bitrix', nombre: 'Bitrix24' }, { id: 'cegid', nombre: 'Cegid' }, { id: 'gocardless', nombre: 'GoCardless' },
]

export type CampoFiscalFila = 'nombre' | 'nif' | 'telefono' | 'correo'
/** Cómo se cambia una fila en el sitio. null = solo lectura (se cambia donde nace). */
export type EdicionDato = { tipo: 'fiscal'; campo: CampoFiscalFila } | { tipo: 'direccion' } | { tipo: 'campo'; campo: Campo }

export interface FilaDato {
  id: string
  nombre: string
  valor: string | null
  origen: OrigenDato
  edicion: EdicionDato | null
  /** Cómo se enlaza el valor (llamar o escribir). */
  enlace?: 'tel' | 'mail'
  /** Dato delicado con valor guardado: no viene en la lista; se enseña con «ver» (y queda apuntado). */
  delicado?: { clave: string; campo: Campo }
}
export interface SeccionDatos { id: string; titulo: string; filas: FilaDato[]; vacios: number }

export interface EntradaDatos {
  nombre: string
  nif: string | null
  fiscal: FiscalCliente | null
  telefonosBitrix: readonly string[]
  correosBitrix: readonly string[]
  campos: readonly Campo[]
  valores: Readonly<Record<string, unknown>>
  tapados: readonly string[]
}

const vacio = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null)

export function direccionFiscal(f: FiscalCliente | null): string | null {
  if (!f) return null
  return vacio([f.fiscal_street, [f.fiscal_postal_code, f.fiscal_city].filter(Boolean).join(' '), f.fiscal_province].filter(Boolean).join(', '))
}

/** Las secciones con sus filas. Una sección sin ninguna fila no sale. «vacios» cuenta las filas sin valor. */
export function seccionesDatos(e: EntradaDatos): SeccionDatos[] {
  const por = new Map<string, FilaDato[]>()
  const poner = (seccion: string, f: FilaDato) => { const l = por.get(seccion) ?? []; l.push(f); por.set(seccion, l) }
  const f = e.fiscal

  poner('empresa', { id: 'fiscal:nombre', nombre: 'Razón social', valor: vacio(f?.legal_name) ?? vacio(e.nombre), origen: 'sumied', edicion: { tipo: 'fiscal', campo: 'nombre' } })
  poner('empresa', { id: 'fiscal:comercial', nombre: 'Nombre comercial', valor: vacio(f?.trade_name), origen: 'sumied', edicion: null })
  poner('empresa', { id: 'fiscal:nif', nombre: 'NIF', valor: vacio(e.nif), origen: 'sumied', edicion: { tipo: 'fiscal', campo: 'nif' } })
  poner('empresa', { id: 'fiscal:web', nombre: 'Web', valor: vacio(f?.website), origen: 'sumied', edicion: null })

  const tel = vacio(f?.phone)
  const cor = vacio(f?.email)
  poner('contacto', { id: 'fiscal:telefono', nombre: 'Teléfono', valor: tel, origen: 'sumied', enlace: 'tel', edicion: { tipo: 'fiscal', campo: 'telefono' } })
  e.telefonosBitrix.filter((t) => t !== tel).forEach((t) => poner('contacto', { id: `bitrix:tel:${t}`, nombre: 'Teléfono', valor: t, origen: 'bitrix', enlace: 'tel', edicion: null }))
  poner('contacto', { id: 'fiscal:correo', nombre: 'Correo', valor: cor, origen: 'sumied', enlace: 'mail', edicion: { tipo: 'fiscal', campo: 'correo' } })
  e.correosBitrix.filter((c) => c !== cor).forEach((c) => poner('contacto', { id: `bitrix:cor:${c}`, nombre: 'Correo', valor: c, origen: 'bitrix', enlace: 'mail', edicion: null }))
  poner('contacto', { id: 'fiscal:direccion', nombre: 'Dirección fiscal', valor: direccionFiscal(f), origen: 'sumied', edicion: { tipo: 'direccion' } })

  const tapados = new Set(e.tapados)
  for (const c of e.campos) {
    if (c.oculto) continue
    const seccion = esSeccionDatos(c.seccion) ? c.seccion : SECCION_OTROS.id
    const delicado = c.sensible && tapados.has(c.clave)
    poner(seccion, {
      id: `campo:${c.clave}`, nombre: c.nombre, valor: delicado ? null : verValor(c, e.valores[c.clave]), origen: 'sumied',
      edicion: { tipo: 'campo', campo: c }, ...(delicado ? { delicado: { clave: c.clave, campo: c } } : {}),
    })
  }

  return [...SECCIONES_DATOS, SECCION_OTROS]
    .map((s) => {
      const filas = por.get(s.id) ?? []
      return { id: s.id, titulo: s.titulo, filas, vacios: filas.filter((x) => x.valor === null && !x.delicado).length }
    })
    // Regla 7: una sección no se esconde por estar sin filas. Las siete salen siempre (Otros datos solo si tiene algo).
    .filter((s) => s.id !== SECCION_OTROS.id || s.filas.length > 0)
}

/** Las filas que se ven: con vacíos o sin ellos. */
export const filasVisibles = (s: SeccionDatos, conVacios: boolean): FilaDato[] => (conVacios ? s.filas : s.filas.filter((x) => x.valor !== null || x.delicado))
