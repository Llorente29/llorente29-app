// tests/unit/modules/conta/d3recibidas/dondeEnElPdf.test.ts
//
// D3 · El emparejado valor ↔ texto del PDF (dondeEnElPdf): cada casilla leída encuentra su sitio en la capa de texto del
// PDF, normalizado (fechas, importes, NIF, nº de factura, nombre), sin falsos amigos; y un PDF sin texto no marca nada.

import { describe, expect, it } from 'vitest'
import { dondeEnElPdf, flujoDe, valoresDe, type CampoLeido, type PaginaTexto, type TrozoTexto } from '@/modules/conta/piel/recibidas/dondeEnElPdf'

/** Una página de 600 × 800 con una línea por trozo (o varios trozos en la misma línea, si llevan la misma y). */
const z = (str: string, x: number, y: number, alto = 10): TrozoTexto => ({ str, x, y, ancho: str.length * alto * 0.5, alto })
const pagina = (...trozos: TrozoTexto[]): PaginaTexto => ({ ancho: 600, alto: 800, trozos })
const claves = (p: PaginaTexto, c: CampoLeido) => dondeEnElPdf([p], [c])
const campo = (clave: string, clase: CampoLeido['clase'], ...valores: (string | number)[]): CampoLeido => ({ clave, clase, valores })

const factura = pagina(
  z('SERVICIOS EJEMPLO S.L.', 400, 60), z('NIF: B-00000017', 400, 74),
  z('QBO INTEGRITY S.L.', 400, 140), z('NIF: B00000000', 400, 154),
  z('Factura', 50, 220, 17), z('A-0001', 120, 220, 17),
  z('Fecha de factura', 50, 250), z('07/11/2026', 50, 263), z('Vencimiento', 170, 250), z('07/12/2026', 170, 263),
  z('Servicio mensual', 55, 330), z('1,00', 330, 330), z('21%', 380, 330), z('40,00 €', 500, 330),
  z('Base imponible', 360, 360), z('40,00 €', 500, 360), z('IVA 21%', 360, 375), z('8,40 €', 500, 375),
  z('Total', 360, 394), z('1.048,40 €', 490, 394), z('Cuenta 40000017', 50, 700),
)

describe('D3 · dónde está cada dato en el PDF', () => {
  it('el nº de factura, en su sitio y solo allí', () => {
    const m = claves(factura, campo('numero', 'codigo', 'A-0001'))
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ clave: 'numero', pagina: 0 })
    expect(m[0].x).toBeCloseTo(120 / 600, 3)
    expect(m[0].y).toBeCloseTo(220 / 800, 3)
  })
  it('el NIF con o sin guion, con o sin «ES»; no el del cliente', () => {
    expect(claves(factura, campo('nif', 'nif', 'B00000017'))).toHaveLength(1)
    expect(claves(factura, campo('nif', 'nif', 'ESB00000017'))).toHaveLength(1)
    expect(claves(factura, campo('nif', 'nif', 'B 0000 0017'))).toHaveLength(1)
    // El rectángulo es solo el NIF, no «NIF: » delante.
    const [m] = claves(factura, campo('nif', 'nif', 'B00000017'))
    expect(m.x * 600).toBeGreaterThan(400 + 4 * 5 - 0.1)
  })
  it('la fecha en sus formas, y no la del vencimiento', () => {
    expect(claves(factura, campo('fecha', 'fecha', '2026-11-07'))).toHaveLength(1)
    const otras = (texto: string) => claves(pagina(z(texto, 10, 10)), campo('fecha', 'fecha', '2026-11-07')).length
    expect(otras('7-11-26')).toBe(1)
    expect(otras('07.11.2026')).toBe(1)
    expect(otras('2026-11-07')).toBe(1)
    expect(otras('7 de noviembre de 2026')).toBe(1)
    expect(otras('07 Nov 2026')).toBe(1)
    expect(otras('November 7, 2026')).toBe(1)
    expect(otras('11/07/2026')).toBe(0)
  })
  it('los importes: 1.234,56 · 1234.56 · 1,234.56; y 40 no es 40000017 ni 1.048,40', () => {
    expect(claves(factura, campo('base', 'importe', 40))).toHaveLength(2)   // la línea y la base imponible
    expect(claves(factura, campo('cuota', 'importe', 8.4))).toHaveLength(1)
    expect(claves(factura, campo('total', 'importe', 1048.4))).toHaveLength(1)
    expect(claves(factura, campo('total', 'importe', '1.048,40'))).toHaveLength(1)
    const en = (texto: string, v: number) => claves(pagina(z(texto, 10, 10)), campo('x', 'importe', v)).length
    expect(en('1234.56', 1234.56)).toBe(1)
    expect(en('1,234.56', 1234.56)).toBe(1)
    expect(en('1 234,56', 1234.56)).toBe(0)   // con espacio de miles no se junta (no se adivina)
    expect(en('-40,00', -40)).toBe(1)
    expect(valoresDe('1.234').valores).toEqual([1234, 1.234])
  })
  it('el importe partido en trozos pegados (un PDF que da cada letra suelta) se junta', () => {
    const letras = [...'48,40'].map((c, i) => ({ str: c, x: 100 + i * 5, y: 10, ancho: 5, alto: 10 }))
    expect(flujoDe(pagina(...letras)).t).toBe('48,40')
    expect(claves(pagina(...letras), campo('total', 'importe', 48.4))).toHaveLength(5)   // un rectángulo por letra
  })
  it('el proveedor, sin la forma jurídica y sin acentos ni mayúsculas', () => {
    expect(claves(factura, campo('proveedor', 'texto', 'Servicios Ejemplo, S.L.'))).toHaveLength(1)
    expect(claves(pagina(z('ELÉCTRICA EJEMPLO SAU', 1, 1)), campo('p', 'texto', 'Electrica Ejemplo S.A.U.'))).toHaveLength(1)
    expect(claves(factura, campo('proveedor', 'texto', 'Otra Empresa S.L.'))).toHaveLength(0)
  })
  it('prueba los valores en orden: si el de la ficha no está, el leído', () => {
    expect(claves(factura, campo('proveedor', 'texto', 'Nombre De Su Ficha', 'SERVICIOS EJEMPLO S.L.'))).toHaveLength(1)
  })
  it('un PDF sin texto (escaneado) no marca nada y no rompe', () => {
    expect(dondeEnElPdf([{ ancho: 600, alto: 800, trozos: [] }], [campo('numero', 'codigo', 'A-0001'), campo('total', 'importe', 40)])).toEqual([])
    expect(dondeEnElPdf([], [campo('numero', 'codigo', 'A-0001')])).toEqual([])
  })
  it('valores vacíos o de una letra no buscan nada', () => {
    expect(claves(factura, { clave: 'numero', clase: 'codigo', valores: ['', null, undefined, '1'] })).toEqual([])
  })
})
