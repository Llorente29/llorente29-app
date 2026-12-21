// tests/unit/modules/conta/req2/facturarConRecargo.test.ts
//
// REQ2 (21/12) · Facturar con recargo de equivalencia: las cifras de la pantalla y el PDF de la emitida, con las mismas cuentas que
// la base (_conta_venta_cifras: el recargo por tipo, redondeado por tipo). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { comprobarFactura } from '../../../../../supabase/functions/_shared/facturaVentaPdf'
import { datosDelPdf, type FacturaGuardada } from '@/modules/conta/services/ventasService'
import { cifrasDe, lineasLeidas, redondeoComoLaBase, type LineaEnEdicion } from '@/modules/conta/lib/facturasVenta'

const TIPOS = [{ id: 't21', tipo: 21, recargo: 5.2 }, { id: 't10', tipo: 10, recargo: 1.4 }, { id: 't0', tipo: 0, recargo: null, sinIva: true }]
const linea = (precio: string, tipoId: string): LineaEnEdicion => ({ concepto: 'Mercancía', cantidad: '1', precio, descuento: '', tipoId, cuentaId: 'c700' })

describe('REQ2 · facturar con recargo de equivalencia', () => {
  it('las líneas leídas llevan el recargo de su tipo, y las cifras lo suman por tipo como la base', () => {
    const { lineas } = lineasLeidas([linea('100', 't21'), linea('50', 't10'), linea('10', 't0')], TIPOS)
    expect(lineas.map((l) => l.recargo)).toEqual([5.2, 1.4, null])
    const con = cifrasDe(lineas, true, 0)
    expect(con).toMatchObject({ base: 160, iva: 26, recargo: 5.9, total: 191.9 })
    expect(cifrasDe(lineas, false, 0)).toMatchObject({ recargo: 0, total: 186 })
  })

  it('redondea el recargo como la base: 27,50 al 10 % da 0,39 (no 0,38), y los negativos hacia fuera del cero', () => {
    const { lineas } = lineasLeidas([linea('27.50', 't10')], TIPOS)
    expect(cifrasDe(lineas, true, 0).recargo).toBe(0.39)
    const neg = lineasLeidas([linea('-27.50', 't10')], TIPOS).lineas
    expect(cifrasDe(neg, true, 0).recargo).toBe(-0.39)
    // Los medios: 0,25 € al 0,5 % (0,00125) y 12,50 € al 1,4 % (0,175) suben, como en la base.
    expect(redondeoComoLaBase(1250 * 140, 10000)).toBe(18)
    expect(redondeoComoLaBase(-1250 * 140, 10000)).toBe(-18)
  })

  it('el PDF de una emitida con recargo: el recargo por tipo suma el de la factura (si no, el PDF no sale)', () => {
    const f: FacturaGuardada = {
      id: 'f1', estado: 'emitida', rectificativa: false, corrige: null, origen: 'manual', serie: 'F', numero: 'F-2026/0001',
      fecha: '2026-12-21', vence: '2026-12-21', clienteId: 'c1',
      cliente: { nombre: 'Tienda Inventada', nif: '00000000T', calle: null, cp: null, ciudad: null, provincia: null, correo: null, nifComprobado: false },
      localId: null, formaCobroId: null, notas: null, correo: null, retencionId: null, recargo: true,
      base: 150, iva: 26, recargoImporte: 5.9, retencion: 0, total: 181.9, entryId: 'a1', pdf: null,
      enviadaEl: null, emitidaEl: null, emitidaPor: null, creadaPor: null,
      lineas: [
        { id: 'l1', concepto: 'Mercancía al 21', cantidad: 1, precio: 100, descuento: 0, tipoId: 't21', tipo: 21, recargo: 5.2, cuentaId: 'c700', importe: 100, cuota: 21 },
        { id: 'l2', concepto: 'Mercancía al 10', cantidad: 1, precio: 50, descuento: 0, tipoId: 't10', tipo: 10, recargo: 1.4, cuentaId: 'c700', importe: 50, cuota: 5 },
      ],
      eventos: [], cobros: [], rectificativas: [],
    } as FacturaGuardada
    const d = datosDelPdf({ nombre: 'Empresa de prueba', nif: 'B00000000', direccion: null }, f, null, null)
    expect(d.porTipo.map((x) => [x.tipo, x.recargo])).toEqual([[21, 5.2], [10, 0.7]])
    expect(d.recargo).toBe(5.9)
    expect(comprobarFactura(d)).toEqual([])
  })
})
