// tests/unit/modules/conta/d4a/predefinidosYCopiar.test.ts
//
// D4a · «Predefinidos» y «Copiar» de la barra del asiento con la piel: ponen los apuntes en el asiento nuevo, sin
// inventar (una cuenta que ya no es de apunte se queda vacía; un predefinido sin importe deja la casilla en blanco).

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { apuntesCopiados, apuntesDePredefinido, fraseDePuesto } from '@/modules/conta/nucleo/asiento/asientoGeneralPiel'
import type { Predefinido } from '@/modules/conta/lib/tipoAsiento'

const codigoDe = new Map([['c629', '62900001'], ['c472', '47200000'], ['c410', '41000003']])

describe('D4a · Predefinidos', () => {
  const p: Predefinido = {
    id: 'p1', nombre: 'Alquiler', serie: 1 as Predefinido['serie'], concepto: 'Alquiler del local',
    lineas: [
      { cuentaId: 'c629', lado: 'debit', importe: 1000, concepto: null, localId: 'l1', comun: false },
      { cuentaId: 'c472', lado: 'debit', importe: 210, concepto: 'IVA', localId: null, comun: true },
      { cuentaId: 'c410', lado: 'credit', importe: null, concepto: null, localId: null, comun: false },
      { cuentaId: 'vieja', lado: 'credit', importe: 5, concepto: null, localId: null, comun: false },
    ],
  }
  it('cada apunte con su cuenta, su lado, su importe fijo y su analítica; sin importe, en blanco', () => {
    const r = apuntesDePredefinido(p, codigoDe)
    expect(r.apuntes[0]).toEqual({ cuentaId: 'c629', codigo: '62900001', concepto: 'Alquiler del local', local: 'l1', marca: null, plataforma: null, debe: '1.000,00', haber: '' })
    expect(r.apuntes[1]).toMatchObject({ codigo: '47200000', concepto: 'IVA', local: 'comun', debe: '210,00', haber: '' })
    expect(r.apuntes[2]).toMatchObject({ codigo: '41000003', debe: '', haber: '' })
    expect(r.apuntes[3]).toMatchObject({ cuentaId: null, codigo: '', haber: '5,00' })
    expect(r).toMatchObject({ concepto: 'Alquiler del local', sinCuenta: 1, sinImporte: 1 })
  })
  it('lo dice: lo puesto y lo que falta', () => {
    expect(fraseDePuesto('Puesto el predefinido «Alquiler»', apuntesDePredefinido(p, codigoDe)))
      .toBe('Puesto el predefinido «Alquiler»: 4 apuntes. Te falta un apunte sin cuenta (ya no es de apunte) y un importe por escribir: doble clic en el apunte para completarlo.')
  })
})

describe('D4a · Copiar de otro asiento', () => {
  it('los apuntes tal cual (cuenta, concepto, analítica, importes); la fecha y lo demás son del nuevo', () => {
    const r = apuntesCopiados({ cabecera: { concepto: 'Nóminas' }, lineas: [
      { cuentaId: 'c629', concepto: 'Sueldos', debe: 2350.5, haber: 0, local: 'l1', marca: 'm1', plataforma: null },
      { cuentaId: 'c410', concepto: 'Sueldos', debe: 0, haber: 2350.5, local: null, marca: null, plataforma: null },
    ] }, codigoDe)
    expect(r.apuntes).toEqual([
      { cuentaId: 'c629', codigo: '62900001', concepto: 'Sueldos', local: 'l1', marca: 'm1', plataforma: null, debe: '2.350,50', haber: '' },
      { cuentaId: 'c410', codigo: '41000003', concepto: 'Sueldos', local: null, marca: null, plataforma: null, debe: '', haber: '2.350,50' },
    ])
    expect(fraseDePuesto('Copiado del asiento 1 / 1422', r)).toBe('Copiado del asiento 1 / 1422: 2 apuntes. Revisa la fecha y contabiliza.')
  })
})

describe('D4a · los botones, solo con la piel y en uno nuevo', () => {
  const src = readFileSync(resolve(__dirname, '../../../../../src/modules/conta/nucleo/asiento/AsientoGeneral.tsx'), 'utf8')
  it('ya no están apagados con «aún no está en Sumied»; se encienden en un asiento nuevo', () => {
    expect(src).not.toMatch(/apagado\('Asientos predefinidos'\)|apagado\('Copiar de otro asiento'\)/)
    expect(src).toMatch(/texto="Predefinidos"\s+disabled=\{modo !== 'nuevo'\} onClick=\{\(\) => setEligiendo\('predefinido'\)\}/)
    expect(src).toMatch(/texto="Copiar"\s+disabled=\{modo !== 'nuevo'\} onClick=\{\(\) => setEligiendo\('copiar'\)\}/)
    // Van en la cara de la piel (pintarConPiel), antes de la de hoy.
    expect(src.indexOf("setEligiendo('copiar')")).toBeLessThan(src.indexOf('if (pielNueva) return pintarConPiel()'))
  })
})
