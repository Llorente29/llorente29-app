// tests/unit/modules/conta/erp10/libroSalidaRegistro.test.ts
//
// SAL1 (16/12) · Lo que ya salió a ERP10 del libro de ingresos: el mes repartido (ya en ERP10, ya salida por aquí, por
// salir), lo que ERP10 tiene manda sobre lo apuntado, una salida deshecha vuelve a dejar sus facturas por salir, y una
// factura que cambia después de salir se avisa. Datos inventados (T11): NIF B00000000, «Cliente Inventado».

import { describe, expect, it } from 'vitest'
import {
  aModoSalida, cambiadasTrasSalir, cuandoTxt, filaLibro, fraseSalida, huellaLibro, leerFacturaLibro, libroDelMes, repartoDelMes,
  type FacturaLibro, type LeidaLibro, type SalidaFacturaLibro, type SalidaLibro,
} from '@/modules/conta/erp10/libroIngresos'
import { huellaFila } from '@/modules/conta/erp10/ficheros'

const MODO = aModoSalida({ modo: 'libro_ingresos', actividad: '2', grupos: { '*': '01' } })

let k = 0
function factura(o: Partial<FacturaLibro> = {}): FacturaLibro {
  k++
  return {
    id: `f${k}`, entryId: null, estado: 'emitida', tipo: 'factura', rectifica: false, ejercicio: 2026, serie: '1', numero: 600 + k,
    numeroTexto: `2026/1/${600 + k}`, fecha: '2026-12-01', nif: 'B00000000', nombre: 'Cliente Inventado, S.L.',
    base: 100, iva: 21, recargo: 0, retencion: 15, suplidos: 0, total: 106, pdf: `pdf/f${k}.pdf`,
    lineas: [{ concepto: 'Asesoría inventada', base: 100, ivaPct: 21, cuota: 21, retencionPct: 15 }], ...o,
  }
}
const salida = (o: Partial<SalidaLibro> = {}): SalidaLibro => ({
  id: 's1', mes: '2026-12-01', via: 'excel', fichero: 'libro-de-ingresos.xlsx', facturas: 2, total: 212, creadoPor: 'Julio',
  creadoEn: '2026-12-16T08:12:00Z', retiradaEn: null, retiradaPor: null, retiradaMotivo: null, ...o,
})
const leida = (f: FacturaLibro) => leerFacturaLibro(f, MODO) as LeidaLibro

describe('SAL1 · el mes repartido', () => {
  const [a, b, c, e] = [factura(), factura(), factura(), factura()]
  const vivas: SalidaFacturaLibro[] = [
    { salidaId: 's1', invoiceId: a.id, numero: '2026/1/601', huella: 'x' },
    { salidaId: 's1', invoiceId: b.id, numero: '2026/1/602', huella: 'x' },
  ]

  it('sin nada apuntado ni leído de ERP10, todo está por salir', () => {
    const r = repartoDelMes([a, b, c], [], [], new Set())
    expect(r.porSalir.map((f) => f.id)).toEqual([a.id, b.id, c.id])
    expect(r.salidas).toEqual([])
    expect(r.enErp10).toEqual([])
  })

  it('lo apuntado no vuelve a salir; el Excel lleva solo lo que falta', () => {
    const r = repartoDelMes([a, b, c], [salida()], vivas, new Set())
    expect(r.porSalir.map((f) => f.id)).toEqual([c.id])
    expect(r.salidas.map((x) => [x.factura.id, x.salida.id])).toEqual([[a.id, 's1'], [b.id, 's1']])
    expect(libroDelMes(r.porSalir, MODO).leidas.map((x) => x.numero)).toEqual(['2026/1/603'])
  })

  it('lo que ERP10 ya tiene manda: salida por aquí o hecha en ERP10, no sale', () => {
    // a salió por aquí y ya está en la lectura; e la trajo la lectura sin salir por aquí (la de noviembre de la autónoma).
    const r = repartoDelMes([a, b, c, e], [salida()], vivas, new Set([a.id, e.id]))
    expect(r.enErp10.map((f) => f.id)).toEqual([a.id, e.id])
    expect(r.salidas.map((x) => x.factura.id)).toEqual([b.id])
    expect(r.porSalir.map((f) => f.id)).toEqual([c.id])
  })

  it('una salida deshecha deja sus facturas otra vez por salir', () => {
    const r = repartoDelMes([a, b, c], [salida({ retiradaEn: '2026-12-16T09:00:00Z', retiradaMotivo: 'No se importó' })], vivas, new Set())
    expect(r.porSalir.map((f) => f.id)).toEqual([a.id, b.id, c.id])
    expect(r.salidas).toEqual([])
  })
})

describe('SAL1 · la huella y lo que cambia después de salir', () => {
  it('la huella es la de su fila del Excel', async () => {
    const f = factura()
    expect(await huellaLibro(leida(f), MODO)).toBe(await huellaFila(filaLibro(leida(f), MODO)))
    expect(await huellaLibro(leida(f), MODO)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('igual que salió, nada; con otro importe o sin poder salir ya, se avisa', async () => {
    const igual = factura()
    const otra = factura()
    const rota = factura()
    const vivas: SalidaFacturaLibro[] = await Promise.all([igual, otra, rota].map(async (f) => ({ salidaId: 's1', invoiceId: f.id, numero: f.numeroTexto!, huella: await huellaLibro(leida(f), MODO) })))
    const despues = [
      igual,
      { ...otra, base: 200, iva: 42, retencion: 30, total: 212, lineas: [{ ...otra.lineas[0], base: 200, cuota: 42 }] },
      { ...rota, nif: null },
      factura(), // nunca salió: no cuenta
    ]
    expect(await cambiadasTrasSalir(despues, vivas, MODO)).toEqual([
      { numero: otra.numeroTexto, porque: 'Ha cambiado desde que salió: ERP10 tiene la de antes. Corrígela allí.' },
      { numero: rota.numeroTexto, porque: expect.stringContaining('Ha cambiado desde que salió y ya no podría salir: Al cliente le falta el NIF') },
    ])
  })
})

describe('SAL1 · cómo se cuenta', () => {
  it('la hora, en Madrid', () => {
    expect(cuandoTxt('2026-12-16T08:12:00Z')).toBe('16/12/2026 a las 09:12')
    expect(cuandoTxt('2026-07-01T22:30:00Z')).toBe('02/07/2026 a las 00:30')
  })
  it('una salida en una frase', () => {
    expect(fraseSalida(salida())).toBe('16/12/2026 a las 09:12, Julio: 2 facturas, 212,00 € (libro-de-ingresos.xlsx)')
    expect(fraseSalida(salida({ via: 'api', facturas: 1, total: 106, creadoPor: null }))).toBe('16/12/2026 a las 09:12: 1 factura, 106,00 € (por la API)')
  })
})
