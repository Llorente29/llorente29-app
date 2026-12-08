// src/modules/conta/lib/parametrosEmpresa.ts
//
// E5b · «Parámetros de empresa» (Definiciones › Parámetros), calco de ERP10 con las cuatro reglas que aprobó Julio el
// 07/12 (claude/plan_e5_parametros_series_07-12.md). Núcleo puro: lo que se enseña, lo que se cambia, qué se guarda y la
// frase de lo guardado. Sin React ni base: se prueba solo (tests/unit/modules/conta/e5b).
//
//   1. Solo se enseña lo que Sumied hace. Lo que Sumied hace siempre igual va en la franja «Siempre así en Sumied, no se
//      configura». Lo que ERP10 tiene y Sumied aún no, en su sitio y apagado («Aún no está en Sumied»), como la cinta.
//   2. Cada dato en un solo sitio: el criterio de caja y el SII se cambian aquí (company_tax_profile, el mismo dato que
//      leen el 303 y el calendario de impuestos); «Tu empresa» los enseña y lleva aquí. Los niveles de la analítica, aquí
//      (conta_eje_analitico); la página «Analítica» los enseña y lleva aquí. La prorrata sigue donde está hasta ordenarla.
//   3. Los valores del despacho (que heredan las empresas) aún no están: el botón sale apagado.
//   4. De dónde sale cada valor: cada fila que no se cambia aquí dice de dónde viene.

import type { IdEje } from '@/modules/conta/services/esqueletoService'

/** Lo que se lee de la empresa (company_tax_profile, company.vat_prorrata_pct y conta_eje_analitico). */
export interface DatosParametros {
  /** false si la empresa aún no tiene fila en company_tax_profile (se crea al guardar, con los valores de siempre). */
  conPerfil: boolean
  criterioCaja: boolean
  sii: boolean
  planPymes: boolean
  digitos: number
  /** El % de prorrata que aplican las recibidas (company.vat_prorrata_pct); null sin prorrata; undefined sin leer. */
  prorrata: number | null | undefined
  /** null: la tabla de la analítica aún no está en esta base. */
  niveles: NivelGuardado[] | null
}

/** Un nivel de la analítica tal como está guardado (sin fila: `existe` false, apagado). */
export interface NivelGuardado { eje: IdEje; existe: boolean; activo: boolean; nombre: string; plural: string }

export interface NivelBorrador { eje: IdEje; activo: boolean; nombre: string; plural: string }

/** Lo que se está escribiendo en la ventana. */
export interface Borrador {
  criterioCaja: boolean
  sii: boolean
  /** «Contabilidad analítica» (ERP10): apagada, ningún nivel se pide ni se enseña. */
  analitica: boolean
  niveles: NivelBorrador[]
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
  | { id: 'criterioCaja'; etiqueta: string; nota: string; como: 'aqui' }
  | { id: 'prorrata'; etiqueta: string; como: 'deOtroSitio' }
  | { id: string; etiqueta: string; como: 'aunNo' }

export const OPCIONES_FUNCIONAMIENTO: readonly Opcion[] = [
  { id: 'desglosarRetencion', etiqueta: 'Desglosar asiento de retención', como: 'aunNo' },
  { id: 'numeroJustificante', etiqueta: 'Introducción de número de justificante', como: 'aunNo' },
  { id: 'recordarProveedor', etiqueta: 'Recordar último proveedor en introducción', como: 'aunNo' },
  { id: 'recordarCliente', etiqueta: 'Recordar último cliente en introducción', como: 'aunNo' },
  { id: 'prorrata', etiqueta: 'Aplicar prorrata I.V.A.', como: 'deOtroSitio' },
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
  return { criterioCaja: d.criterioCaja, sii: d.sii, analitica: niveles.some((n) => n.activo), niveles }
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
  return null
}

/** Lo que se guarda en company_tax_profile: solo lo que ha cambiado (null: nada). */
export function perfilAGuardar(d: DatosParametros, b: Borrador): { vat_cash_basis?: boolean; sii?: boolean } | null {
  const out: { vat_cash_basis?: boolean; sii?: boolean } = {}
  if (b.criterioCaja !== d.criterioCaja) out.vat_cash_basis = b.criterioCaja
  if (b.sii !== d.sii) out.sii = b.sii
  return Object.keys(out).length ? out : null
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
export const hayCambios = (d: DatosParametros, b: Borrador) => perfilAGuardar(d, b) !== null || nivelesAGuardar(d, b).length > 0

/** Cuántos campos se han tocado (para la barra: «2 cambios sin guardar»). */
export function cuantosCambios(d: DatosParametros, b: Borrador): number {
  return Object.keys(perfilAGuardar(d, b) ?? {}).length + nivelesAGuardar(d, b).length
}

/** La frase de lo guardado (regla 8): qué ha cambiado y qué cambia en las pantallas. */
export function textoGuardado(d: DatosParametros, b: Borrador): string {
  const partes: string[] = []
  const p = perfilAGuardar(d, b)
  if (p?.vat_cash_basis !== undefined) partes.push(p.vat_cash_basis ? 'la empresa está en el criterio de caja' : 'la empresa ya no está en el criterio de caja')
  if (p?.sii !== undefined) partes.push(p.sii ? 'lleva el SII' : 'ya no lleva el SII')
  for (const n of nivelesAGuardar(d, b)) {
    const def = NIVELES.find((x) => x.eje === n.eje)!
    const g = d.niveles?.find((x) => x.eje === n.eje)
    if (g?.existe && g.activo && n.activo && g.nombre !== n.nombre) partes.push(`el nivel ${def.nivel} se llama «${n.nombre}» (antes «${g.nombre}»)`)
    else if (n.activo && !(g?.existe && g.activo)) partes.push(`«${n.nombre}» encendido: se pide y se enseña en ${def.donde}`)
    else if (!n.activo) partes.push(`«${n.nombre}» apagado: ya no se pide ni se enseña (lo guardado se queda)`)
    else partes.push(`el nivel ${def.nivel} sale en el menú como «${n.nombrePlural ?? n.nombre}»`)
  }
  if (!partes.length) return 'No había nada que guardar.'
  return `Guardado: ${partes.join('; ')}.`
}

/** El % de prorrata, como en España («80», «33,5»). */
export const textoPct = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
