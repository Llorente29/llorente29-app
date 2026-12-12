// tests/unit/modules/conta/a02/resumenConRetencion.test.ts
//
// A02 · «Lo que se factura» (paso 4, su PDF y su Excel) de la empresa que factura con retención: cada factura con Base · IVA ·
// Retención IRPF 15 % · Total, y el total de la serie con las cuatro cifras. Sin retención (QBO), la tabla de siempre. Datos
// inventados (T11).

import { describe, expect, it } from 'vitest'
import { relacionDe } from '@/modules/conta/gestoria/r23/relacion'
import { cifrasDeLaRevision, filasExcelResumen, resumenDelMes, tablasResumen } from '@/modules/conta/gestoria/r23n/resumen'

const rel = relacionDe({
  mes: '2026-11', total_cobros: 0, total_facturas: 0, cobrado_cent: 6050 + 2420, con_factura_nueva_cent: 6050 + 2420, con_factura_existente_cent: 0, pendiente_cent: 0,
  suplido_recibido_cent: 0, diferencia_cent: 0, cuadra: true, frase: '',
  cobros: [
    { clave: 'G1', fecha: '2026-11-04', via: 'GoCardless', cliente: 101, nombre: 'Cliente Uno', importe_cent: 6050, nueva_cent: 6050, partes: [{ que: 'nueva', cent: 6050, factura: null, porque: '' }] },
    { clave: 'G2', fecha: '2026-11-04', via: 'GoCardless', cliente: 102, nombre: 'Cliente Dos', importe_cent: 2420, nueva_cent: 2420, partes: [{ que: 'nueva', cent: 2420, factura: null, porque: '' }] },
  ],
  facturas: [{ numero: null, fecha: null, cliente: 101, nombre: 'Cliente Uno', total_cent: 6050, origen: 'sumied', estado: 'por_emitir', serie: '1' },
    { numero: null, fecha: null, cliente: 102, nombre: 'Cliente Dos', total_cent: 2420, origen: 'sumied', estado: 'por_emitir', serie: '1' }],
  pagos_a_cuenta: [],
})
// 50 con retención + 10 sin (60,50) y 20 sin (24,20).
const revision = [{ clave: '1|101', baseCent: 6000, ivaCent: 1260, retencion: { pct: 15, cent: 750 } }, { clave: '1|102', baseCent: 2000, ivaCent: 420, retencion: null }]

describe('A02 · «Lo que se factura» con retención', () => {
  it('Base · IVA · Retención IRPF 15 % · Total en cada factura y en el total de la serie', () => {
    const r = resumenDelMes(rel, null, null, { cifras: cifrasDeLaRevision(revision) })
    const [t] = tablasResumen(r)
    expect(t.columnas.map((c) => c.titulo)).toEqual(['Número', 'Cliente', 'Base', 'IVA', 'Retención IRPF 15 %', 'Total'])
    expect(t.filas).toEqual([['Por emitir', 'Cliente Uno (101)', 60, 12.6, -7.5, 60.5], ['Por emitir', 'Cliente Dos (102)', 20, 4.2, 0, 24.2]])
    expect(t.total).toBe('2 facturas · base 80,00 € · IVA 16,80 € · retención IRPF 15 % −7,50 € · total 84,70 €')
    expect(r.cuadre.cuadra).toBe(true)
    expect(filasExcelResumen(r, { titulo: 'T', subtitulo: 'S' }).some((f) => f.includes('Retención IRPF 15 %'))).toBe(true)
  })
  it('sin ninguna retención (QBO): la tabla de siempre, Número · Cliente · Total', () => {
    expect(cifrasDeLaRevision(revision.map((x) => ({ ...x, retencion: null })))).toBeNull()
    const [t] = tablasResumen(resumenDelMes(rel, null, null, { cifras: null }))
    expect(t.columnas.map((c) => c.titulo)).toEqual(['Número', 'Cliente', 'Total'])
  })
})
