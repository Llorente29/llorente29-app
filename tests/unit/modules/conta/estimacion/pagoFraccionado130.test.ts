// tests/unit/modules/conta/estimacion/pagoFraccionado130.test.ts
//
// P27 · El porcentaje del 130 (20/19) y su exoneración desde 2027 (RDL 43/2026), encendidos con la convalidación en el BOE (BOE-A-2026-27040).
import { describe, expect, it } from 'vitest'
import { RDL_43_2026_CONVALIDADO, cifraAnual, ejercicioDeReferencia, exoneracion130, porcentaje130 } from '@/modules/conta/estimacion/pagoFraccionado130'
import { calcular130, type Entrada130 } from '@/modules/conta/estimacion/modelo130'

const ON = true
const bajo = { cifraNegocios: 6000000, cuotaDiferencial: -50000, pagosFraccionados: 0 }

describe('encendido: RDL 43/2026 convalidado, BOE-A-2026-27040 del 24/12/2026', () => {
  it('el interruptor está encendido', () => expect(RDL_43_2026_CONVALIDADO).toBe(true))
  it('sin decir nada, 2027 va al 19 % y con exoneración; 2026 no se mueve', () => {
    expect(porcentaje130(2027, bajo).porcentaje).toBe(19)
    expect(exoneracion130(2027, bajo).exento).toBe(true)
    expect(porcentaje130(2026, bajo).porcentaje).toBe(20)
    expect(exoneracion130(2026, bajo).exento).toBe(false)
  })
  it('con la llave apagada, 2027 da el 20 % y nadie queda exonerado', () => {
    expect(porcentaje130(2027, bajo, false).porcentaje).toBe(20)
    expect(exoneracion130(2027, bajo, {}, false).exento).toBe(false)
  })
})

describe('porcentaje del 130 (art. 109.2 RIRPF)', () => {
  it('antes de 2027, 20 % aunque esté convalidado', () => expect(porcentaje130(2026, bajo, ON).porcentaje).toBe(20))
  it('período de referencia: la Renta de dos años antes', () => expect(ejercicioDeReferencia(2027)).toBe(2025))
  it('menos de 250.000 €: 19 %', () => expect(porcentaje130(2027, { cifraNegocios: 24999999 }, ON)).toMatchObject({ porcentaje: 19, sinDatos: false }))
  it('250.000 € justos: 20 %', () => expect(porcentaje130(2027, { cifraNegocios: 25000000 }, ON).porcentaje).toBe(20))
  it('sin actividad en el período de referencia: 19 %', () => expect(porcentaje130(2027, { cifraNegocios: null, sinActividad: true }, ON).porcentaje).toBe(19))
  it('sin la cifra: 20 % y avisa', () => expect(porcentaje130(2027, null, ON)).toMatchObject({ porcentaje: 20, sinDatos: true }))
  it('empezó a mitad de año: se eleva al año', () => {
    expect(cifraAnual({ cifraNegocios: 15000000, diasActividad: 146 })).toBe(37500000)
    expect(porcentaje130(2027, { cifraNegocios: 15000000, diasActividad: 146 }, ON).porcentaje).toBe(20)
  })
})

describe('exoneración del 130 (art. 101.11 LIRPF)', () => {
  it('menos de 85.000 € y Renta a devolver más que lo pagado: exento', () => expect(exoneracion130(2027, { ...bajo, pagosFraccionados: 40000 }, {}, ON).exento).toBe(true))
  it('devolución igual a lo pagado: exento', () => expect(exoneracion130(2027, { ...bajo, pagosFraccionados: 50000 }, {}, ON).exento).toBe(true))
  it('devolvió menos que lo pagado: presenta', () => expect(exoneracion130(2027, { ...bajo, pagosFraccionados: 50001 }, {}, ON).exento).toBe(false))
  it('Renta a pagar: presenta', () => expect(exoneracion130(2027, { ...bajo, cuotaDiferencial: 100 }, {}, ON).exento).toBe(false))
  it('85.000 € justos: presenta', () => expect(exoneracion130(2027, { ...bajo, cifraNegocios: 8500000 }, {}, ON).exento).toBe(false))
  it('agrícola: presenta', () => expect(exoneracion130(2027, bajo, { agricola: true }, ON).exento).toBe(false))
  it('falta la Renta: no se sabe', () => expect(exoneracion130(2027, { cifraNegocios: 6000000 }, {}, ON).exento).toBeNull())
})

describe('el 130 con el 19 %', () => {
  const e: Entrada130 = { regimen: 'directa_normal', trimestre: 1, ingresosComputables: 1000000, retenciones: 0, gastosComputables: 0, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: null }
  it('sin poner, 20 %', () => expect(calcular130(e).casillas['04']).toBe(200000))
  it('con 19, la 04 es el 19 % de la 03', () => {
    const r = calcular130({ ...e, porcentajePago: 19 })
    expect(r.casillas['04']).toBe(190000)
    expect(r.desglose.porcentajePago).toBe(19)
  })
})
