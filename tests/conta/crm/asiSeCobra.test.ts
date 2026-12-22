// CB1 · El modelo puro de «Así se le cobra»: el mes del ciclo, la frase y el chip. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { chipEstado, cuentaTapada, frase, mesDelCiclo, nombreDelMes, type FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

const base: FichaCobro = {
  party_id: 'p1', nombre: 'Beto Inventado Pérez', nif: '00000002Z', tipo: null, tipo_dicho: null, cuotas: 1, mes_cent: 12100, correo: null, retencion: null,
  emite: 'Autónoma de Prueba', dia_cargo: 4,
  pagador: { gc_cliente_id: 'CU1', nombre: 'Brisa Inventada SL', nif: 'B00000003', party_id: 'p2', correo: 'brisa@ejemplo.invalid', mandato: 'active', cuenta_final: '12', banco: null },
  nota: { lineas: [], base_cent: 10000, iva_cent: 2100, ret_cent: 0, total_cent: 12100 }, frenan: 1, avisos: 0, estado: 'frena',
  comprobaciones: [{ orden: 3, clave: 'factura_a_quien_paga', nivel: 'frena', ok: false, titulo: 'Se factura a quien paga', detalle: 'x', arreglo: 'y' }],
}

describe('mesDelCiclo', () => {
  it('después del día 4 es el mes siguiente; hasta el 4, el en curso', () => {
    expect(mesDelCiclo('2026-12-19')).toBe('2027-01')
    expect(mesDelCiclo('2027-01-04')).toBe('2027-01')
    expect(mesDelCiclo('2027-01-05')).toBe('2027-02')
    expect(mesDelCiclo('2026-03-01')).toBe('2026-03')
  })
  it('nombra el mes', () => expect(nombreDelMes('2027-01')).toBe('enero de 2027'))
})

describe('la frase', () => {
  it('dice quién carga, a quién, la cuenta y que no es quien paga', () => {
    const t = frase(base)
    expect(t).toContain('Autónoma de Prueba carga 121,00 € en la cuenta ES·· ···· 12 de Brisa Inventada SL, con mandato firmado')
    expect(t).toContain('La factura va a nombre de Beto Inventado Pérez, sin decir, que no es quien paga, y no tiene correo al que llegar.')
  })
  it('sin pagador lo dice, sin inventar cuenta', () => {
    expect(frase({ ...base, pagador: null, correo: 'a@ejemplo.invalid' })).toContain('no hay un pagador de GoCardless')
  })
  it('la cuenta solo enseña el final', () => { expect(cuentaTapada('12')).toBe('ES·· ···· 12'); expect(cuentaTapada(null)).toBeNull() })
})

describe('el chip', () => {
  it('rojo con lo que frena, ámbar con avisos, verde si todo está bien', () => {
    expect(chipEstado(base, '2027-01')).toEqual({ texto: '1 cosa frena enero', tono: 'rojo' })
    expect(chipEstado({ ...base, frenan: 3 }, '2027-01').texto).toBe('3 cosas frenan enero')
    expect(chipEstado({ ...base, frenan: 0, avisos: 2 }, '2027-01')).toEqual({ texto: '2 avisos', tono: 'ambar' })
    expect(chipEstado({ ...base, frenan: 0, avisos: 0 }, '2027-01')).toEqual({ texto: 'Listo para enero', tono: 'verde' })
  })
})
