// tests/unit/modules/conta/estimacion/libro.test.ts
//
// AUT1 · Los libros de ingresos y de gastos de un autónomo en estimación (src/modules/conta/estimacion/libro.ts) y el
// régimen (regimen.ts). Todo inventado (T11). La forma de la población es la de la autónoma (59 emitidas de noviembre,
// series 1 y 3, el grupo por serie que puso Julio: «3» → 07 y el resto → 01, sin grupos en sus actividades), con cifras
// inventadas; la comprobación con sus cifras de verdad va en la descripción del PR (contra producción, solo lectura).

import { describe, expect, it } from 'vitest'
import { armarLibro, conSignoDeAbono, eur, filasExcel, grupoDeFactura, limitesTrimestre, mesSiguiente, numeroConParte, partesDeFactura, repartida, trimestreDe, type ActividadLibro, type FacturaParaLibro, type Grupo, type LineaGuardada } from '@/modules/conta/estimacion/libro'
import { aRegimen, esEstimacion, librosQueLleva, regimenDeAplicacion } from '@/modules/conta/estimacion/regimen'
import { regimenDeAlta } from '../../../../../supabase/functions/_shared/erp10Exportacion'

const GI: Grupo[] = [
  { codigo: '01', descripcion: 'INGRESOS DE EXPLOTACIÓN', tipoOficial: 'Ingresos de explotación', casilla130: '01', noComputa: false },
  { codigo: '06', descripcion: 'IVA DEVENGADO', tipoOficial: 'IVA devengado', casilla130: null, noComputa: true },
  { codigo: '07', descripcion: 'OTROS INGRESOS', tipoOficial: 'Otros ingresos', casilla130: '01', noComputa: false },
]
const ACT: ActividadLibro = { id: 'a1', numero: 2, descripcion: 'ACTIVIDAD DE EJEMPLO', grupoIngresos: null, grupoGastos: null }
const f = (id: string, serie: string, n: number, base: number, ret = 0, fecha = '2026-11-30'): FacturaParaLibro => ({
  id, fecha, numero: `2026/${serie}/${n}`, serie, tercero: `CLIENTE ${id}`, nif: '00000000T', base, iva: Math.round(base * 0.21), retencion: ret, total: base + Math.round(base * 0.21) - ret, concepto: 'Servicio',
})

describe('el grupo de una factura', () => {
  const reglas = { porSerie: { '*': '01', '3': '07' } }
  it('la guardada manda; luego la serie, la actividad y el de todas', () => {
    expect(grupoDeFactura('ingresos', { serie: '1' }, { grupo: '06', actividadId: null, quien: 'Ana' }, ACT, reglas)).toEqual({ grupo: '06', de: 'guardada (Ana)' })
    expect(grupoDeFactura('ingresos', { serie: '3' }, undefined, ACT, reglas)).toEqual({ grupo: '07', de: 'de la serie 3' })
    expect(grupoDeFactura('ingresos', { serie: '1' }, undefined, { ...ACT, grupoIngresos: '02' }, reglas)).toEqual({ grupo: '02', de: 'de la actividad' })
    expect(grupoDeFactura('ingresos', { serie: '1' }, undefined, ACT, reglas)).toEqual({ grupo: '01', de: 'de todas las series' })
  })
  it('las recibidas no usan los grupos de las series (son de ingresos); sin nada, sin grupo', () => {
    expect(grupoDeFactura('gastos', { serie: '' }, undefined, ACT, reglas)).toEqual({ grupo: null, de: 'sin grupo' })
    expect(grupoDeFactura('gastos', { serie: '' }, undefined, { ...ACT, grupoGastos: '03' }, reglas)).toEqual({ grupo: '03', de: 'de la actividad' })
  })
})

describe('el libro de ingresos', () => {
  // 58 de la serie 1 (12 con retención del 15 %) y 1 de la serie 3, como la forma de noviembre de la autónoma.
  const facturas = [
    ...Array.from({ length: 58 }, (_, i) => f(`s1-${i}`, '1', 574 + i, 9000 + i * 10, i < 12 ? Math.round((9000 + i * 10) * 0.15) : 0)),
    f('s3-0', '3', 17, 3000),
  ]
  const reglas = { porSerie: { '*': '01', '3': '07' }, actividadPorDefecto: ACT }
  // AUT1b · En el libro solo entran las GUARDADAS (con su grupo: el que propuso Sumied, de la serie).
  const guardar = (fs: FacturaParaLibro[], grupo?: (x: FacturaParaLibro) => string) =>
    new Map(fs.map((x) => [x.id, { grupo: grupo ? grupo(x) : (x.serie === '3' ? '07' : '01'), actividadId: null, quien: null }]))
  const todas = guardar(facturas)
  const l = armarLibro({ tipo: 'ingresos', facturas, otros: [], puestos: todas, actividades: [ACT], reglas, grupos: GI })
  it('una fila por factura, en orden, con su actividad y su grupo', () => {
    expect(l.anotaciones).toHaveLength(59)
    expect(l.anotaciones[0].numero).toBe('2026/1/574')
    expect(l.anotaciones.every((a) => a.actividadId === 'a1')).toBe(true)
    expect(l.anotaciones.find((a) => a.numero === '2026/3/17')?.grupo).toBe('07')
  })
  it('los totales por grupo suman el total del libro, con la misma vara', () => {
    const base = facturas.reduce((s, x) => s + x.base, 0)
    const iva = facturas.reduce((s, x) => s + x.iva, 0)
    const ret = facturas.reduce((s, x) => s + x.retencion, 0)
    expect(l.totales).toMatchObject({ n: 59, base, iva, retencion: ret })
    expect(l.porGrupo.map((g) => g.grupo)).toEqual(['01', '07'])
    expect(l.porGrupo.reduce((s, g) => s + g.base, 0)).toBe(base)
    expect(l.porGrupo.find((g) => g.grupo === '07')?.base).toBe(3000)
    expect(l.computable).toBe(base)
    expect(l.sinGrupo).toBe(0)
  })
  it('un grupo que no computa (06) sale en el libro y no en lo computable; sin grupo, en rojo y contado', () => {
    const puestos = new Map([...guardar(facturas.slice(0, 3)), ['s1-0', { grupo: '06', actividadId: null, quien: null }]])
    const x = armarLibro({ tipo: 'ingresos', facturas: facturas.slice(0, 3), otros: [], puestos, actividades: [ACT], reglas, grupos: GI })
    expect(x.porGrupo.find((g) => g.grupo === '06')?.noComputa).toBe(true)
    expect(x.computable).toBe(facturas[1].base + facturas[2].base)
    const y = armarLibro({ tipo: 'ingresos', facturas: facturas.slice(0, 2), otros: [], puestos: guardar(facturas.slice(0, 2), () => '99'), actividades: [ACT], reglas: { porSerie: {}, actividadPorDefecto: ACT }, grupos: GI })
    expect(y.sinGrupo).toBe(0)
    expect(y.anotaciones).toHaveLength(2)
    expect(y.porGrupo[0]).toMatchObject({ grupo: '99', descripcion: 'Grupo 99 (no está en el catálogo)', n: 2 })
  })
  it('los otros ingresos van línea a línea, con su grupo', () => {
    const x = armarLibro({ tipo: 'ingresos', facturas: [], otros: [{ id: 'o1', numero: 1, fecha: '2026-10-05', actividadId: null, tercero: '', nif: '', lineas: [{ grupo: '07', concepto: 'Subvención de ejemplo', importe: 50000 }, { grupo: '01', concepto: 'Otro', importe: 100 }] }], puestos: new Map(), actividades: [ACT], reglas, grupos: GI })
    expect(x.anotaciones.map((a) => [a.numero, a.grupo, a.base])).toEqual([['1/1', '07', 50000], ['1/2', '01', 100]])
    expect(x.porTrimestre).toEqual([{ trimestre: 4, base: 50100, iva: 0, retencion: 0, total: 50100 }])
  })
  it('filtrado por actividad, solo las suyas', () => {
    const otra: ActividadLibro = { id: 'a2', numero: 3, descripcion: 'OTRA', grupoIngresos: '07', grupoGastos: null }
    const puestos = new Map([...guardar(facturas.slice(0, 3)), ['s1-1', { grupo: '01', actividadId: 'a2', quien: null }]])
    const x = armarLibro({ tipo: 'ingresos', facturas: facturas.slice(0, 3), otros: [], puestos, actividades: [ACT, otra], reglas, grupos: GI, actividad: 'a2' })
    expect(x.anotaciones.map((a) => a.id)).toEqual(['s1-1'])
  })
  it('AUT1b · una expedida entra sola (venta ya emitida), con el grupo de su serie', () => {
    const x = armarLibro({ tipo: 'ingresos', facturas: facturas.slice(0, 3), otros: [], puestos: new Map(), actividades: [ACT], reglas, grupos: GI })
    expect(x.anotaciones.map((a) => [a.id, a.grupo])).toEqual([['s1-0', '01'], ['s1-1', '01'], ['s1-2', '01']])
    expect(x.propuestas).toEqual({ n: 0, base: 0 })
  })
  it('AUT1b · una recibida propuesta (sin guardar) no entra en el libro de gastos: se cuenta con su base', () => {
    const rs = facturas.slice(0, 3).map((x) => ({ ...x, serie: '' }))
    const x = armarLibro({ tipo: 'gastos', facturas: rs, otros: [], puestos: guardar(rs.slice(0, 1), () => '03'), actividades: [ACT], reglas, grupos: GI })
    expect(x.anotaciones.map((a) => a.id)).toEqual(['s1-0'])
    expect(x.propuestas).toEqual({ n: 2, base: rs[1].base + rs[2].base })
    expect(x.totales.base).toBe(rs[0].base)
  })
  it('AUT1b · «Copiar» un otro gasto: el mismo día del mes siguiente (o el último)', () => {
    expect(mesSiguiente('2026-11-30')).toBe('2026-12-30')
    expect(mesSiguiente('2026-01-31')).toBe('2026-02-28')
    expect(mesSiguiente('2026-12-31')).toBe('2027-01-31')
  })
  it('el Excel lleva el número de la actividad y los importes en euros', () => {
    expect(filasExcel(l, [ACT])[0]).toEqual([1, '30/11/2026', '2026/1/574', 'CLIENTE s1-0', '00000000T', 2, '01', 90, 18.9, 13.5, 95.4])
  })
})

describe('trimestres', () => {
  it('acumulado desde el 1 de enero o solo el trimestre', () => {
    expect(limitesTrimestre(2026, 4, 'acumulado')).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
    expect(limitesTrimestre(2026, 4, 'trimestre')).toEqual({ desde: '2026-10-01', hasta: '2026-12-31' })
    expect(limitesTrimestre(2026, 2, 'trimestre')).toEqual({ desde: '2026-04-01', hasta: '2026-06-30' })
    expect(trimestreDe('2026-11-30')).toBe(4)
    expect(trimestreDe('2026-01-01')).toBe(1)
  })
  it('los euros, como ERP10', () => {
    expect(eur(525331)).toBe('5.253,31')
    expect(eur(-6630)).toBe('−66,30')
  })
})

describe('el régimen', () => {
  it('sin poner, plan general; estimación son los otros tres', () => {
    expect(aRegimen(null)).toBe('plan_general')
    expect(aRegimen('modulos')).toBe('plan_general')
    expect(esEstimacion(aRegimen('directa_simplificada'))).toBe(true)
    expect(esEstimacion(aRegimen('objetiva'))).toBe(true)
    expect(esEstimacion(aRegimen('plan_general'))).toBe(false)
  })
  it('la exportación de ERP10: SDMCON plan general, SDMEST estimación; el importador y la pantalla dicen lo mismo', () => {
    for (const a of ['contabilidad', 'estimacion', null] as const) expect(regimenDeAlta(a)).toBe(regimenDeAplicacion(a))
    expect(regimenDeAplicacion('contabilidad')).toBe('plan_general')
    expect(regimenDeAplicacion('estimacion')).toBe('directa_simplificada')
  })
  it('los libros que tiene que llevar salen de sus actividades (art. 68 RIRPF)', () => {
    expect(librosQueLleva('directa_simplificada', [{ kind: 'professional', vivo: true }])).toEqual(['Libro registro de ingresos', 'Libro registro de gastos', 'Libro registro de provisiones de fondos y suplidos', 'Libro registro de bienes de inversión'])
    expect(librosQueLleva('directa_normal', [{ kind: 'business', vivo: true }, { kind: 'professional', vivo: false }])).toEqual(['Libro registro de ventas e ingresos', 'Libro registro de compras y gastos', 'Libro registro de bienes de inversión'])
    expect(librosQueLleva('plan_general', [])).toContain('Libro diario')
  })
})

describe('GRP1 · varios grupos por factura', () => {
  const GG: Grupo[] = [
    { codigo: '13', descripcion: 'REPARACIONES Y CONSERVACIÓN', tipoOficial: 'Reparaciones y conservación', casilla130: '02', noComputa: false },
    { codigo: '14', descripcion: 'SERVICIOS PROF. INDEPENDIENTES', tipoOficial: 'Servicios de profesionales independientes', casilla130: '02', noComputa: false },
    { codigo: '29', descripcion: 'BIEN DE INVERSIÓN', tipoOficial: 'Compras de bienes de inversión', casilla130: null, noComputa: false },
  ]
  const reglas = { porSerie: {}, actividadPorDefecto: ACT }
  // Una recibida de 100 de base, 21 de I.V.A. y 15 de retención (total 106), repartida 60 / 40 como la deja la base.
  const linea = (grupo: string, base: number, iva: number, retencion: number, concepto: string | null = null): LineaGuardada => ({ grupo, concepto, base, iva, recargo: 0, retencion })
  const fac: FacturaParaLibro = { id: 'r1', fecha: '2026-11-02', numero: 'GRP-1', serie: '', tercero: 'PROVEEDOR DE EJEMPLO', nif: 'B00000909', base: 10000, iva: 2100, retencion: 1500, total: 10600, concepto: '' }
  const lineas = [linea('14', 6000, 1260, 900), linea('13', 4000, 840, 600, 'Reparación')]

  it('una línea por grupo en el libro; la factura suma lo mismo que antes', () => {
    const l = armarLibro({ tipo: 'gastos', facturas: [fac], otros: [], puestos: new Map([['r1', { grupo: '14', actividadId: null, quien: null, lineas }]]), actividades: [ACT], reglas, grupos: GG })
    expect(l.anotaciones.map((a) => [a.id, a.grupo, a.base, a.iva, a.retencion, a.total, a.parte?.i, a.concepto])).toEqual([
      ['r1#1', '14', 6000, 1260, 900, 6360, 1, ''], ['r1#2', '13', 4000, 840, 600, 4240, 2, 'Reparación']])
    expect(l.totales).toMatchObject({ base: 10000, iva: 2100, retencion: 1500, total: 10600 })
    expect(l.porGrupo.map((g) => [g.grupo, g.base])).toEqual([['13', 4000], ['14', 6000]])
    expect(l.computable).toBe(10000)
    expect(numeroConParte(l.anotaciones[1])).toBe('GRP-1 (2/2)')
    expect(filasExcel(l, [ACT])[0][2]).toBe('GRP-1 (1/2)')
  })
  it('con una sola línea, la factura entera, como siempre', () => {
    const l = armarLibro({ tipo: 'gastos', facturas: [fac], otros: [], puestos: new Map([['r1', { grupo: '14', actividadId: null, quien: null, lineas: [linea('14', 10000, 2100, 1500)] }]]), actividades: [ACT], reglas, grupos: GG })
    expect(l.anotaciones.map((a) => [a.id, a.grupo, a.total, a.parte])).toEqual([['r1', '14', 10600, undefined]])
    expect(repartida({ grupo: '14', actividadId: null, quien: null, lineas: [linea('14', 10000, 2100, 1500)] })).toBe(false)
  })
  it('un abono de compra (en negativo) guarda sus líneas en positivo: van con el signo de la factura', () => {
    const abono = { ...fac, base: -10000, iva: -2100, retencion: -1500, total: -10600 }
    expect(partesDeFactura(abono, lineas).map((x) => [x.base, x.iva, x.retencion, x.total])).toEqual([[-6000, -1260, -900, -6360], [-4000, -840, -600, -4240]])
  })
  it('ABO1 · un abono leído del PDF guarda sus líneas en negativo, como la factura: siguen en negativo', () => {
    const abono = { ...fac, base: -10000, iva: -2100, retencion: -1500, total: -10600 }
    const enNegativo = lineas.map((l) => ({ ...l, base: -l.base, iva: -l.iva, recargo: -l.recargo, retencion: -l.retencion }))
    expect(partesDeFactura(abono, enNegativo).map((x) => [x.base, x.iva, x.retencion, x.total])).toEqual([[-6000, -1260, -900, -6360], [-4000, -840, -600, -4240]])
  })
  it('la última línea se queda con lo que falte hasta el total (los suplidos, un céntimo): la suma es siempre la factura', () => {
    const conSuplidos = { ...fac, total: 10650 }
    const xs = partesDeFactura(conSuplidos, lineas)
    expect(xs.map((x) => x.total)).toEqual([6360, 4290])
    expect(xs.reduce((s, x) => s + x.total, 0)).toBe(10650)
  })
  it('un grupo que no computa (29, bien de inversión) no entra en la casilla 02, aunque vaya en la misma factura', () => {
    const l = armarLibro({ tipo: 'gastos', facturas: [fac], otros: [], puestos: new Map([['r1', { grupo: '14', actividadId: null, quien: null, lineas: [linea('14', 6000, 1260, 900), linea('29', 4000, 840, 600)] }]]), actividades: [ACT], reglas, grupos: GG })
    expect(l.computable).toBe(6000)
    expect(l.totales.total).toBe(10600)
  })
})

describe('ABO1 · un abono de compra resta, venga como venga guardado', () => {
  it('traído de ERP10 (en positivo) y leído del PDF (en negativo): los dos, en negativo', () => {
    expect(conSignoDeAbono(true, 1751)).toBe(-1751)
    expect(conSignoDeAbono(true, -1751)).toBe(-1751)
    expect(conSignoDeAbono(true, 0)).toBe(-0)
  })
  it('una factura, con su signo (una en negativo sigue en negativo)', () => {
    expect(conSignoDeAbono(false, 1751)).toBe(1751)
    expect(conSignoDeAbono(false, -605)).toBe(-605)
  })
})

describe('CUA1 · los suplidos cuentan en la 01 del 130, como en ERP10 (Julio, 18/12)', () => {
  const reglas = { porSerie: { '*': '01' }, actividadPorDefecto: ACT }
  // Inventada: base 400,00, I.V.A. 84,00 y 100,00 de suplidos (el total de la factura los lleva; la base y el I.V.A., no).
  const conSuplido: FacturaParaLibro = { ...f('sup-1', '1', 900, 40000), suplido: 10000, total: 40000 + 8400 + 10000 }
  const sin = f('sup-2', '1', 901, 20000)
  const puestos = new Map([conSuplido, sin].map((x) => [x.id, { grupo: '01', actividadId: null, quien: null }]))
  it('la base y el I.V.A. del libro no cambian; lo computable para el 130 lleva los suplidos', () => {
    const l = armarLibro({ tipo: 'ingresos', facturas: [conSuplido, sin], otros: [], puestos, actividades: [ACT], reglas, grupos: GI })
    expect(l.totales).toMatchObject({ n: 2, base: 60000, iva: 8400 + 4200 })
    expect(l.porGrupo[0]).toMatchObject({ grupo: '01', base: 60000, suplido: 10000 })
    expect(l.computable).toBe(70000)
  })
  it('repartida en dos grupos, los suplidos cuentan una sola vez', () => {
    const p = new Map([[conSuplido.id, { grupo: '01', actividadId: null, quien: null, lineas: [{ grupo: '01', concepto: null, base: 30000 }, { grupo: '07', concepto: null, base: 10000 }] as LineaGuardada[] }]])
    const l = armarLibro({ tipo: 'ingresos', facturas: [conSuplido], otros: [], puestos: p, actividades: [ACT], reglas, grupos: GI })
    expect(l.anotaciones).toHaveLength(2)
    expect(l.computable).toBe(40000 + 10000)
  })
  it('en el libro de gastos no hay suplidos', () => {
    const l = armarLibro({ tipo: 'gastos', facturas: [conSuplido], otros: [], puestos, actividades: [ACT], reglas: { porSerie: {}, actividadPorDefecto: ACT }, grupos: [{ codigo: '01', descripcion: 'COMPRAS', tipoOficial: 'Compras', casilla130: '02', noComputa: false }] })
    expect(l.computable).toBe(40000)
  })
})
