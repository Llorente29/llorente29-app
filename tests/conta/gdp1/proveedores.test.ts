// tests/conta/gdp1/proveedores.test.ts
//
// GDP1 · Remitentes de proveedores del despacho. Direcciones inventadas.
import { describe, expect, it } from 'vitest'
import { consultaGmail, empresaPorContenido, normalizarPatron, patronCoincide, reglaDe } from '../../../supabase/functions/_shared/drive/proveedores'

describe('GDP1 · remitentes de proveedores', () => {
  it('normaliza lo que escribe una persona y rechaza lo que no es una dirección', () => {
    expect(normalizarPatron('  Facturas@Proveedor-Ejemplo.ES ')).toBe('facturas@proveedor-ejemplo.es')
    expect(normalizarPatron('Proveedor <Cobros@ejemplo.com>')).toBe('cobros@ejemplo.com')
    expect(normalizarPatron('@Ejemplo.com')).toBe('@ejemplo.com')
    for (const mal of ['', 'ejemplo.com', '@', 'a@b', '*@x.es', null, undefined]) expect(normalizarPatron(mal as string)).toBeNull()
  })
  it('un dominio vale para sus subdominios pero no para otro que solo lo contiene', () => {
    expect(patronCoincide('@ejemplo.com', 'a@ejemplo.com')).toBe(true)
    expect(patronCoincide('@ejemplo.com', 'a@avisos.ejemplo.com')).toBe(true)
    expect(patronCoincide('@ejemplo.com', 'a@noejemplo.com')).toBe(false)
    expect(patronCoincide('a@ejemplo.com', 'A@Ejemplo.com')).toBe(true)
    expect(patronCoincide('a@ejemplo.com', 'b@ejemplo.com')).toBe(false)
    expect(patronCoincide('a@ejemplo.com', null)).toBe(false)
  })
  it('gana la dirección concreta al dominio, y cada empresa recibe lo suyo', () => {
    const reglas = [{ patron: '@ejemplo.com', empresa: 'QBO' }, { patron: 'anny@ejemplo.com', empresa: 'Anny' }]
    expect(reglaDe(reglas, 'anny@ejemplo.com')?.empresa).toBe('Anny')
    expect(reglaDe(reglas, 'otro@ejemplo.com')?.empresa).toBe('QBO')
    expect(reglaDe(reglas, 'x@distinto.es')).toBeNull()
  })
  it('la búsqueda de Gmail lleva el día y los remitentes sin repetir', () => {
    expect(consultaGmail(['@a.com', 'b@c.es', '@a.com'], '2026-10-01')).toBe('has:attachment from:(a.com OR b@c.es) after:2026/10/01')
  })
  it('un remitente común (GoCardless) se reparte por el NIF o el nombre, y si no está claro no se adivina', () => {
    const qbo = { company_id: 'qbo', nif: 'B12345674', nombres: ['Despacho Ejemplo Uno SL', null] }
    const anny = { company_id: 'anny', nif: '12345678Z', nombres: ['Ana Ejemplo Dos', 'Anny'] }
    expect(empresaPorContenido([qbo], 'sin nada')).toBe('qbo')
    expect(empresaPorContenido([qbo, anny], 'Factura a B-12345674 por comisiones')).toBe('qbo')
    expect(empresaPorContenido([qbo, anny], 'Cliente: ANA EJEMPLO DOS, NIF 12345678Z')).toBe('anny')
    expect(empresaPorContenido([qbo, anny], 'Factura para Despacho Ejemplo Uno, S.L.')).toBe('qbo')
    expect(empresaPorContenido([qbo, anny], 'Tu factura de comisiones de diciembre')).toBeNull()
    expect(empresaPorContenido([qbo, anny], 'B12345674 y 12345678Z en el mismo correo')).toBeNull()
    expect(empresaPorContenido([qbo, anny], 'Anny')).toBeNull() // nombre corto: no basta
  })
})
