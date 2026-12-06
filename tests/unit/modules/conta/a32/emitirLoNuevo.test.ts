// tests/unit/modules/conta/a32/emitirLoNuevo.test.ts
//
// A32 (Julio, 06/12) · El emisor de diciembre, lo que decide la pantalla sin base: desde qué mes se emite sin el plan Cegid, con qué
// numeración (lo de diciembre emitido en enero, la de 2026), la fecha de las facturas (la del A20a), lo nuevo del mes (sin lo ya
// facturado) y el botón «Emitir lo nuevo» con cuántas y por cuánto. Datos inventados (T11). Lo que hace la base (segunda factura
// del mismo cliente, un cobro no se factura dos veces, enero, noviembre intacto) lo prueba
// supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql.

import { describe, expect, it } from 'vitest'
import { anioDeNumeracion, DESDE_SIN_CEGID, fechaDeEmision, mesSinCegid, soloLoNuevo, textoEmitirLoNuevo } from '@/modules/conta/gestoria/r23/lote'

const nb = (t: string) => t.replace(/\u00a0/g, ' ')

describe('desde qué mes se emite sin el plan Cegid', () => {
  it('desde diciembre de 2026; noviembre y antes, como estaban', () => {
    expect(DESDE_SIN_CEGID).toBe('2026-12')
    expect(mesSinCegid('2026-10')).toBe(false)
    expect(mesSinCegid('2026-11')).toBe(false)
    expect(mesSinCegid('2026-12')).toBe(true)
    expect(mesSinCegid('2027-01')).toBe(true)
  })
})

describe('la numeración y la fecha de lo de diciembre', () => {
  it('emitido en diciembre: numeración de 2026 y fecha del día', () => {
    expect(anioDeNumeracion('2026-12', '2026-12-10')).toBe(2026)
    expect(fechaDeEmision('2026-12', '2026-12-10')).toBe('2026-12-10')
  })
  it('emitido en enero: numeración de 2026 y fecha 31/12/2026', () => {
    expect(anioDeNumeracion('2026-12', '2027-01-08')).toBe(2026)
    expect(fechaDeEmision('2026-12', '2027-01-08')).toBe('2026-12-31')
  })
  it('noviembre sigue con el año de hoy (la base no lo deja emitir en otro año)', () => {
    expect(anioDeNumeracion('2026-11', '2026-12-04')).toBe(2026)
    expect(anioDeNumeracion('2026-11', '2027-01-02')).toBe(2027)
  })
  it('enero de 2027 emitido en enero: su numeración, la de 2027', () => {
    expect(anioDeNumeracion('2027-01', '2027-01-05')).toBe(2027)
  })
})

describe('lo nuevo del mes', () => {
  const lineas = [{ gcCobroId: 'PM-1', cliente: 901 }, { gcCobroId: 'PM-2', cliente: 901 }, { gcCobroId: 'mov:3', cliente: 902 }]
  it('sin las líneas cuyo cobro ya está en una factura; el mismo cliente puede volver a salir con lo suyo nuevo', () => {
    expect(soloLoNuevo(lineas, new Set(['PM-1']))).toEqual([{ gcCobroId: 'PM-2', cliente: 901 }, { gcCobroId: 'mov:3', cliente: 902 }])
  })
  it('todo facturado: nada nuevo', () => {
    expect(soloLoNuevo(lineas, new Set(['PM-1', 'PM-2', 'mov:3']))).toEqual([])
  })
  it('nada facturado: todo', () => {
    expect(soloLoNuevo(lineas, new Set())).toEqual(lineas)
  })
})

describe('el botón «Emitir lo nuevo»', () => {
  it('dice cuántas facturas y por cuánto', () => {
    expect(nb(textoEmitirLoNuevo(3, 123450))).toBe('Emitir lo nuevo: 3 facturas, 1.234,50 €')
    expect(nb(textoEmitirLoNuevo(1, 6050))).toBe('Emitir lo nuevo: 1 factura, 60,50 €')
  })
})
