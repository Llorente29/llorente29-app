// src/modules/conta/mapa/condiciones.ts
//
// NAV1 · Las condiciones con las que algo sale o no (la empresa, la cuenta, la persona). Movidas tal cual desde
// esqueleto/productos.ts, que las reexporta: ningún consumidor cambia su import. Núcleo puro, sin React.

import type { Sector } from '@/modules/conta/sectores/sectores'

/**
 * Lo que solo sale si la empresa (o la cuenta) lo tiene. `hosteleria` y
 * `gestoria` las enciende el sector de la empresa (G03, sectores/sectores.ts);
 * `asesoria` es la CUENTA que lleva clientes (Clientes del despacho).
 * `crm` es de la PERSONA (CRM07, 12/12): el CRM en el menú, encendido en su perfil (crm/menu.ts).
 */
export type Condicion = 'hosteleria' | 'gestoria' | 'diez' | 'asesoria' | 'demo' | 'ventas_por_dia' | 'tpv' | 'erp10' | 'crm' | 'renta' | 'estimacion' | 'plan_general'

export type Interruptor = 'conta_facturacion' | 'conta_laboral' | 'conta_impuestos'

/** Lo que decide qué sale: de la empresa activa y de la cuenta. */
export interface Contexto {
  /** G03 · El sector de la empresa enciende lo de hostelería (sale del paquete, no de una columna suelta). */
  hosteleria: boolean
  /** G03 · El sector de la empresa es Gestoría: Clientes y cuotas, Tarifa y paquetes, CRM y GoCardless. */
  gestoria?: boolean
  /** R05 · «Ventas por día» encendido en la empresa (company_tax_profile.ventas_por_dia): Cierres del día sale también sin ser de hostelería. */
  ventasPorDia?: boolean
  /** G03 · El sector de la empresa activa; sin leer, no hay. No decide nada por sí solo: deciden hosteleria y gestoria. */
  sector?: Sector | null
  diez: boolean
  /** X04 · La empresa tiene encendida la salida a ERP10 (conta_erp10_salida_empresa). Sin leer, no. */
  erp10?: boolean
  interruptores: ReadonlySet<string>
  /** S01 · El logo de la empresa (URL firmada del bucket company-logos), o null. No decide qué sale. */
  logoEmpresa?: string | null
  /** S02 · El color que eligió la empresa (company.color, '#RRGGBB'), o null. No decide qué sale. */
  colorEmpresa?: string | null
  /**
   * S01 · Los ejes de analítica encendidos de la empresa (conta_eje_analitico):
   * null = no se han podido leer: todo sale, como antes.
   */
  analitica?: Analitica | null
  /** P01 · La CUENTA es una asesoría o ya lleva clientes con permiso. Sin leer, no lo es. */
  asesoria?: boolean
  /** S02 · El producto vendido solo (C06): sin las páginas que aún dicen «aún no». */
  solo?: boolean
  /** GD · La cuenta es de demostración (accounts.is_demo): sale «Tu cuenta» en Ajustes. Sin leer, no lo es. */
  demo?: boolean
  /** CRM07 · El CRM sale en el menú: la cuenta lo tiene contratado y la persona no lo ha quitado (crm/menu.ts). Sin leer, no. */
  crm?: boolean
  /** El CRM está contratado en la cuenta (feature_flags conta_crm; sin fila, en un despacho). */
  crmContratado?: boolean
  /** La cuenta tiene encendido el CRM y no la Contabilidad: del resto de Sumied solo quedan los Ajustes. */
  soloCrm?: boolean
  /** Renta P1 · Esta persona tiene «Renta» en el menú (su perfil, renta/menu.ts). Sin leer, no. */
  renta?: boolean
  /**
   * AUT1 · La empresa lleva estimación (company_tax_profile.tax_regime directa o módulos): Contabilidad enseña lo de ERP10
   * para autónomos (Ficheros, Ingresos / Gastos, Listados de libros) y no plan de cuentas ni asientos. Sin leer, no.
   */
  estimacion?: boolean
  /** AUT1b · El régimen en palabras para la barra de arriba («Estimación directa simplificada»); sin estimación, nada. */
  regimenBarra?: string | null
}


/** Un eje de analítica encendido, con el nombre que le da la empresa. */
export interface EjeVista { nombre: string; plural: string }
/** Los ejes; null = apagado (ni se pide ni se enseña; lo guardado se queda). K13r · la plataforma, también por empresa. */
export interface Analitica { local: EjeVista | null; marca: EjeVista | null; plataforma?: EjeVista | null }

/**
 * R09 · ¿La empresa tiene las ventas del TPV (Cierres del día, «Subir las ventas del TPV» y
 * Ajustes › Ventas por día)? Una de hostelería, siempre, sin interruptor; fuera de hostelería,
 * si tiene «ventas por día» encendido (company_tax_profile.ventas_por_dia). La única regla: la
 * usan la condición «tpv» y «ventas_por_dia» de abajo y useVentasPorDiaEncendido (el botón y
 * el índice de Ajustes).
 */
export function conVentasTpv(ctx: { hosteleria?: boolean | null; ventasPorDia?: boolean | null }): boolean {
  return ctx.hosteleria === true || ctx.ventasPorDia === true
}

/** ¿La empresa tiene lo que pide la condición? La única cuenta de este tipo: el menú, el buscador y Favoritos la usan. */
export function cumple(c: Condicion | undefined, ctx: Contexto): boolean {
  if (!c) return true
  switch (c) {
    case 'hosteleria': return ctx.hosteleria
    case 'gestoria': return ctx.gestoria === true
    case 'diez': return ctx.diez
    case 'asesoria': return ctx.asesoria === true
    case 'demo': return ctx.demo === true
    // R05 (decisión 9): Cierres del día, si es de hostelería o tiene «ventas por día» encendido.
    case 'ventas_por_dia': return conVentasTpv(ctx)
    // R06 · Ajustes › Ventas por día. R09: también sin interruptor en hostelería (la misma regla).
    case 'tpv': return conVentasTpv(ctx)
    case 'erp10': return ctx.erp10 === true
    case 'crm': return ctx.crm === true
    case 'renta': return ctx.renta === true
    case 'estimacion': return ctx.estimacion === true
    case 'plan_general': return ctx.estimacion !== true
  }
}
