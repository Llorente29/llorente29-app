// MON1 · Una factura en otra moneda: la pregunta de los euros, en la ficha de una sociedad y en la de un autónomo. Todo inventado.
import { describe, expect, it } from 'vitest'
import { NO_ESPERA, esperaDeLaBase, faltanEuros, filasDeEspera, grupoDelMotivo } from '@/modules/conta/lib/esperaFactura'
import { comprobacionesDe, type DatosComprobar } from '@/modules/conta/nucleo/recibida/estado'

const MOTIVO = 'Está en dólares (USD), no en euros: la factura pone 20,00 USD; pon lo que se cargó en el banco o en la tarjeta.'
const sin = { cuenta: null, hayProveedor: true }

describe('MON1 · la pregunta de los euros', () => {
  const e = esperaDeLaBase({ espera: true, solas: true, segura: false, motivo: MOTIVO, iva: null, moneda: { codigo: 'USD', total: 20 } })
  it('se pregunta una vez, con lo que pone el papel, y con su casilla', () => {
    expect(filasDeEspera(e, sin)).toEqual([{ id: 'moneda', tono: 'mira', fuerte: 'Está en dólares.', pideEuros: true, botones: [], texto: 'La factura pone 20,00 USD. ¿Cuánto se cargó en el banco o en la tarjeta?' }])
  })
  it('también donde no se apunta nada solo, y en una moneda sin nombre', () => {
    const f = filasDeEspera({ ...e, solas: false, moneda: { codigo: 'SEK', total: null } }, sin)
    expect(f.map((x) => x.id)).toEqual(['moneda', 'motivo'])
    expect(f[0]).toMatchObject({ fuerte: 'Está en SEK.', texto: '¿Cuánto se cargó en el banco o en la tarjeta?' })
  })
  it('sin los euros no se contabiliza; en euros, nada cambia', () => {
    expect(faltanEuros(e)).toBe('Está en dólares: pon antes lo que se cargó en euros, en la franja ámbar.')
    expect(faltanEuros({ ...NO_ESPERA, espera: true })).toBeNull()
    expect(faltanEuros(null)).toBeNull()
    expect(esperaDeLaBase({ espera: true, motivo: 'x' }).moneda).toBeNull()
  })
  it('en «Por revisar» tienen su grupo', () => { expect(grupoDelMotivo(MOTIVO)).toBe('moneda') })
})

describe('MON1 · la comprobación del total', () => {
  const d: DatosComprobar = { aMano: false, duplicada: null, noRepetida: false, fecha: '', calendario: null, numero: '', hayFicha: false, nifFicha: null, nifLeido: null, total: 18.59, totalDocumento: 20, avisos: [],
    lectura: [{ id: 'moneda', ok: false, grave: false, texto: 'Está en dólares (USD), no en euros.' }] }
  const suma = (x: Partial<DatosComprobar>) => comprobacionesDe({ ...d, ...x }).filter((c) => c.id === 'suma' || c.id === 'lectura-moneda')
  it('no compara euros con dólares, y lo dice una vez', () => {
    expect(suma({ moneda: { codigo: 'USD', total: 20, euros_en: null, euros_por: null } })).toEqual([{ id: 'suma', tono: 'rojo', texto: '20,00 USD: faltan los euros' }])
    expect(suma({ moneda: { codigo: 'USD', total: 20, euros_en: '2026-12-28T20:00:00Z', euros_por: 'Persona Inventada' } })).toEqual([{ id: 'suma', tono: 'bien', texto: '20,00 USD en la factura, en euros lo que se cargó' }])
  })
  it('en euros, como siempre', () => { expect(suma({})).toEqual([{ id: 'suma', tono: 'ambar', texto: 'Base + IVA = 18,59, y la factura dice 20,00' }]) })
})
