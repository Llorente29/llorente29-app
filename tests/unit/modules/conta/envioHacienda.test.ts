// tests/unit/modules/conta/envioHacienda.test.ts
//
// El envío directo a Hacienda, antes de mandarlo: por qué no se puede y qué se enseña. Datos inventados.

import { certificadoParaPresentar, datosDelEnvio, porQueNoConecta, porQueNoEnvia } from '@/modules/conta/impuestos/envio'
import { faltaDomiciliar, faltanPresentados, pagoDelEnvio, plazoFraccionado } from '@/modules/conta/estimacion/envioFraccionado'
import { domiciliadoEn } from '@/modules/conta/impuestos/retencionesFichero'
import type { CertificadosVer } from '@/modules/conta/impuestos/certificados'
import type { Puerta } from '@/modules/conta/impuestos/declaracion'

const CERRADA: Puerta = { abierta: false, entorno: 'cerrada', mensaje: 'La conexión con Hacienda no está abierta.', modelos: null }
const SOLO_111: Puerta = { abierta: true, entorno: 'produccion', mensaje: '', modelos: ['111'] }
const PRUEBAS: Puerta = { abierta: true, entorno: 'pruebas', mensaje: 'Es una prueba.', modelos: null }
const CERT = { id: 'c', nombre: 'Certificado inventado' }
const certificados = (o: Partial<CertificadosVer['certificados'][number]> = {}) => ({
  presentador: { certificado: 'c' }, certificados: [{ id: 'c', titular: 'Certificado inventado', caduca: '2028-01-01', estado: 'active', ...o }],
}) as unknown as CertificadosVer

describe('Presentar el 130, el 131 y el 390', () => {
  const a = { modelo: '130', puerta: PRUEBAS, aPagar: false, domiciliado: null, certificado: CERT, sinMirar: 0 }
  it('lo que le falta a cada uno se dice después de la puerta', () => {
    expect(porQueNoEnvia({ ...a, falta: 'Faltan los 130 anteriores.' })).toBe('Faltan los 130 anteriores.')
    expect(porQueNoEnvia({ ...a, puerta: CERRADA, falta: 'Faltan los 130 anteriores.' })).toBe('La conexión con Hacienda no está abierta.')
    expect(porQueNoEnvia({ ...a, falta: null })).toBeNull()
  })
  it('el plazo del 4T de 2026 acaba el 1 de febrero (el 30 de enero es sábado); los demás, el 20 o el lunes', () => {
    expect(plazoFraccionado(2026, 4)).toBe('del 1 de enero al 1 de febrero de 2027')
    expect(plazoFraccionado(2026, 1)).toBe('del 1 al 20 de abril de 2026')
    expect(plazoFraccionado(2025, 3)).toBe('del 1 al 20 de octubre de 2025')
    expect(plazoFraccionado(2024, 3)).toBe('del 1 al 21 de octubre de 2024')
  })
  it('un trimestre anterior a empezar la actividad no falta', () => {
    expect(faltanPresentados([1, 2, 3], 2026, ['2026-05-04'])).toEqual([2, 3])
    expect(faltanPresentados([1, 2], 2026, ['2026-04-01'])).toEqual([2])
    expect(faltanPresentados([1], 2026, [null])).toEqual([1])
    expect(faltanPresentados([1], 2026, [])).toEqual([1])
  })
  it('a ingresar solo domiciliado; negativo no se paga, y antes de confirmar se enseña con su signo', () => {
    expect(faltaDomiciliar('130', 80000, 'I')).toContain('se presenta domiciliado')
    expect(faltaDomiciliar('130', 80000, 'U')).toBeNull()
    expect(faltaDomiciliar('131', -100, 'B')).toBeNull()
    expect(pagoDelEnvio(80000, 'U', 'ES0000000000000000001234')).toEqual({ resultado: 'to_pay', importe: 800, textoImporte: '800,00 € a ingresar', pago: 'Domiciliado en la cuenta acabada en 1234.' })
    expect(pagoDelEnvio(-5000, 'N', '')).toMatchObject({ resultado: 'zero', pago: 'No hay que pagar nada.' })
    const filas = datosDelEnvio({ empresa: 'X', modelo: '130', ejercicio: 2026, periodo: '4T', ...pagoDelEnvio(-5000, 'N', ''), certificado: 'C' })
    expect(filas[3].valor).toMatch(/50,00 €, negativa: no se paga nada$/)
  })
})

describe('Presentar el 111 y el 115 desde Sumied', () => {
  const a = { modelo: '111' as const, puerta: SOLO_111, aPagar: true, domiciliado: true, certificado: CERT, sinMirar: 0 }
  it('con todo, se puede; con la conexión cerrada o sin ese modelo, no', () => {
    expect(porQueNoEnvia(a)).toBeNull()
    expect(porQueNoEnvia({ ...a, puerta: CERRADA, sinMirar: 2 })).toBe('La conexión con Hacienda no está abierta.')
    expect(porQueNoEnvia({ ...a, modelo: '115' })).toBe('El 115 todavía no se presenta desde Sumied.')
    expect(porQueNoConecta(PRUEBAS, '115')).toBeNull()
    expect(porQueNoConecta(null, '111')).toMatch(/Comprobando/)
  })
  it('sin domiciliar, con avisos o sin certificado, dice qué falta', () => {
    expect(porQueNoEnvia({ ...a, domiciliado: false })).toContain('se presenta domiciliado')
    expect(porQueNoEnvia({ ...a, domiciliado: false, aPagar: false })).toBeNull()
    expect(porQueNoEnvia({ ...a, sinMirar: 1 })).toContain('bueno el aviso')
    expect(porQueNoEnvia({ ...a, certificado: 'Aún no hay certificado.' })).toBe('Aún no hay certificado.')
  })
  it('el certificado: el que presenta la empresa, sin caducar', () => {
    expect(certificadoParaPresentar(certificados(), '2027-01-04')).toEqual(CERT)
    expect(certificadoParaPresentar(certificados({ caduca: '2027-01-04' }), '2027-01-04')).toContain('caducó el')
    expect(certificadoParaPresentar(certificados({ estado: 'removed' }), '2027-01-04')).toContain('Aún no hay certificado')
  })
  it('antes de mandar se enseña empresa, modelo, periodo, importe, pago con su cuenta y certificado', () => {
    const pago = domiciliadoEn({ domiciliado: true, banco: 'b', bancos: [{ id: 'b', nombre: 'Banco de prueba', final: '0000' }] }, '2027-01-20', (x) => `${x.slice(8)}/${x.slice(5, 7)}`)
    const filas = datosDelEnvio({ empresa: 'EMPRESA INVENTADA SL', modelo: '111', ejercicio: 2026, periodo: '4T', resultado: 'to_pay', importe: 150, pago, certificado: CERT.nombre })
    expect(filas.map((x) => x.que)).toEqual(['Empresa', 'Modelo', 'Periodo', 'Importe', 'Pago', 'Certificado'])
    expect(filas[3].valor.replace(/\s/g, ' ')).toMatch(/^150,00 € /)
    expect(filas[4].valor).toBe('Domiciliado en Banco de prueba, cuenta ···· 0000. Hacienda lo carga el 20/01.')
  })
})
