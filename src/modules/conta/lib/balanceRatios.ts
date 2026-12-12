// src/modules/conta/lib/balanceRatios.ts
//
// E6b · Lo que pinta la pestaña «Balance y ratios» de Análisis (maqueta E6, estado b, aprobada por Julio el 07/12), sacado
// de los datos de conta_informe_cliente (E6d, lib/informeCliente.ts). Núcleo puro: se prueba sin React
// (tests/unit/modules/conta/e6p/balanceRatios.test.ts).
//
// REUTILIZABLE (pantalla, PDF y Excel del «Informe para el cliente»): todo sale de un InformeCliente ya leído
// (aInformeCliente(conta_informe_cliente(...))), sin leer nada más ni depender de React. Para una página de Balance:
//   const b = balanceYRatios(inf)
//   b.cabecera  → { fecha: '2026-10-31', anio: '2026', anioAnterior: '2025' } («Balance a 31/10», columnas 2026 y 2025)
//   b.balance   → FilaBalance[]: { texto, clase: 'masa' | 'parte' | 'total', actual, anterior, cuenta }, en el orden de la
//                 maqueta (masas en negrita; 'total' = Total activo / Total pasivo y patrimonio, con raya arriba)
//   b.ratios    → FilaRatio[]: { texto, unidad, actual, anterior: { valor | null, motivo }, referencia: { texto } | null,
//                 ayuda }; el texto de cada cifra con textoRatio(valor, unidad, id) y su color con puntoRatio(valor, ref)
//                 ('bien' verde #12A08F, 'vigilar' ámbar #F0A43A, 'corregir' rojo #D64545, 'sinDato' gris #B8C0CC)
//   b.palabras  → «En palabras: …» (vacío si no hay nada que decir)
// Lo prueban tests/unit/modules/conta/e6p/balanceTesoreria.test.tsx (con las cifras de Foodint a 31/10/2026).
//
// Las cifras salen de la base; aquí solo se eligen las líneas del balance que enseña la maqueta y se dividen las
// magnitudes que la base ya da para los ratios. Lo que no tiene sentido (p. ej. con el patrimonio neto negativo) sale
// «—» con su porqué, nunca un número inventado.

import { lineaBalance, lineaPyg, type InformeCliente, type LineaBalance } from './informeCliente'
import { cifra, type Punto } from './analisis'

// ── El balance resumido de la maqueta ─────────────────────────────────────────────────────────────────────────────────

/**
 * Las líneas del modelo oficial que se enseñan, con palabras de la calle. Las masas (A, B, C) en negrita; debajo, sus
 * partes con saldo. Las deudas y los acreedores bajan un nivel más, como la maqueta («Deudas con bancos a largo»,
 * «Proveedores», «Hacienda y Seguridad Social»…). `cuenta`: las cuentas que forman la línea, para abrir su mayor (solo
 * donde la línea es exactamente esas cuentas).
 */
const PARTES: { codigo: string; texto: string; cuenta?: string }[] = [
  { codigo: 'ACT.A.I', texto: 'Inmovilizado intangible' },
  { codigo: 'ACT.A.II', texto: 'Inmovilizado material' },
  { codigo: 'ACT.A.III', texto: 'Inversiones inmobiliarias' },
  { codigo: 'ACT.A.IV', texto: 'Empresas del grupo a largo' },
  { codigo: 'ACT.A.V', texto: 'Fianzas e inversiones a largo' },
  { codigo: 'ACT.A.VI', texto: 'Impuestos diferidos' },
  { codigo: 'ACT.B.I', texto: 'Activos que se van a vender' },
  { codigo: 'ACT.B.II', texto: 'Existencias' },
  { codigo: 'ACT.B.III', texto: 'Clientes y deudores' },
  { codigo: 'ACT.B.IV', texto: 'Empresas del grupo a corto' },
  { codigo: 'ACT.B.V', texto: 'Inversiones a corto' },
  { codigo: 'ACT.B.VI', texto: 'Gastos pagados por adelantado' },
  { codigo: 'ACT.B.VII', texto: 'Bancos y caja', cuenta: '57' },
  { codigo: 'PNP.B.I', texto: 'Provisiones a largo' },
  { codigo: 'PNP.B.II.1', texto: 'Deudas con bancos a largo' },
  { codigo: 'PNP.B.II.2', texto: 'Leasing a largo' },
  { codigo: 'PNP.B.II.3', texto: 'Otras deudas a largo' },
  { codigo: 'PNP.B.III', texto: 'Empresas del grupo a largo' },
  { codigo: 'PNP.B.IV', texto: 'Impuestos diferidos' },
  { codigo: 'PNP.B.V', texto: 'Cobrado por adelantado a largo' },
  { codigo: 'PNP.B.DCE', texto: 'Deuda con características especiales a largo' },
  { codigo: 'PNP.C.I', texto: 'Deudas de activos que se van a vender' },
  { codigo: 'PNP.C.II', texto: 'Provisiones a corto' },
  { codigo: 'PNP.C.III.1', texto: 'Deudas con bancos a corto' },
  { codigo: 'PNP.C.III.2', texto: 'Leasing a corto' },
  { codigo: 'PNP.C.III.3', texto: 'Otras deudas a corto' },
  { codigo: 'PNP.C.IV', texto: 'Empresas del grupo a corto' },
  { codigo: 'PNP.C.V.1', texto: 'Proveedores' },
  { codigo: 'PNP.C.V.2', texto: 'Hacienda, Seguridad Social y otros acreedores' },
  { codigo: 'PNP.C.VI', texto: 'Cobrado por adelantado' },
  { codigo: 'PNP.C.DCE', texto: 'Deuda con características especiales a corto' },
]
const MASAS: { codigo: string; texto: string }[] = [
  { codigo: 'ACT.A', texto: 'Activo no corriente' },
  { codigo: 'ACT.B', texto: 'Activo corriente' },
  { codigo: '=ACT.TOTAL', texto: 'Total activo' },
  { codigo: 'PNP.A', texto: 'Patrimonio neto' },
  { codigo: 'PNP.B', texto: 'Pasivo no corriente' },
  { codigo: 'PNP.C', texto: 'Pasivo corriente' },
  { codigo: '=PNP.TOTAL', texto: 'Total pasivo y patrimonio' },
]

export interface FilaBalance { codigo: string; texto: string; clase: 'masa' | 'parte' | 'total'; actual: number; anterior: number; cuenta: string | null }

const conSaldo = (l: LineaBalance | null) => !!l && (Math.round(l.actual * 100) !== 0 || Math.round(l.anterior * 100) !== 0)

/** El balance de la maqueta: cada masa con sus partes con saldo (en una fecha o en la otra) y los dos totales. */
export function filasBalance(inf: InformeCliente): FilaBalance[] {
  const filas: FilaBalance[] = []
  for (const m of MASAS) {
    const l = lineaBalance(inf, m.codigo)
    const total = m.codigo.startsWith('=')
    filas.push({ codigo: m.codigo, texto: m.texto, clase: total ? 'total' : 'masa', actual: l?.actual ?? 0, anterior: l?.anterior ?? 0, cuenta: null })
    if (total || m.codigo === 'PNP.A') continue   // el patrimonio neto, de una línea, como la maqueta
    for (const p of PARTES.filter((x) => x.codigo.startsWith(`${m.codigo}.`))) {
      const lp = lineaBalance(inf, p.codigo)
      if (conSaldo(lp)) filas.push({ codigo: p.codigo, texto: p.texto, clase: 'parte', actual: lp!.actual, anterior: lp!.anterior, cuenta: p.cuenta ?? null })
    }
  }
  return filas
}

// ── Los ratios de la maqueta ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * La referencia de un ratio y cuánto fuera es «a vigilar» (ámbar) antes de «a corregir» (rojo): en las mismas unidades
 * que el ratio (veces, puntos de %, días). Por defecto los de la maqueta E6: el despacho podrá fijar los suyos en
 * Configuración › Valores para las empresas (pendiente, como las referencias del Resumen).
 */
export interface RefRatio { desde?: number; hasta?: number; margen: number; texto: string }

export type IdRatio = 'liquidez' | 'tesoreria' | 'fondoManiobra' | 'endeudamiento' | 'autonomia' | 'roe' | 'roa' | 'diasCobro' | 'diasPago' | 'cobertura'
export type Unidad = 'veces' | 'euros' | 'pct' | 'dias'

export const REFERENCIAS_RATIOS: Record<IdRatio, RefRatio | null> = {
  liquidez: { desde: 1.2, margen: 0.2, texto: 'desde 1,2' },
  tesoreria: { desde: 0.5, margen: 0.1, texto: 'desde 0,5' },
  fondoManiobra: null,
  endeudamiento: { hasta: 1, margen: 0.2, texto: 'hasta 1,0' },
  autonomia: { desde: 40, margen: 5, texto: 'desde 40 %' },
  roe: { desde: 8, margen: 2, texto: 'desde 8 %' },
  roa: { desde: 5, margen: 2, texto: 'desde 5 %' },
  diasCobro: { hasta: 30, margen: 5, texto: 'hasta 30' },
  diasPago: { desde: 30, hasta: 60, margen: 5, texto: '30 – 60' },
  cobertura: { hasta: 3, margen: 0.5, texto: 'hasta 3' },
}

/**
 * El punto de color, con la misma regla que el Resumen (#1037): dentro, verde; fuera por menos del margen, ámbar; más,
 * rojo. Un 0 con referencia «desde» no es ir mal, es que no hay dato: en gris (Julio, 08/12).
 */
export function puntoRatio(valor: number | null, r: RefRatio | null): Punto | null {
  if (valor === null || !r) return null
  if (Math.abs(valor) < 1e-9 && r.desde !== undefined && r.desde > 0) return 'sinDato'
  const fuera = Math.max(r.desde !== undefined ? r.desde - valor : 0, r.hasta !== undefined ? valor - r.hasta : 0)
  if (fuera <= 1e-9) return 'bien'
  return fuera < r.margen ? 'vigilar' : 'corregir'
}

export interface ValorRatio { valor: number | null; motivo: string | null }
export interface FilaRatio { id: IdRatio; texto: string; unidad: Unidad; actual: ValorRatio; anterior: ValorRatio; referencia: RefRatio | null; ayuda: string }

const v = (valor: number | null, motivo: string | null = null): ValorRatio => ({ valor, motivo: valor === null ? motivo : null })
const div = (a: number, b: number, motivo: string): ValorRatio => (b > 0 ? v(a / b) : v(null, motivo))

/** Lo de un corte (actual o anterior) que hace falta y la base no da ya hecho. */
function delCorte(inf: InformeCliente, corte: 'actual' | 'anterior') {
  const r = inf.ratios[corte]
  const bal = (c: string) => lineaBalance(inf, c)?.[corte] ?? 0
  const k = corte === 'actual' ? 'anio' : 'anioAnterior'
  const pyg = (c: string) => lineaPyg(inf, c)?.[k] ?? 0
  const bancos = bal('ACT.B.VII')
  const deudaBancaria = bal('PNP.B.II.1') + bal('PNP.C.III.1') + bal('PNP.B.II.2') + bal('PNP.C.III.2')
  // EBITDA: el resultado de explotación sin las amortizaciones (línea 8, en negativo), llevado a 12 meses.
  const ebitda = r.resultadoExplotacion - pyg('8')
  const ebitdaAnual = r.dias > 0 ? (ebitda * 365) / r.dias : 0
  return { r, bancos, deudaBancaria, ebitda, ebitdaAnual }
}

const PN_NEGATIVO = 'El patrimonio neto es negativo o cero: no tiene sentido.'

function valores(inf: InformeCliente, corte: 'actual' | 'anterior'): Record<IdRatio, ValorRatio> {
  const { r, bancos, deudaBancaria, ebitdaAnual } = delCorte(inf, corte)
  const conMotivo = (x: { valor: number | null; motivo: string | null }, por = 1) => v(x.valor === null ? null : x.valor * por, x.motivo)
  return {
    liquidez: conMotivo(r.liquidez),
    tesoreria: div(bancos, r.pasivoCorriente, 'No hay deudas a corto plazo.'),
    fondoManiobra: conMotivo(r.fondoManiobra),
    endeudamiento: r.patrimonioNeto > 0 ? v(r.pasivo / r.patrimonioNeto) : v(null, PN_NEGATIVO),
    autonomia: div(r.patrimonioNeto * 100, r.activo, 'El activo es cero o negativo.'),
    roe: conMotivo(r.roe, 100),
    roa: conMotivo(r.roa, 100),
    diasCobro: conMotivo(r.diasCobro),
    diasPago: conMotivo(r.diasPago),
    cobertura: deudaBancaria <= 0 ? v(0) : ebitdaAnual > 0 ? v(deudaBancaria / ebitdaAnual) : v(null, 'El EBITDA es negativo o cero: lo que gana el negocio no paga la deuda con el banco.'),
  }
}

/** Las filas de la tabla de ratios de la maqueta, en su orden, con su valor de este año y del anterior a la misma fecha. */
export function filasRatios(inf: InformeCliente): FilaRatio[] {
  const a = valores(inf, 'actual')
  const b = valores(inf, 'anterior')
  const fila = (id: IdRatio, texto: string, unidad: Unidad, ayuda: string): FilaRatio => ({ id, texto, unidad, actual: a[id], anterior: b[id], referencia: REFERENCIAS_RATIOS[id], ayuda })
  return [
    fila('liquidez', 'Liquidez (activo corriente / pasivo corriente)', 'veces', 'Lo que tiene y cobrará pronto, por cada euro que vence en el año.'),
    fila('tesoreria', 'Tesorería inmediata (bancos / pasivo corriente)', 'veces', 'Lo que hay en el banco y la caja, por cada euro que vence en el año.'),
    fila('fondoManiobra', 'Fondo de maniobra', 'euros', 'Activo corriente menos pasivo corriente: lo que sobra (o falta) para el día a día.'),
    fila('endeudamiento', 'Endeudamiento (deudas / patrimonio)', 'veces', 'Lo que debe por cada euro de los socios.'),
    fila('autonomia', 'Autonomía (patrimonio / activo)', 'pct', 'La parte de lo que tiene que es de los socios.'),
    fila('roe', 'Rentabilidad de los fondos propios (ROE)', 'pct', 'El resultado del año sobre el patrimonio neto.'),
    fila('roa', 'Rentabilidad del activo (ROA)', 'pct', 'El resultado de explotación del año sobre el activo.'),
    fila('diasCobro', 'Días de cobro de clientes', 'dias', 'Lo que tardan los clientes en pagar, de media.'),
    fila('diasPago', 'Días de pago a proveedores', 'dias', 'Lo que tarda la empresa en pagar a los proveedores, de media.'),
    fila('cobertura', 'Cobertura de la deuda (deuda bancaria / EBITDA)', 'veces', 'Los años de beneficio antes de amortizaciones (llevado a 12 meses) que hacen falta para pagar al banco.'),
  ]
}

/** «1,78» · «31.540,20» · «63 %» · «15,2 %» · «14». */
export function textoRatio(valor: number, unidad: Unidad, id?: IdRatio): string {
  if (unidad === 'euros') return cifra(valor)
  if (unidad === 'dias') return cifra(valor, 0)
  if (unidad === 'pct') return `${cifra(valor, id === 'autonomia' ? 0 : 1)} %`
  return cifra(valor, id === 'cobertura' ? 1 : 2)
}

/** «En palabras», solo con lo que dicen los ratios (sin juicios que no salgan de ellos). */
export function enPalabras(filas: readonly FilaRatio[]): string {
  const de = (id: IdRatio) => filas.find((f) => f.id === id)!
  const frases: string[] = []
  const liq = de('liquidez').actual.valor
  if (liq !== null) frases.push(liq >= 1 ? 'la empresa puede pagar todo lo que vence este año con lo que tiene' : 'con lo que tiene, la empresa no llega a pagar todo lo que vence este año')
  const pn = de('endeudamiento').actual
  const cob = de('cobertura').actual.valor
  if (pn.valor === null) frases.push('debe más de lo que tiene: el patrimonio neto es negativo')
  else if (cob !== null) frases.push(cob === 0 ? 'no debe nada al banco' : cob <= 3 ? 'debe poco al banco para lo que gana' : 'la deuda con el banco es alta para lo que gana')
  const roa = de('roa')
  if (roa.actual.valor !== null && roa.anterior.valor !== null) {
    if (roa.actual.valor < 0) frases.push('pierde dinero con lo que tiene invertido')
    else frases.push(roa.actual.valor >= roa.anterior.valor ? 'gana más que el año pasado por cada euro invertido' : 'gana menos que el año pasado por cada euro invertido')
  }
  if (!frases.length) return ''
  const t = frases.length === 1 ? frases[0] : `${frases.slice(0, -1).join(', ')} y ${frases[frases.length - 1]}`
  return `En palabras: ${t}.`
}

/** Todo lo de la pestaña «Balance y ratios» de una vez, para el PDF o el Excel (ver la cabecera del fichero). */
export function balanceYRatios(inf: InformeCliente) {
  const ratios = filasRatios(inf)
  return {
    cabecera: { fecha: inf.periodos.mes.hasta, anio: inf.mes.slice(0, 4), anioAnterior: inf.periodos.anioAnterior.desde.slice(0, 4) },
    balance: filasBalance(inf),
    ratios,
    palabras: enPalabras(ratios),
  }
}
