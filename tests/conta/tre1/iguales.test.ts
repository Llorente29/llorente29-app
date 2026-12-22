// tests/conta/tre1/iguales.test.ts
//
// TRE1 · Cada recibida que va a la base lleva las otras que ERP10 tiene con su proveedor, número y total, miradas entre todas las leídas.
// Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import { paraLaBase } from '../../../supabase/functions/_shared/erp10EstimacionTraer.ts'

const fila = (Ejercicio: number, Numero: number, Fecha: number, NumeroFactura: string, CifProveedor = 'B00000440', Total = 121) =>
  ({ Ejercicio, Actividad: 1, Numero, Fecha, NumeroFactura, CifProveedor, NombreProveedor: 'PROVEEDOR DE PRUEBA', GrupoGastos: '14', Base1: 100, Iva1: 21, Cuota1: 21, ImporteGasto1: 100, Total })

describe('TRE1 · las iguales de ERP10', () => {
  it('la «7» de cada año se ven una a otra, aunque el número y el NIF estén escritos distinto', () => {
    const r = paraLaBase([fila(2030, 5, 20300307, 'F-7'), fila(2031, 9, 20310307, 'f 7', 'ES-B00000440')], []).recibidas
    expect(r[0].iguales).toEqual([{ clave: '2031|1|9', fecha: '2031-03-07' }])
    expect(r[1].iguales).toEqual([{ clave: '2030|1|5', fecha: '2030-03-07' }])
  })
  it('con otro total, otro proveedor u otro número no son iguales: lista vacía (ERP10 no tiene otra)', () => {
    const r = paraLaBase([fila(2031, 1, 20310101, '7'), fila(2031, 2, 20310101, '7', 'B00000440', -121), fila(2031, 3, 20310101, '7', 'B00000441'), fila(2031, 4, 20310101, '8')], []).recibidas
    expect(r.map((x) => x.iguales)).toEqual([[], [], [], []])
  })
  it('la que coincide en dos de las tres cosas sigue viva en ERP10: se dice aparte', () => {
    const r = paraLaBase([fila(2031, 1, 20310101, '7'), fila(2031, 2, 20310101, '7-BIS'), fila(2031, 3, 20310101, '7', 'B00000440', 130), fila(2031, 4, 20310101, '9', 'B00000441', 50)], []).recibidas
    expect(r[0].iguales).toEqual([])
    expect([...(r[0].vivas ?? [])].sort()).toEqual(['2031|1|2', '2031|1|3'])
    expect(r[3].vivas).toBeUndefined()
  })
  it('sin número o sin NIF no se compara', () => {
    const r = paraLaBase([fila(2031, 1, 20310101, 'S/N'), fila(2031, 2, 20310101, 'S/N'), fila(2031, 3, 20310101, '7', '')], []).recibidas
    expect(r.every((x) => x.iguales === undefined)).toBe(true)
  })
})
