// supabase/functions/_shared/erp10Bienes.ts
//
// BIE1 (14/12) · LAS CUATRO TABLAS DE LA EXPORTACIÓN DE ESTIMACIÓN QUE FALTABAN, LEÍDAS PARA LA BASE Y PARA LA COMPROBACIÓN:
//   · 016 · bienes de inversión: EMP, COD, NOM, PROVEE (código del proveedor, en la 112/012), FECDIS (puesta en funcionamiento),
//     PRE (precio), PORAMO (%), FECVEN e IMPVEN (venta), TIP, ACT (actividad), VALRES (valor residual), FECCOM y FACCOM (compra y
//     su factura), TIPINM (1 material, 2 inmaterial) y OBS;
//   · 017 · amortización de cada bien por año: EMP, COD, ANO, IMPAMO, PORAMO;
//   · 018 · personal por mes y actividad: ANO, MES, EMP, ACT, LIN, TRA (trabajadores), SUE (sueldo), BASIRP y CUOIRP (retención),
//     SEGSOC (Seguridad Social a cargo de la empresa), ESP (especie), INDEM, DIE (dietas), APORTA y MUTUA;
//   · 092 · meses de cada actividad y año: ANO, EMP, ACT, MES1…MES12 («*» marcado), DEF, CER, FECINI y FECFIN.
// FIX2 (14/12) · Y la 013: ANO, MES, EMP, ACT y nada más (su clave es toda la fila). Es la CABECERA de la pantalla de personal de
// ERP10 (un mes de una actividad) cuyas líneas son la 018 (misma clave más LIN): en el fichero de la autónoma, dos de sus tres
// filas son justo los dos meses de la 018 (2024/1 y 2024/2 de la actividad 2) y la tercera es el mismo enero en la actividad 1,
// sin líneas (un mes abierto sin trabajadores). No es el bloqueo de meses: no tiene fecha, ni quién, ni marca de cierre, y no
// cubre las actividades ni los meses que se presentaron. Entra con el personal (conta_estimacion_personal_mes).
// Las columnas, leídas del fichero de la autónoma en el espacio de trabajo (no en el repositorio, T11). TIP de la 016 no tiene
// sitio conocido (vale 1 en los tres bienes de la muestra, de grupos distintos de la tabla): se guarda tal cual en «erp10».
// Puro: lo prueba tests/conta/bie1/erp10Bienes.test.ts con filas inventadas.

import { fechaIso } from './erp10EstimacionTraer.ts'

type Fila = Record<string, unknown>
type T = (n: string, columnas?: readonly string[]) => Fila[]
const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }
const txt = (x: unknown) => (x == null ? '' : String(x).trim())
const e2 = (n: number) => Math.round(n * 100) / 100
const ent = (x: unknown) => Math.trunc(num(x))

/** Grupo de la tabla simplificada por el coeficiente, si es de uno solo (el 16 % es de dos: no se adivina). */
const GRUPO_POR_PCT: Record<number, number> = { 3: 1, 10: 2, 12: 3, 26: 5, 30: 6, 8: 8, 4: 9, 2: 10 }

export interface BienParaLaBase {
  codigo: number; descripcion: string; actividad: number | null; proveedor: string | null; proveedor_nif: string | null; proveedor_erp10: number | null
  fecha_funcionamiento: string; fecha_compra: string | null; factura_compra: string | null; precio: number; valor_residual: number; porcentaje: number | null
  grupo_tabla: number | null; inmaterial: boolean; fecha_baja: string | null; motivo_baja: 'venta' | null; importe_venta: number | null; observaciones: string | null
  erp10: { TIP: number | null; TIPINM: number | null }
}
export interface AmortizacionParaLaBase { codigo: number; ejercicio: number; importe: number; porcentaje: number | null }
export interface PersonalParaLaBase {
  ejercicio: number; mes: number; actividad: number; linea: number; trabajadores: number; sueldo: number; especie: number; base_irpf: number; cuota_irpf: number
  seguridad_social: number; indemnizaciones: number; dietas: number; aportaciones: number; mutua: number
}
export interface MesesParaLaBase { ejercicio: number; actividad: number; meses: number[]; definitivo: string | null; cerrado: string | null; fecha_inicio: string | null; fecha_fin: string | null }
/** FIX2 · Un mes de la pantalla de personal de ERP10 (013): el mes de una actividad, tenga o no líneas en la 018. */
export interface MesPersonalParaLaBase { ejercicio: number; mes: number; actividad: number }
export interface BienesDelFichero { bienes: BienParaLaBase[]; amortizaciones: AmortizacionParaLaBase[]; personal: PersonalParaLaBase[]; meses: MesesParaLaBase[]; mesesPersonal: MesPersonalParaLaBase[]; fuera: string[] }

/** Las cuatro tablas, listas para conta_importar_empresa_erp10_bienes. Lo que no se puede traer (un bien sin fecha), en `fuera` con su porqué. */
export function bienesDelFichero(t: T): BienesDelFichero {
  const fuera: string[] = []
  const prov = new Map([...t('112', ['COD', 'NOM', 'NIF']), ...t('012', ['COD', 'NOM', 'NIF'])].map((f) => [ent(f.COD), f]))
  const bienes: BienParaLaBase[] = []
  for (const r of t('016')) {
    const codigo = ent(r.COD)
    const fecha = fechaIso(r.FECDIS) ?? fechaIso(r.FECCOM)
    if (codigo < 1 || !fecha) { fuera.push(`Bien de inversión ${codigo || '(sin código)'} («${txt(r.NOM)}»): en ERP10 no tiene código o fecha de puesta en funcionamiento; ponla en ERP10 y vuelve a importar.`); continue }
    const pct = num(r.PORAMO) > 0 ? e2(num(r.PORAMO)) : null
    const p = prov.get(ent(r.PROVEE))
    const venta = fechaIso(r.FECVEN)
    bienes.push({
      codigo, descripcion: txt(r.NOM) || `Bien ${codigo} de ERP10`, actividad: ent(r.ACT) || null, proveedor: p ? txt(p.NOM) || null : null, proveedor_nif: p ? txt(p.NIF) || null : null,
      proveedor_erp10: ent(r.PROVEE) || null, fecha_funcionamiento: fecha, fecha_compra: fechaIso(r.FECCOM), factura_compra: txt(r.FACCOM) || null,
      precio: e2(num(r.PRE)), valor_residual: Math.min(e2(num(r.VALRES)), e2(num(r.PRE))), porcentaje: pct, grupo_tabla: pct != null ? GRUPO_POR_PCT[pct] ?? null : null,
      inmaterial: ent(r.TIPINM) === 2, fecha_baja: venta && venta >= fecha ? venta : null, motivo_baja: venta && venta >= fecha ? 'venta' : null,
      importe_venta: venta && venta >= fecha ? e2(num(r.IMPVEN)) : null, observaciones: txt(r.OBS) || null,
      erp10: { TIP: r.TIP == null || r.TIP === '' ? null : ent(r.TIP), TIPINM: r.TIPINM == null || r.TIPINM === '' ? null : ent(r.TIPINM) },
    })
  }
  const amortizaciones = t('017').map((r) => ({ codigo: ent(r.COD), ejercicio: ent(r.ANO), importe: e2(num(r.IMPAMO)), porcentaje: num(r.PORAMO) > 0 ? e2(num(r.PORAMO)) : null }))
    .filter((x) => x.codigo > 0 && x.ejercicio > 1900)
  const personal = t('018').map((r) => ({
    ejercicio: ent(r.ANO), mes: ent(r.MES), actividad: ent(r.ACT), linea: Math.max(1, ent(r.LIN)), trabajadores: ent(r.TRA), sueldo: e2(num(r.SUE)), especie: e2(num(r.ESP)),
    base_irpf: e2(num(r.BASIRP)), cuota_irpf: e2(num(r.CUOIRP)), seguridad_social: e2(num(r.SEGSOC)), indemnizaciones: e2(num(r.INDEM)), dietas: e2(num(r.DIE)),
    aportaciones: e2(num(r.APORTA)), mutua: e2(num(r.MUTUA)),
  })).filter((x) => x.ejercicio > 1900 && x.mes >= 1 && x.mes <= 12)
  const meses = t('092').map((r) => ({
    ejercicio: ent(r.ANO), actividad: ent(r.ACT), meses: Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => txt(r[`MES${m}`]) !== ''),
    definitivo: txt(r.DEF) || null, cerrado: txt(r.CER) || null, fecha_inicio: fechaIso(r.FECINI), fecha_fin: fechaIso(r.FECFIN),
  })).filter((x) => x.ejercicio > 1900)
  const mesesPersonal = t('013').map((r) => ({ ejercicio: ent(r.ANO), mes: ent(r.MES), actividad: ent(r.ACT) }))
    .filter((x) => x.ejercicio > 1900 && x.mes >= 1 && x.mes <= 12 && x.actividad > 0)
  return { bienes, amortizaciones, personal, meses, mesesPersonal, fuera }
}

/** FIX2 · Los meses de personal (013) que tienen alguna línea en la 018 (la misma actividad, año y mes). */
export function mesesPersonalConLineas(b: Pick<BienesDelFichero, 'personal' | 'mesesPersonal'>): number {
  const conLineas = new Set(b.personal.map((p) => `${p.ejercicio}/${p.mes}/${p.actividad}`))
  return b.mesesPersonal.filter((m) => conLineas.has(`${m.ejercicio}/${m.mes}/${m.actividad}`)).length
}

/** Lo que suma cada importe del personal que es gasto (sin la retención). */
export const gastoPersonal = (p: PersonalParaLaBase) => e2(p.sueldo + p.especie + p.seguridad_social + p.indemnizaciones + p.dietas + p.aportaciones + p.mutua)

/** Filas y cifra de control de cada tabla en el FICHERO (las mismas que da conta_importar_empresa_erp10_bienes_recuento de Sumied). */
export type TablaContada = '013' | '016' | '017' | '018' | '092'
export function cifrasDelFichero(t: T): Record<TablaContada, { filas: number; importe: number }> {
  const b = bienesDelFichero(t)
  return {
    // FIX2 · La 013: sus filas y, de cifra de control, cuántas tienen trabajadores en la 018.
    '013': { filas: t('013').length, importe: mesesPersonalConLineas(b) },
    '016': { filas: t('016').length, importe: e2(t('016').reduce((s, r) => s + num(r.PRE), 0)) },
    '017': { filas: t('017').length, importe: e2(t('017').reduce((s, r) => s + num(r.IMPAMO), 0)) },
    '018': { filas: t('018').length, importe: e2(b.personal.reduce((s, p) => s + gastoPersonal(p), 0)) },
    '092': { filas: t('092').length, importe: b.meses.reduce((s, m) => s + m.meses.length, 0) },
  }
}

/** La cifra de control de cada tabla, en palabras («3 bienes · 7.555,78 € de precio»). */
export function textoCifra(tabla: TablaContada, c: { filas: number; importe: number }): string {
  const eur = (n: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(n)} €`
  if (tabla === '013') return `${c.filas} ${c.filas === 1 ? 'mes abierto' : 'meses abiertos'} en la pantalla de personal (${c.importe} con trabajadores)`
  if (tabla === '016') return `${c.filas} ${c.filas === 1 ? 'bien' : 'bienes'} · ${eur(c.importe)} de precio`
  if (tabla === '017') return `${c.filas} ${c.filas === 1 ? 'amortización' : 'amortizaciones'} · ${eur(c.importe)}`
  if (tabla === '018') return `${c.filas} ${c.filas === 1 ? 'mes de personal' : 'meses de personal'} · ${eur(c.importe)} de gasto`
  return `${c.filas} ${c.filas === 1 ? 'año de actividad' : 'años de actividad'} · ${c.importe} meses marcados`
}
