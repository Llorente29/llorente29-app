// tests/unit/modules/conta/a05/remates.test.ts
//
// A05 · Remates de la autónoma (Julio, 02/12), con datos inventados (T11):
//   · Lo cobrado en el mes lleva factura del mes: un cobro de antes que GoCardless paga en una remesa del mes y no tiene
//     factura viene con su mes de factura (mesFactura) y sale en el plan de ese mes, con su retención (53,00 € → base 50,00,
//     IVA 10,50, retención 7,50), en la misma factura de su cliente. Sin mesFactura, como siempre: el mes de su fecha.
//   · «Añadir un texto» en lugar del nombre: la línea dice «Renta anual 2025», no el título del concepto en Cegid; sin la
//     marca, el texto va detrás, como antes.

import { describe, expect, it } from 'vitest'
import { mesDelCobro, planMandar, TABLA_AUTONOMA, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { filasDeFactura } from '@/modules/conta/gestoria/r22/lineas'

const cobro = (o: Partial<CobroParaMandar> & { gcId: string }): CobroParaMandar => ({
  estado: 'paid_out', fecha: '2026-11-05', importe: 53, concepto: 'GESTORIA MENSUAL', partyId: 'p1', nombre: 'Cliente Uno', codigoCegid: 101, ...o,
})

describe('A05 · lo cobrado en el mes lleva factura del mes', () => {
  it('el mes de un cobro: el suyo si lo trae; si no, el de su fecha', () => {
    expect(mesDelCobro({ fecha: '2026-10-27' })).toBe('2026-10')
    expect(mesDelCobro({ fecha: '2026-10-27', mesFactura: '2026-11' })).toBe('2026-11')
    expect(mesDelCobro({ fecha: '2026-11-04', mesFactura: null })).toBe('2026-11')
  })
  it('un cobro del 27/10 pagado en la remesa del 06/11 sale en noviembre, en la factura de su cliente, con su retención', () => {
    const cobros = [
      cobro({ gcId: 'PM0NOV', fecha: '2026-11-05' }),
      cobro({ gcId: 'PM0OCT', fecha: '2026-10-27', mesFactura: '2026-11' }),
      // Sin mesFactura, uno de octubre no es de noviembre.
      cobro({ gcId: 'PM0OCT2', fecha: '2026-10-20' }),
    ]
    const plan = planMandar('2026-11', cobros, new Set(), new Set(), TABLA_AUTONOMA)
    const k = plan.vueltas['1'].listos.find((x) => x.codigo === 101)!
    expect(k.lineas.map((l) => l.gcId)).toEqual(['PM0OCT', 'PM0NOV'])
    const oct = k.lineas.find((l) => l.gcId === 'PM0OCT')!
    expect(oct).toMatchObject({ baseCent: 5000, totalCent: 5300, retencionCent: 750, concepto: { codigo: '00026' } })
    expect(k.totalCent).toBe(10600)
    // Y en octubre ya no sale (su mes de factura es noviembre).
    expect(planMandar('2026-10', cobros, new Set(), new Set(), TABLA_AUTONOMA).vueltas['1'].listos.flatMap((x) => x.lineas.map((l) => l.gcId))).toEqual(['PM0OCT2'])
  })
})

describe('A05 · «Añadir un texto» en lugar del nombre', () => {
  const titulos = new Map<string, string | null>([['0017', 'RENTA ANUAL AÑO 2024']])
  const linea = { clave: 'PM0RENTA', concepto: '0017', texto: 'FISCALIZACION IRPF 2025 CLIENTE DE PRUEBA', baseCent: 5000 }
  it('sin corregir: el título del concepto de Cegid', () => {
    const [f] = filasDeFactura([linea], '2026-11', titulos, null)
    expect(f.fila).toMatchObject({ tipo: 'linea', nombre: 'Renta anual año 2024', mes: null })
  })
  it('con el texto en lugar del nombre: «Renta anual 2025», sin nada detrás', () => {
    const [f] = filasDeFactura([{ ...linea, correccion: { texto: 'Renta anual 2025', enLugarDelNombre: true } }], '2026-11', titulos, null)
    expect(f.fila).toMatchObject({ tipo: 'linea', nombre: 'Renta anual 2025', mes: null, importeCent: 5000 })
    expect(f.avisos).toEqual([])
  })
  it('sin la marca, el texto va detrás, como antes', () => {
    const [f] = filasDeFactura([{ ...linea, correccion: { texto: 'Renta anual 2025' } }], '2026-11', titulos, null)
    expect(f.fila).toMatchObject({ nombre: 'Renta anual año 2024', mes: 'Renta anual 2025' })
  })
  it('en un servicio con mes, el mes sigue detrás del texto', () => {
    const [f] = filasDeFactura([{ clave: 'PM0V', concepto: '0021', texto: 'Vigilancia de Notificaciones', baseCent: 1000, correccion: { texto: 'Vigilancia especial', enLugarDelNombre: true } }], '2026-11', new Map(), null)
    expect(f.fila).toMatchObject({ nombre: 'Vigilancia especial', mes: 'octubre 2026' })
  })
})
