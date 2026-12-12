// src/modules/conta/lib/parametrosEmpresa.ts
//
// E5b · «Parámetros de empresa» (Definiciones › Parámetros), calco de ERP10 con las cuatro reglas que aprobó Julio el
// 07/12 (claude/plan_e5_parametros_series_07-12.md). Núcleo puro: lo que se enseña, lo que se cambia, qué se guarda y la
// frase de lo guardado. Sin React ni base: se prueba solo (tests/unit/modules/conta/e5b).
//
//   1. Solo se enseña lo que Sumied hace. Lo que Sumied hace siempre igual va en la franja «Siempre así en Sumied, no se
//      configura». Lo que ERP10 tiene y Sumied aún no, en su sitio y apagado («Aún no está en Sumied»), como la cinta.
//   2. Cada dato en un solo sitio: el criterio de caja, el SII y la prorrata se cambian aquí (company_tax_profile, el mismo
//      dato que leen el 303, el calendario de impuestos y las recibidas); «Tu empresa» los enseña y lleva aquí. Los niveles
//      de la analítica, aquí (conta_eje_analitico); la página «Analítica» los enseña y lleva aquí.
//      E5c (Julio, 08/12): la prorrata es UN dato, como ERP10: la casilla «Aplicar prorrata I.V.A.» (vat_prorata) y, al
//      marcarla, su % (vat_prorata_pct; lo pide Sumied, ERP10 no). Antes había otro % en company.vat_prorrata_pct.
//   3. Valores del despacho que heredan las empresas (E5b2): el criterio de caja, el SII y la prorrata. Cada empresa
//      hereda el del despacho salvo que tenga uno propio (etiqueta gris «despacho» / marca turquesa «esta empresa ↺»;
//      ↺ vuelve al del despacho). Arriba, «Esta empresa | Valores del despacho», «N distintos del despacho» y «ver solo
//      esos». Sin despacho (la cuenta no es asesoría), no sale nada de esto. El valor efectivo y de dónde sale los da la
//      base (conta_parametros_efectivos): aquí solo se enseña y se decide qué se guarda.
//   4. De dónde sale cada valor: cada fila que no se cambia aquí dice de dónde viene.

import type { IdEje } from '@/modules/conta/services/esqueletoService'
import type { OrigenParametro } from '@/modules/conta/services/parametrosEfectivosService'

/** Los parámetros que heredan del despacho (los tres de company_tax_profile). */
export const HEREDABLES = ['criterioCaja', 'sii', 'prorrata'] as const
export type Heredable = (typeof HEREDABLES)[number]

/** Los valores del despacho, tal como se guardan (la prorrata: el %, o null sin prorrata). */
export interface ValoresDespacho { criterioCaja: boolean; sii: boolean; prorrata: number | null }

/** Lo que se lee de la empresa (company_tax_profile y conta_eje_analitico). */
export interface DatosParametros {
  /** false si la empresa aún no tiene fila en company_tax_profile (se crea al guardar, con los valores de siempre). */
  conPerfil: boolean
  criterioCaja: boolean
  sii: boolean
  planPymes: boolean
  digitos: number
  /** La prorrata (company_tax_profile: vat_prorata y su vat_prorata_pct): el %; null sin prorrata. */
  prorrata: number | null
  /** null: la tabla de la analítica aún no está en esta base. */
  niveles: NivelGuardado[] | null
  /** De dónde sale cada heredable ('empresa': propio; 'despacho': heredado; 'serie': sin despacho y sin valor). */
  origen: Record<Heredable, OrigenParametro>
  /** Los valores del despacho; null si la cuenta no es despacho (no sale la capa). */
  despacho: ValoresDespacho | null
}

/** Un nivel de la analítica tal como está guardado (sin fila: `existe` false, apagado). */
export interface NivelGuardado { eje: IdEje; existe: boolean; activo: boolean; nombre: string; plural: string }

export interface NivelBorrador { eje: IdEje; activo: boolean; nombre: string; plural: string }

/** Lo que se está escribiendo en la ventana. */
export interface Borrador {
  criterioCaja: boolean
  sii: boolean
  /** «Aplicar prorrata I.V.A.» (ERP10). */
  prorrata: boolean
  /** Su %, tal como se escribe («80», «33,5»); solo cuenta con la casilla marcada. */
  prorrataPct: string
  /** «Contabilidad analítica» (ERP10): apagada, ningún nivel se pide ni se enseña. */
  analitica: boolean
  niveles: NivelBorrador[]
  /** Si cada heredable tiene valor propio en esta empresa (false: hereda el del despacho). */
  propios: Record<Heredable, boolean>
}

/** Los tres niveles, en su orden (ERP10 tiene dos; el tercero lo añade Sumied). */
export const NIVELES: readonly { eje: IdEje; nivel: number; deSerie: string; plural: string; donde: string; nota: string }[] = [
  { eje: 'local', nivel: 1, deSerie: 'Local', plural: 'Locales', donde: 'el asiento a mano, al subir una factura, en cada banco y tarjeta, y en el Mayor y la cuenta de resultados', nota: 'Se pide en el asiento, al subir una factura y en cada banco y tarjeta.' },
  { eje: 'marca', nivel: 2, deSerie: 'Marca', plural: 'Marcas', donde: 'el asiento a mano, el Mayor y el libro diario', nota: 'Se pide en el asiento a mano; sale en el Mayor y en el diario.' },
  { eje: 'plataforma', nivel: 3, deSerie: 'Plataforma', plural: 'Plataformas', donde: 'el asiento a mano y la contrapartida de la factura recibida', nota: 'Lo añade Sumied (ERP10 tiene dos niveles). Se pide en la contrapartida de la recibida.' },
]

export const AUN_NO = 'Aún no está en Sumied'

/** Las tres pestañas de abajo, en el orden de ERP10. */
export const PESTANAS_PARAMETROS = ['Facturas predefinidas', 'Asignación de cuentas', 'Parametrización'] as const
export type PestanaParametros = (typeof PESTANAS_PARAMETROS)[number]

/**
 * «Opciones de funcionamiento del programa» de ERP10, en su orden (dos columnas). Cada una: si se cambia aquí, si se ve
 * y viene de otro sitio, o si Sumied aún no la tiene. Las que Sumied hace siempre igual no están: van en la franja.
 */
export type Opcion =
  | { id: 'criterioCaja' | 'prorrata'; etiqueta: string; nota: string; como: 'aqui' }
  | { id: string; etiqueta: string; como: 'aunNo' }

export const OPCIONES_FUNCIONAMIENTO: readonly Opcion[] = [
  { id: 'desglosarRetencion', etiqueta: 'Desglosar asiento de retención', como: 'aunNo' },
  { id: 'numeroJustificante', etiqueta: 'Introducción de número de justificante', como: 'aunNo' },
  { id: 'recordarProveedor', etiqueta: 'Recordar último proveedor en introducción', como: 'aunNo' },
  { id: 'recordarCliente', etiqueta: 'Recordar último cliente en introducción', como: 'aunNo' },
  { id: 'prorrata', etiqueta: 'Aplicar prorrata I.V.A.', nota: 'mismo dato que usan las recibidas y el 303', como: 'aqui' },
  { id: 'criterioCaja', etiqueta: 'Empresa acogida al criterio de caja', nota: 'mismo dato que usa el 303', como: 'aqui' },
  { id: 'validarNif', etiqueta: 'Validar NIF censados', como: 'aunNo' },
]

/** «Opciones activas» de ERP10, en su orden (tres columnas). Las de Sumied: SII y analítica. */
export const OPCIONES_ACTIVAS: readonly { id: string; etiqueta: string; aqui: boolean; nota?: string }[] = [
  { id: 'deposito', etiqueta: 'Depósito de cuentas', aqui: false },
  { id: 'sociedades', etiqueta: 'Impuesto de Sociedades', aqui: false },
  { id: 'documental', etiqueta: 'Gestión documental', aqui: false },
  { id: 'presupuestaria', etiqueta: 'Contabilidad presupuestaria', aqui: false },
  { id: 'analitica', etiqueta: 'Contabilidad analítica', aqui: true },
  { id: 'vencimientos', etiqueta: 'Gestión vencimientos', aqui: false },
  { id: 'sii', etiqueta: 'S.I.I. (Suministro Inmediato)', aqui: true, nota: 'el del calendario de impuestos' },
  { id: 'oss', etiqueta: 'Ventas a distancia. OSS', aqui: false },
]

/** Lo que en ERP10 es una opción de cada empresa y en Sumied es siempre así (comprobado en el código el 08/12). */
export function siempreAsi(digitos: number): string[] {
  return [
    'Asientos siempre cuadrados',            // ERP10 «Admitir asientos descuadrados»: la base no guarda uno descuadrado.
    'Numeración por series',                 // ERP10 «Utilización de series de asientos».
    `Subcuentas de ${digitos} dígitos`,      // ERP10 «Número de dígitos auxiliares»: la longitud la pone el plan contable.
    'Saldo de la subcuenta a la fecha del asiento', // ERP10 «Saldo en asientos».
    'Avisa si una recibida está repetida',   // ERP10 «Chequear nº de factura en introducción» (mismo proveedor).
  ]
}

/** El «+» de la contabilidad analítica de ERP10: sus cuatro opciones, tal como las hace hoy Sumied (no se configuran). */
export const ANALITICA_FIJA: readonly { etiqueta: string; si: boolean; como: string }[] = [
  { etiqueta: 'Introducción directa de analítica', si: true, como: 'Sumied pide cada nivel encendido en cada apunte del asiento a mano.' },
  { etiqueta: 'Introducción de analítica en tesorería', si: true, como: 'Sumied pide el local, la marca y la plataforma en cada movimiento del banco.' },
  { etiqueta: 'Trabajar con niveles dependientes', si: false, como: 'En Sumied los niveles no dependen uno de otro.' },
  { etiqueta: 'Analítica en todas las cuentas en introducción general', si: true, como: 'Sumied la pide en todas las cuentas del asiento a mano.' },
]

/** Lo leído, como borrador (sin cambios). */
export function borradorDe(d: DatosParametros): Borrador {
  const niveles = NIVELES.map((n) => {
    const g = d.niveles?.find((x) => x.eje === n.eje)
    return { eje: n.eje, activo: g?.activo ?? false, nombre: g?.nombre ?? n.deSerie, plural: g?.plural ?? n.plural }
  })
  return {
    criterioCaja: d.criterioCaja, sii: d.sii, prorrata: d.prorrata !== null, prorrataPct: d.prorrata === null ? '' : textoPct(d.prorrata),
    analitica: niveles.some((n) => n.activo), niveles, propios: propiosDe(d),
  }
}

/** Qué heredables son propios en lo guardado. Sin despacho, todo lo que se toca es propio (y lo de serie, también). */
export function propiosDe(d: DatosParametros): Record<Heredable, boolean> {
  return { criterioCaja: d.origen.criterioCaja !== 'despacho', sii: d.origen.sii !== 'despacho', prorrata: d.origen.prorrata !== 'despacho' }
}

/** Cambia un heredable en el borrador: pasa a ser propio de la empresa. */
export function ponerPropio(b: Borrador, que: Heredable, cambio: Partial<Pick<Borrador, 'criterioCaja' | 'sii' | 'prorrata' | 'prorrataPct'>>): Borrador {
  return { ...b, ...cambio, propios: { ...b.propios, [que]: true } }
}

/** «↺»: vuelve al valor del despacho (deja de ser propio). Sin despacho, no hace nada. */
export function volverAlDespacho(b: Borrador, que: Heredable, despacho: ValoresDespacho | null): Borrador {
  if (!despacho) return b
  const valor = que === 'prorrata'
    ? { prorrata: despacho.prorrata !== null, prorrataPct: despacho.prorrata === null ? '' : textoPct(despacho.prorrata) }
    : { [que]: despacho[que] }
  return { ...b, ...valor, propios: { ...b.propios, [que]: false } }
}

/** El valor de un heredable en el borrador, comparable con el del despacho (la prorrata: el %, null sin; undefined a medias). */
function valorDe(b: Borrador, que: Heredable): boolean | number | null | undefined {
  return que === 'prorrata' ? prorrataDe(b) : b[que]
}

/** Los heredables propios cuyo valor es distinto del del despacho (para «N distintos del despacho» y «ver solo esos»). */
export function distintosDelDespacho(b: Borrador, despacho: ValoresDespacho | null): Heredable[] {
  if (!despacho) return []
  return HEREDABLES.filter((q) => b.propios[q] && valorDe(b, q) !== despacho[q])
}

/**
 * El % de prorrata escrito («80», «33,5», «80 %»): el número, o por qué no vale. De 0 a 100 sin llegar a 100 (el 100 % es
 * no tener prorrata), con dos decimales como mucho, como guarda la base (numeric(5,2)).
 */
export function leerPctProrrata(texto: string): { pct: number } | { fallo: string } {
  const t = texto.trim().replace(/\s*%$/, '').replace(',', '.')
  if (!t) return { fallo: 'Escribe el % de prorrata (el que deduces este año), o desmarca «Aplicar prorrata I.V.A.».' }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { fallo: `El % de prorrata es un número de 0 a 99,99 (has escrito «${texto.trim()}»).` }
  const n = Number(t)
  if (n >= 100) return { fallo: 'Con el 100 % no hay prorrata: desmarca «Aplicar prorrata I.V.A.».' }
  return { pct: n }
}

/** La prorrata del borrador: null sin marcar; el % si se puede leer; undefined si lo escrito no vale. */
function prorrataDe(b: Borrador): number | null | undefined {
  if (!b.prorrata) return null
  const r = leerPctProrrata(b.prorrataPct)
  return 'pct' in r ? r.pct : undefined
}

/** Activo de verdad: con la analítica apagada, ninguno. */
const activoDe = (b: Borrador, n: NivelBorrador) => b.analitica && n.activo

/** Por qué no se puede guardar lo escrito; null si se puede. */
export function porQueNoSeGuarda(b: Borrador): string | null {
  for (const n of b.niveles) {
    const def = NIVELES.find((x) => x.eje === n.eje)!
    if (!activoDe(b, n)) continue
    if (!n.nombre.trim()) return `El nivel ${def.nivel} necesita un nombre.`
    if (n.nombre.trim().length > 40) return `El nombre del nivel ${def.nivel} cabe en 40 letras.`
    if (n.plural.trim().length > 40) return `El nombre en el menú del nivel ${def.nivel} cabe en 40 letras.`
  }
  if (b.analitica && !b.niveles.some((n) => n.activo)) return 'Con la contabilidad analítica encendida, enciende al menos un nivel (o apágala).'
  if (b.prorrata) { const r = leerPctProrrata(b.prorrataPct); if ('fallo' in r) return r.fallo }
  return null
}

/** null en una columna: vuelve a heredar el del despacho (E5b2). */
export interface PerfilAGuardar { vat_cash_basis?: boolean | null; sii?: boolean | null; vat_prorata?: boolean | null; vat_prorata_pct?: number | null }

/**
 * Lo que se guarda en company_tax_profile: solo lo que ha cambiado (null: nada). La prorrata va siempre con sus dos
 * columnas juntas (la base exige que la casilla y el % vayan a la par). Con un % que no vale, no se guarda (lo dice
 * porQueNoSeGuarda).
 */
export function perfilAGuardar(d: DatosParametros, b: Borrador): PerfilAGuardar | null {
  const out: PerfilAGuardar = {}
  const antes = propiosDe(d)
  // Un heredable que vuelve al del despacho se guarda vacío; uno propio, con su valor si cambia o si antes heredaba.
  if (!b.propios.criterioCaja) { if (antes.criterioCaja) out.vat_cash_basis = null }
  else if (!antes.criterioCaja || b.criterioCaja !== d.criterioCaja) out.vat_cash_basis = b.criterioCaja
  if (!b.propios.sii) { if (antes.sii) out.sii = null }
  else if (!antes.sii || b.sii !== d.sii) out.sii = b.sii
  if (!b.propios.prorrata) { if (antes.prorrata) { out.vat_prorata = null; out.vat_prorata_pct = null } }
  else {
    const pr = prorrataDe(b)
    if (pr !== undefined && (!antes.prorrata || pr !== d.prorrata)) { out.vat_prorata = pr !== null; out.vat_prorata_pct = pr }
  }
  return Object.keys(out).length ? out : null
}

/** ¿Ha cambiado la prorrata? (También con un % a medio escribir: hay algo sin guardar.) */
const prorrataCambiada = (d: DatosParametros, b: Borrador) => {
  if (b.propios.prorrata !== propiosDe(d).prorrata) return true
  if (!b.propios.prorrata) return false
  const pr = prorrataDe(b)
  return pr === undefined ? true : pr !== d.prorrata
}

/**
 * Los niveles que se guardan (conta_eje_analitico), con lo que quedan. Sin fila = apagado (S01): un nivel apagado que
 * nunca se ha encendido no crea fila. El nombre se guarda tal cual; el del menú vacío, null.
 */
export function nivelesAGuardar(d: DatosParametros, b: Borrador): { eje: IdEje; activo: boolean; nombre: string; nombrePlural: string | null }[] {
  if (!d.niveles) return []
  const out: { eje: IdEje; activo: boolean; nombre: string; nombrePlural: string | null }[] = []
  for (const n of b.niveles) {
    const g = d.niveles.find((x) => x.eje === n.eje)
    const def = NIVELES.find((x) => x.eje === n.eje)!
    const activo = activoDe(b, n)
    const nombre = n.nombre.trim() || (g?.nombre ?? def.deSerie)
    const plural = n.plural.trim()
    if (!g?.existe) {
      if (activo) out.push({ eje: n.eje, activo, nombre, nombrePlural: plural || null })
      continue
    }
    if (activo !== g.activo || nombre !== g.nombre || plural !== g.plural) out.push({ eje: n.eje, activo, nombre, nombrePlural: plural || null })
  }
  return out
}

/** ¿Hay algo que guardar? */
export const hayCambios = (d: DatosParametros, b: Borrador) => perfilAGuardar(d, b) !== null || prorrataCambiada(d, b) || nivelesAGuardar(d, b).length > 0

/** Cuántos campos se han tocado (para la barra: «2 cambios sin guardar»). */
export function cuantosCambios(d: DatosParametros, b: Borrador): number {
  const p = perfilAGuardar(d, b) ?? {}
  return (p.vat_cash_basis !== undefined ? 1 : 0) + (p.sii !== undefined ? 1 : 0) + (prorrataCambiada(d, b) ? 1 : 0) + nivelesAGuardar(d, b).length
}

/** La frase de lo guardado (regla 8): qué ha cambiado y qué cambia en las pantallas. */
export function textoGuardado(d: DatosParametros, b: Borrador): string {
  const partes: string[] = []
  const p = perfilAGuardar(d, b)
  const desp = d.despacho
  const delDespacho = (v: string) => `vuelve al del despacho (${v})`
  if (p?.vat_cash_basis === null) partes.push(`el criterio de caja ${delDespacho(desp?.criterioCaja ? 'sí' : 'no')}`)
  else if (p?.vat_cash_basis !== undefined) partes.push(p.vat_cash_basis ? 'la empresa está en el criterio de caja' : 'la empresa no está en el criterio de caja')
  if (p?.sii === null) partes.push(`el SII ${delDespacho(desp?.sii ? 'sí' : 'no')}`)
  else if (p?.sii !== undefined) partes.push(p.sii ? 'lleva el SII' : 'no lleva el SII')
  if (p?.vat_prorata === null) partes.push(`la prorrata ${delDespacho(desp?.prorrata == null ? 'sin prorrata' : `${textoPct(desp.prorrata)} %`)}`)
  else if (p?.vat_prorata !== undefined) {
    partes.push(p.vat_prorata_pct === null || p.vat_prorata_pct === undefined
      ? 'ya no aplica prorrata: sus recibidas deducen todo su IVA'
      : d.prorrata === null || !propiosDe(d).prorrata
        ? `aplica prorrata del ${textoPct(p.vat_prorata_pct)} %: las recibidas con «Prorrata I.V.A.» marcada deducen ese % de su IVA y lo demás va a su cuenta de gasto`
        : `la prorrata es del ${textoPct(p.vat_prorata_pct)} % (antes ${textoPct(d.prorrata)} %)`)
  }
  for (const n of nivelesAGuardar(d, b)) {
    const def = NIVELES.find((x) => x.eje === n.eje)!
    const g = d.niveles?.find((x) => x.eje === n.eje)
    if (g?.existe && g.activo && n.activo && g.nombre !== n.nombre) partes.push(`el nivel ${def.nivel} se llama «${n.nombre}» (antes «${g.nombre}»)`)
    else if (n.activo && !(g?.existe && g.activo)) partes.push(`«${n.nombre}» encendido: se pide y se enseña en ${def.donde}`)
    else if (!n.activo) partes.push(`«${n.nombre}» apagado: ya no se pide ni se enseña (lo guardado se queda)`)
    else partes.push(`el nivel ${def.nivel} sale en el menú como «${n.nombrePlural ?? n.nombre}»`)
  }
  if (!partes.length) return 'No había nada que guardar.'
  const yaContabilizadas = p?.vat_prorata !== undefined ? ' Las recibidas ya contabilizadas no cambian.' : ''
  return `Guardado: ${partes.join('; ')}.${yaContabilizadas}`
}

/** El % de prorrata, como en España («80», «33,5»). */
export const textoPct = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })

// ── E5b2 · «Valores del despacho»: la misma ventana con los valores comunes, sin marcas ──────────────────────────────

/** Lo que se escribe en «Valores del despacho». */
export interface BorradorDespacho { criterioCaja: boolean; sii: boolean; prorrata: boolean; prorrataPct: string }

export const borradorDespachoDe = (v: ValoresDespacho): BorradorDespacho =>
  ({ criterioCaja: v.criterioCaja, sii: v.sii, prorrata: v.prorrata !== null, prorrataPct: v.prorrata === null ? '' : textoPct(v.prorrata) })

/** Por qué no se guardan los valores del despacho; null si se puede. */
export function porQueNoSeGuardaDespacho(b: BorradorDespacho): string | null {
  if (b.prorrata) { const r = leerPctProrrata(b.prorrataPct); if ('fallo' in r) return r.fallo }
  return null
}

/** Lo que se manda a conta_parametros_despacho_poner: solo lo cambiado (null: nada; la prorrata, con su %). */
export function despachoAGuardar(v: ValoresDespacho, b: BorradorDespacho): PerfilAGuardar | null {
  const out: PerfilAGuardar = {}
  if (b.criterioCaja !== v.criterioCaja) out.vat_cash_basis = b.criterioCaja
  if (b.sii !== v.sii) out.sii = b.sii
  const pr = b.prorrata ? (() => { const r = leerPctProrrata(b.prorrataPct); return 'pct' in r ? r.pct : undefined })() : null
  if (pr !== undefined && pr !== v.prorrata) { out.vat_prorata = pr !== null; out.vat_prorata_pct = pr }
  return Object.keys(out).length ? out : null
}

export const hayCambiosDespacho = (v: ValoresDespacho, b: BorradorDespacho) =>
  despachoAGuardar(v, b) !== null || (b.prorrata && porQueNoSeGuardaDespacho(b) !== null)
