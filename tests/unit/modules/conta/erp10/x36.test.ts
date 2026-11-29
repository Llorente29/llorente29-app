// tests/unit/modules/conta/erp10/x36.test.ts
//
// X36 · Lo que dice «Salida a ERP10» de la contabilidad de noviembre de QBO que sube desde Sumied: la línea de arriba
// (cuadra o no con la relación de cobros y facturas, y por qué) y los cobros por el banco y con tarjeta. Los asientos
// de verdad los arma la base: su prueba es supabase/staging/sql/20261129_x36_sumied_a_erp10_prueba.sql.
import { describe, expect, it } from 'vitest'
import { aDelMesX36, cobrosEnOrden, comoEstaCobro, lineaDelMes, queEsCobro, resumenCobros } from '@/modules/conta/erp10/x36'

const lo = { asientos: 7, importe: 587.45, facturas: 2, total_facturas: 219.4, cobros: 4, total_cobros: 249.65, total_facturas_de_antes: 30.25, pendientes: 0, importe_pendientes: 0 }
const base = { antes_de_noviembre: false, factura_sumied: true, hay_relacion: true, cuadra: true, lo_del_mes: lo, por_preparar: 0, filas: [],
  relacion: { facturas: 2, total_facturas: 219.4, total_cobros: 249.65 } }

describe('X36 · la línea de arriba', () => {
  it('cuadra: «Noviembre: N asientos, X €, cuadra con la relación de cobros y facturas»', () => {
    expect(lineaDelMes(aDelMesX36(base), 'noviembre')).toEqual({ tono: 'bien', resolver: false, texto: 'Noviembre: 7 asientos, 587,45 €, cuadra con la relación de cobros y facturas.' })
  })
  it('sin relación (hoy no está en main): lo dice y que no sale nada del mes', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, hay_relacion: false, cuadra: false, relacion: null }), 'noviembre')
    expect(l?.tono).toBe('ambar')
    expect(l?.texto).toBe('Noviembre: 7 asientos, 587,45 €. Todavía no hay relación de cobros y facturas: hasta que la haya y cuadre, no sale nada de noviembre.')
  })
  it('con cobros sin resolver: no sale nada, con cuántos y cuánto, y el enlace para resolverlos', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 3, importe_pendientes: 45 } }), 'noviembre')
    expect(l).toEqual({ tono: 'ambar', resolver: true,
      texto: 'Noviembre: 7 asientos, 587,45 €. No sale nada de noviembre a ERP10: quedan 3 cobros sin resolver (45,00 €). Di de quién es cada uno.' })
    expect(lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, pendientes: 1, importe_pendientes: 10 } }), 'noviembre')?.texto).toContain('queda 1 cobro sin resolver (10,00 €)')
  })
  it('no cuadra: dice por qué, con sus números (un céntimo también)', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, relacion: { facturas: 2, total_facturas: 219.4, total_cobros: 249.64 } }), 'noviembre')
    expect(l?.texto).toContain('No cuadra con la relación de cobros y facturas: la relación dice 249,64 € cobrados y aquí hay 249,65 €.')
    expect(l?.texto).toContain('Hasta que cuadre, no sale nada de noviembre.')
    expect(l?.resolver).toBe(false)
  })
  it('lo cobrado tiene que ser lo facturado (las nuevas y las de antes)', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, cuadra: false, lo_del_mes: { ...lo, total_cobros: 249.6 }, relacion: { facturas: 2, total_facturas: 219.4, total_cobros: 249.6 } }), 'noviembre')
    expect(l?.texto).toContain('lo cobrado (249,60 €) no es lo facturado (249,65 €)')
  })
  it('un mes que factura Cegid: de Sumied no se sube ninguna factura', () => {
    const l = lineaDelMes(aDelMesX36({ ...base, factura_sumied: false, cuadra: false, lo_del_mes: { ...lo, asientos: 3, importe: 120, facturas: 0, total_facturas: 0 } }), 'diciembre')
    expect(l?.texto).toBe('Diciembre: 3 asientos, 120,00 €. Las facturas de diciembre las hizo Cegid: de Sumied no se sube ninguna.')
  })
  it('antes de noviembre de 2026 no dice nada (la verdad es ERP10), ni en un mes sin nada', () => {
    expect(lineaDelMes(aDelMesX36({ antes_de_noviembre: true }), 'octubre')).toBeNull()
    expect(lineaDelMes(aDelMesX36({ ...base, factura_sumied: false, lo_del_mes: { ...lo, asientos: 0, importe: 0 } }), 'diciembre')).toBeNull()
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
