// tests/unit/modules/conta/r22/parteSolo.test.ts
//
// QF2b · El parte diario en seco de la emisión sola de QBO,. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { LoteDelMes } from '../../../../../supabase/functions/_shared/factura/loteQbo'
import { parteDelLote } from '../../../../../supabase/functions/_shared/factura/parteSolo'

const lote = (n: number, cent: number, fuera = 0) => ({ lote: { facturas: Array.from({ length: n }, (_, i) => ({ cobros: [`C${i}`], cliente: i, nombre: `Cliente ${i}`, lineas: [], suplidos: [], total_cent: cent / n })),
  fuera: Array.from({ length: fuera }, (_, i) => ({ cliente: 900 + i, nombre: `Fuera ${i}`, total_cent: 1210, porque: 'El IVA de sus líneas no da lo cobrado' })), totalCent: cent } }) as unknown as LoteDelMes
const control = { total: 10, entran: 8, bloqueados: 2, totalCentEntran: 96800, totalCentBloqueados: 2420, porCategoria: {} }
const base = { empresa: 'QBO de prueba', mes: '2027-01', emitir: false, enviar: false, lote: lote(8, 96800, 1), control, trabajoEnMarcha: false, fallos: [] as string[] }

describe('QF2b · parteDelLote', () => {
  it('en seco dice «Habría emitido N, X €; quedan M con su motivo»', () => {
    const p = parteDelLote(base)
    expect(p.habriaN).toBe(8); expect(p.habriaCent).toBe(96800); expect(p.quedanM).toBe(3)
    expect(p.mensaje).toContain('Habría emitido 8 facturas, 968,00 €')
    expect(p.mensaje).toContain('quedan 3 con su motivo')
    expect(p.mensaje).toContain('Fuera 0')
    expect(p.mensaje).toContain('nada a clientes')
  })
  it('con la llave de emitir encendida sigue sin emitir y lo dice', () => {
    const p = parteDelLote({ ...base, emitir: true, enviar: true })
    expect(p.mensaje).toContain('este parte, pedido a mano, solo cuenta')
    expect(p.mensaje).toContain('no este parte')
  })
  it('una emisión en marcha: no hace nada y lo dice', () => {
    const p = parteDelLote({ ...base, trabajoEnMarcha: true, lote: null })
    expect(p.mensaje).toContain('no ha hecho nada hoy')
  })
  it('un fallo de lectura hace el parte no fiable', () => {
    const p = parteDelLote({ ...base, fallos: ['no he podido leer el banco del mes (x)'] })
    expect(p.asunto).toContain('no es fiable')
    expect(p.mensaje).toContain('NO ES FIABLE')
  })
})

describe('QF2b · parteDelLote con los bloqueos de QF1', () => {
  const it1 = (o: 'cobro' | 'prevista', entra: boolean) => ({ clave: 'x', partyId: null, nombre: 'Cliente X', concepto: 'GESTION', totalCent: 6050, origen: o, entra, categoria: null, motivo: 'Falta la dirección', arreglo: null })
  it('suma facturas fuera + cobros reales bloqueados, y los previstos van aparte con su motivo', () => {
    const p = parteDelLote({ ...base, items: [it1('cobro', false), it1('prevista', false), it1('cobro', true)] })
    expect(p.quedanM).toBe(2)
    expect(p.mensaje).toContain('1 cobros, y 1 previstos')
    expect(p.mensaje).toContain('Falta la dirección')
  })
  it('sin cobros apuntados lo dice', () => {
    expect(parteDelLote({ ...base, lote: lote(0, 0) }).mensaje).toContain('Aún no hay cobros del mes apuntados')
  })
})
