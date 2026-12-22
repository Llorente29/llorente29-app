// src/modules/conta/estimacion/regimen.ts
//
// AUT1 (13/12) · El «Tipo de régimen» de la empresa, como en ERP10 (Introducción de empresas): Plan general (con su plan
// de pymes o normal), Directa normal, Directa simplificada y Objetiva (módulos). Con estimación, Contabilidad enseña lo de
// ERP10 —facturas con su grupo, otros ingresos y gastos, y los libros de ingresos y de gastos— y no plan de cuentas ni
// asientos. Y los libros que tiene que llevar, de sus actividades (art. 68 del Reglamento del IRPF).
//
// Puro: sin red ni base.

export type Regimen = 'plan_general' | 'directa_normal' | 'directa_simplificada' | 'objetiva'

export const REGIMENES: readonly { valor: Regimen; texto: string; ayuda: string }[] = [
  { valor: 'plan_general', texto: 'Plan general', ayuda: 'Sociedades (y autónomos que llevan contabilidad del Código de Comercio): plan de cuentas y asientos.' },
  { valor: 'directa_normal', texto: 'Directa normal', ayuda: 'Estimación directa normal: libros de ingresos y de gastos.' },
  { valor: 'directa_simplificada', texto: 'Directa simplificada', ayuda: 'Estimación directa simplificada: libros de ingresos y de gastos, con la deducción de gastos de difícil justificación (5 % por regla general; 10 % en 2026).' },
  { valor: 'objetiva', texto: 'Objetiva (módulos)', ayuda: 'Estimación objetiva: el rendimiento sale de los módulos; libro de bienes de inversión si amortiza.' },
]

/** El régimen de la base (company_tax_profile.tax_regime). Sin poner, o algo que no se conoce: el plan general, como hasta hoy. */
export function aRegimen(v: unknown): Regimen {
  return v === 'directa_normal' || v === 'directa_simplificada' || v === 'objetiva' ? v : 'plan_general'
}

/** ¿Lleva libros de ingresos y gastos (estimación) en lugar de plan de cuentas y asientos? */
export const esEstimacion = (r: Regimen): boolean => r !== 'plan_general'

/** El nombre del régimen, como en ERP10. */
export const textoRegimen = (r: Regimen): string => REGIMENES.find((x) => x.valor === r)?.texto ?? 'Plan general'

/** AUT1b · El régimen en la barra de arriba, junto a la empresa (maqueta aprobada): «Estimación directa simplificada». */
export const textoRegimenBarra = (r: Regimen): string | null => ({ directa_normal: 'Estimación directa normal', directa_simplificada: 'Estimación directa simplificada', objetiva: 'Estimación objetiva (módulos)' } as Partial<Record<Regimen, string>>)[r] ?? null

/** El régimen que trae una exportación de ERP10: Contabilidad (SDMCON) es plan general; Estimación (SDMEST), directa. */
export function regimenDeAplicacion(aplicacion: 'contabilidad' | 'estimacion' | null): Regimen | null {
  if (aplicacion === 'contabilidad') return 'plan_general'
  // SDMEST no dice en la cabecera si es normal o simplificada (TIPREG de la tabla del titular, sin medir qué es cada
  // código): directa simplificada, la de casi todos los autónomos de QBO, y se dice en el resultado para mirarlo en la ficha.
  if (aplicacion === 'estimacion') return 'directa_simplificada'
  return null
}

export type TipoActividad = 'business' | 'professional' | string

/**
 * Los libros que tiene que llevar, de sus actividades vivas (art. 68 del Reglamento del IRPF y Orden HAC/773/2019).
 * Plan general: los del Código de Comercio (diario e inventarios).
 */
export function librosQueLleva(r: Regimen, actividades: readonly { kind: TipoActividad; vivo: boolean }[]): string[] {
  if (r === 'plan_general') return ['Libro diario', 'Libro de inventarios y cuentas anuales']
  if (r === 'objetiva') return ['Libro registro de bienes de inversión (si amortiza)', 'Facturas emitidas y recibidas, numeradas por fechas']
  const vivas = actividades.filter((a) => a.vivo)
  const profesional = vivas.some((a) => a.kind === 'professional')
  const empresarial = vivas.some((a) => a.kind !== 'professional') || vivas.length === 0
  const libros: string[] = []
  if (empresarial) libros.push('Libro registro de ventas e ingresos', 'Libro registro de compras y gastos')
  if (profesional) libros.push('Libro registro de ingresos', 'Libro registro de gastos', 'Libro registro de provisiones de fondos y suplidos')
  libros.push('Libro registro de bienes de inversión')
  return libros
}

/** AGE1 (13/12) · Las pestañas de Bancos (bancos/:pestana) que NO son del agente: siguen abriéndose con estimación. */
export const PESTANAS_SIN_AGENTE: readonly string[] = ['cuentas', 'prestamos', 'subir']

/**
 * AGE1 · ¿Es del agente esta pestaña de Bancos? Movimientos, Reglas y «Hecho por Sumied» sí; y sin pestaña o con una que
 * no se conoce, también (resolverVista las abre en Movimientos).
 */
export const esPestanaDelAgente = (pestana: string | undefined): boolean => !PESTANAS_SIN_AGENTE.includes(pestana ?? '')
