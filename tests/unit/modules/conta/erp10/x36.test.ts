// tests/unit/modules/conta/erp10/x36.test.ts
//
// X36 · Lo que dice «Salida a ERP10» de la contabilidad de noviembre de QBO que sube desde Sumied: la línea de arriba
// (cuadra o no con la relación de cobros y facturas, y por qué) y los cobros por el banco y con tarjeta. Los asientos
// de verdad los arma la base: sus pruebas son supabase/staging/sql/20261129_x36_sumied_a_erp10_prueba.sql y (2005, con la
// relación de verdad) supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql.
import { describe, expect, it } from 'vitest'
import { aDelMesX36, cobrosEnOrden, comoEstaCobro, emitidasQueParanElMes, lineaDelMes, queEsCobro, resumenCobros, seriesQueNoCuadran } from '@/modules/conta/erp10/x36'

// Lo de la prueba de staging de la 2005: X36 (2), 3 (1) y S (1); 1.336,75 € cobrados, el suplido recibido incluido.
const porSerie = { X36: { n: 2, cent: 21940 }, 3: { n: 1, cent: 1210 }, S: { n: 1, cent: 2500 } }
const lo = { asientos: 13, importe: 1825.15, facturas: 4, total_facturas: 256.5, cobros: 9, total_cobros: 1336.75, total_facturas_de_antes: 80.25, pendientes: 0, importe_pendientes: 0,
  facturas_con_pdf: 4, sin_pdf: [], suplidos: 1, total_suplidos: 1000, por_serie: porSerie, cobros_cent: 133675 }
const rel = { facturas: 4, total_facturas: 256.5, total_cobros: 1336.75, por_emitir: 0, por_serie: porSerie, cobrado_cent: 133675, pendiente_cent: 0, cuadra: true }
const base = { antes_de_noviembre: false, factura_sumied: true, hay_relacion: true, cuadra: true, lo_del_mes: lo, por_preparar: 0, filas: [], relacion: rel }

describe('X36 · la línea de arriba', () => {
  it('cuadra: «Noviembre: N asientos, X €, cuadra con la relación de cobros y facturas · N con su PDF»', () => {
    expect(lineaDelMes(aDelMesX36(base), 'noviembre')).toEqual({ tono: 'bien', resolver: false,
      texto: 'Noviembre: 13 asientos, 1.825,15 €, cuadra con la relación de cobros y facturas · 4 con su PDF.' })
  })
  it('sin relación: lo dice y que no sale nada del mes', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, hay_relacion: false, cuadra: false, relacion: null }), 'noviembre')
    expect(l?.tono).toBe('ambar')
    expect(l?.texto).toBe('Noviembre: 13 asientos, 1.825,15 €. Todavía no hay relación de cobros y facturas: hasta que la haya y cuadre, no sale nada de noviembre.')
  })
  it('con cobros sin resolver: no sale nada, con cuántos y cuánto, y el enlace para resolverlos', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 2, importe_pendientes: 35 } }), 'noviembre')
    expect(l).toEqual({ tono: 'ambar', resolver: true,
      texto: 'Noviembre: 13 asientos, 1.825,15 €. No sale nada de noviembre a ERP10: quedan 2 cobros sin resolver (35,00 €). Di de quién es cada uno.' })
    expect(lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 1, importe_pendientes: 10 } }), 'noviembre')?.texto).toContain('queda 1 cobro sin resolver (10,00 €)')
  })
  it('una factura sin su PDF: no sale nada del mes y dice cuál (Julio, 30/11)', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, facturas_con_pdf: 3, sin_pdf: ['2026/1/2900'] } }), 'noviembre')
    expect(l?.texto).toBe('Noviembre: 13 asientos, 1.825,15 €. No cuadra con la relación de cobros y facturas: a la factura 2026/1/2900 le falta su PDF. Hasta que cuadre, no sale nada de noviembre.')
    const dos = lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, facturas_con_pdf: 2, sin_pdf: ['2026/1/2900', '2026/S/4'] } }), 'noviembre')
    expect(dos?.texto).toContain('a 2 facturas les falta su PDF (2026/1/2900, 2026/S/4)')
  })
  it('no cuadra por un céntimo: lo dice con los dos números', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, relacion: { ...rel, cobrado_cent: 133674 } }), 'noviembre')
    expect(l?.texto).toContain('No cuadra con la relación de cobros y facturas: la relación dice 1.336,74 € cobrados y aquí hay 1.336,75 €.')
    expect(l?.texto).toContain('Hasta que cuadre, no sale nada de noviembre.')
    expect(l?.resolver).toBe(false)
  })
  it('cada serie con lo suyo: la 3 (Contasimple), la 4 y la S, cuántas y cuánto', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, relacion: { ...rel, por_serie: { ...porSerie, 3: { n: 0, cent: 0 }, 4: { n: 1, cent: 1210 } } } }), 'noviembre')
    expect(l?.texto).toContain('en la serie 3 la relación dice 0 facturas (0,00 €) y aquí hay 1 (12,10 €)')
    expect(l?.texto).toContain('en la serie 4 la relación dice 1 factura (12,10 €) y aquí hay 0 (0,00 €)')
    expect(seriesQueNoCuadran(porSerie, { ...porSerie, S: { n: 1, cent: 2501 } })).toEqual(['en la serie S (simplificadas) la relación dice 1 factura (25,00 €) y aquí hay 1 (25,01 €)'])
    expect(seriesQueNoCuadran(porSerie, porSerie)).toEqual([])
  })
  it('lo que la relación aún tiene por aplicar o por emitir', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, relacion: { ...rel, pendiente_cent: 3500, por_emitir: 1, cuadra: false } }), 'noviembre')
    expect(l?.texto).toContain('la relación tiene 35,00 € por aplicar; la relación tiene 1 factura por emitir')
  })
  it('un mes que factura Cegid: de Sumied no se sube ninguna factura', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, factura_sumied: false, cuadra: false, lo_del_mes: { ...lo, asientos: 3, importe: 120, facturas: 0, total_facturas: 0 } }), 'diciembre')
    expect(l?.texto).toBe('Diciembre: 3 asientos, 120,00 €. Las facturas de diciembre las hizo Cegid: de Sumied no se sube ninguna.')
  })
  it('antes de noviembre de 2026 no dice nada (la verdad es ERP10), ni en un mes sin nada', () => {
    expect(lineaDelMes(aDelMesX36({ antes_de_noviembre: true }), 'octubre')).toBeNull()
    expect(lineaDelMes(aDelMesX36({ ...base, factura_sumied: false, lo_del_mes: { ...lo, asientos: 0, importe: 0 } }), 'diciembre')).toBeNull()
  })
  it('una respuesta rara de la base no tumba la pantalla', () => {
    const d = aDelMesX36({ ...base, lo_del_mes: { ...lo, sin_pdf: 'x', por_serie: [1] }, relacion: { ...rel, por_serie: null } })
    expect(d.loDelMes.sinPdf).toEqual([])
    expect(d.loDelMes.porSerie).toEqual({})
    expect(d.relacion?.porSerie).toEqual({})
  })
})

describe('X36 · los cobros por el banco y con tarjeta', () => {
  const filas = [
    { clave: 'cobro:mov:1', clase: 'banco', fecha: '2026-11-12', importe: 60.5, nombre: 'Uno', concepto: 'X36/1-Uno', pendiente: [], entry_id: 'e1', estado: 'propuesto' },
    { clave: 'sin_cliente:mov:3', clase: 'sin_cliente', fecha: '2026-11-14', importe: 10, pendiente: ['No se sabe de quién es este cobro: dilo en «Facturas del mes»'] },
    { clave: 'abono:4', clase: 'abono_tpv', fecha: '2026-11-20', importe: 118.4, pendiente: [], nota: 'Este movimiento ya está casado en Bancos: tiene su asiento allí y no se escribe otro.' },
    { clave: 'cobro:tpv:5', clase: 'tarjeta', fecha: '2026-11-19', importe: 98.4, pendiente: [], entry_id: 'e5', estado: 'validado', numero: '4/12' },
    { clave: 'raro', clase: 'otra-cosa', fecha: '2026-11-30', importe: 'x', pendiente: [] },
  ]
  const d = aDelMesX36({ ...base, filas, por_preparar: 2 })
  it('una fila rara no tumba la pantalla', () => {
    expect(d.filas).toHaveLength(5)
    expect(d.filas[4]).toMatchObject({ clase: 'banco', importe: 0 })
  })
  it('lo pendiente arriba (regla 7), después por fecha', () => {
    expect(cobrosEnOrden(d.filas).map((f) => f.clave)).toEqual(['sin_cliente:mov:3', 'cobro:mov:1', 'cobro:tpv:5', 'abono:4', 'raro'])
  })
  it('qué es y cómo está, en palabras de la calle', () => {
    expect(queEsCobro('tarjeta')).toBe('Cobro con tarjeta')
    expect(queEsCobro('factura_de_antes')).toBe('Paga una factura de antes')
    expect(queEsCobro('sin_cliente')).toBe('Cobro sin cliente')
    expect(comoEstaCobro(d.filas[1])).toBe('Pendiente de revisar: No se sabe de quién es este cobro: dilo en «Facturas del mes»')
    expect(comoEstaCobro(d.filas[2])).toMatch(/^Este movimiento ya está casado en Bancos/)
    expect(comoEstaCobro(d.filas[0])).toBe('Por revisar')
    expect(comoEstaCobro(d.filas[3])).toBe('Validado · 4/12')
  })
  it('el resumen de la tarjeta, con lo que falta por preparar', () => {
    expect(resumenCobros(d, 'noviembre')).toEqual({ fuerte: 'Cobros por el banco y con tarjeta de noviembre · 7',
      resto: '4 preparados · 1 en «Pendiente de revisar» · 2 por preparar. Se preparan por revisar: no sale ninguno hasta que se valida.' })
    expect(resumenCobros(aDelMesX36(base), 'noviembre')).toBeNull()
  })
})

// ESP1 (22/12) · Con «facturas al emitir», las facturas salen solas y lo que espera al cuadre son los cobros.
describe('ESP1 · facturas al emitir', () => {
  it('con cobros sin resolver: las facturas salen solas y no sale ningún cobro, con cuántos y cuánto', () => {
    const d = aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 45, importe_pendientes: 5896.25 } })
    expect(lineaDelMes(d, 'diciembre', true)).toEqual({ tono: 'ambar', resolver: true,
      texto: 'Diciembre: 13 asientos, 1.825,15 €. Las facturas salen solas a ERP10 al emitirse. No sale ningún cobro de diciembre a ERP10: quedan 45 cobros sin resolver (5.896,25 €). Di de quién es cada uno.' })
  })
  it('sin relación o sin cuadrar: tampoco dice que no sale nada', () => {
    const sin = lineaDelMes(aDelMesX36({ ...base, hay_relacion: false, cuadra: false, relacion: null }), 'diciembre', true)
    const mal = lineaDelMes(aDelMesX36({ ...base, cuadra: false, relacion: { ...rel, cobrado_cent: 133674 } }), 'diciembre', true)
    expect(sin?.texto).toContain('hasta que la haya y cuadre, no sale ningún cobro de diciembre.')
    expect(mal?.texto).toContain('Hasta que cuadre, no sale ningún cobro de diciembre.')
    for (const l of [sin, mal]) { expect(l?.texto).toContain('Las facturas salen solas'); expect(l?.texto).not.toContain('no sale nada') }
  })
  it('ESP7 · con «cobros al día», los casados salen solos y solo espera lo que queda por casar', () => {
    const d = aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 45, importe_pendientes: 5896.25 } })
    expect(lineaDelMes(d, 'diciembre', true, true)?.texto).toBe('Diciembre: 13 asientos, 1.825,15 €. Las facturas salen solas a ERP10 al emitirse. Los cobros con su cliente y su factura salen solos cada día. No sale lo que queda por casar de diciembre a ERP10: quedan 45 cobros sin resolver (5.896,25 €). Di de quién es cada uno.')
  })
  it('cuadrado: la línea de siempre', () => {
    expect(lineaDelMes(aDelMesX36(base), 'diciembre', true)).toEqual(lineaDelMes(aDelMesX36(base), 'diciembre'))
  })
  it('una factura que no puede ir no para a las demás; sin el interruptor, sí', () => {
    const malas = [{ clase: 'emitida', numero: '2026/2/38', porque: 'es una rectificativa' }]
    expect(emitidasQueParanElMes({ facturaSumied: true }, malas, true)).toBeNull()
    expect(emitidasQueParanElMes({ facturaSumied: true }, malas)).toContain('2026/2/38')
  })
})
