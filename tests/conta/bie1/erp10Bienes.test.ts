// tests/conta/bie1/erp10Bienes.test.ts
//
// BIE1 · Las cuatro tablas de ERP10 que faltaban (016, 017, 018 y 092), leídas para la base y para la comprobación, con filas
// INVENTADAS (T11: el fichero de la autónoma no viene al repositorio; la regla 31 se pasa en local y va en la descripción del PR).
//   · cada columna de ERP10 en su campo (la puesta en funcionamiento, el %, el residual, inmaterial, la venta, el proveedor por
//     su código);
//   · un bien sin fecha no se trae y dice qué hacer;
//   · las cifras de control del fichero (filas y precio, amortización, gasto de personal sin la retención, meses marcados);
//   · el inventario: las cuatro tablas ya no son «no se trae».
import { describe, expect, it } from 'vitest'
import { bienesDelFichero, cifrasDelFichero, textoCifra } from '../../../supabase/functions/_shared/erp10Bienes'
import { explicarTablas, INVENTARIO_ESTIMACION } from '../../../supabase/functions/_shared/erp10Inventario'
import { textoEstadoTabla } from '@/modules/conta/administracion/progreso'

type Fila = Record<string, unknown>
const TABLAS: Record<string, Fila[]> = {
  '016': [
    { EMP: 1, COD: 1, NOM: 'EQUIPO DE PRUEBA', PROVEE: 7, FECDIS: 20240220, PRE: 1000, PORAMO: 26, TIP: 1, ACT: 2, VALRES: 0, FECCOM: 20240219, FACCOM: 'P-1', TIPINM: 1 },
    { EMP: 1, COD: 2, NOM: 'PROGRAMA DE PRUEBA', PROVEE: 0, FECDIS: 20250105, PRE: 500, PORAMO: 0, TIP: 1, ACT: 1, VALRES: 600, TIPINM: 2, FECVEN: 20260301, IMPVEN: 50 },
    { EMP: 1, COD: 3, NOM: 'SIN FECHA', PRE: 10, PORAMO: 10 },
  ],
  '017': [{ EMP: 1, COD: 1, ANO: 2024, IMPAMO: 224.48, PORAMO: 26 }, { EMP: 1, COD: 1, ANO: 2025, IMPAMO: 260, PORAMO: 26 }],
  '018': [{ ANO: 2024, MES: 1, EMP: 1, ACT: 2, LIN: 1, TRA: 1, SUE: 1000, BASIRP: 1000, CUOIRP: 150, SEGSOC: 330, DIE: 20 }],
  '092': [{ ANO: 2024, EMP: 1, ACT: 2, MES1: '*', MES2: '*', MES3: '', DEF: '', CER: '*' }],
  '112': [{ COD: 7, NOM: 'PROVEEDOR DE PRUEBA, S.L.', NIF: 'B00000000' }],
}
const t = (n: string) => TABLAS[n] ?? []

describe('BIE1 · las tablas 016, 017, 018 y 092 del fichero', () => {
  const x = bienesDelFichero(t)
  it('los bienes, cada columna en su sitio; el proveedor por su código', () => {
    expect(x.bienes[0]).toMatchObject({ codigo: 1, descripcion: 'EQUIPO DE PRUEBA', actividad: 2, proveedor: 'PROVEEDOR DE PRUEBA, S.L.', proveedor_nif: 'B00000000', proveedor_erp10: 7,
      fecha_funcionamiento: '2024-02-20', fecha_compra: '2024-02-19', factura_compra: 'P-1', precio: 1000, valor_residual: 0, porcentaje: 26, grupo_tabla: 5, inmaterial: false, fecha_baja: null })
  })
  it('inmaterial (TIPINM 2), sin % (no se amortiza), el residual no pasa del precio y la venta con su importe', () => {
    expect(x.bienes[1]).toMatchObject({ inmaterial: true, porcentaje: null, valor_residual: 500, fecha_baja: '2026-03-01', motivo_baja: 'venta', importe_venta: 50, erp10: { TIP: 1, TIPINM: 2 } })
  })
  it('un bien sin fecha no se trae y dice qué hacer', () => {
    expect(x.bienes).toHaveLength(2)
    expect(x.fuera[0]).toMatch(/Bien de inversión 3 .*ponla en ERP10 y vuelve a importar/)
  })
  it('la amortización por año, el personal y los meses marcados', () => {
    expect(x.amortizaciones).toEqual([{ codigo: 1, ejercicio: 2024, importe: 224.48, porcentaje: 26 }, { codigo: 1, ejercicio: 2025, importe: 260, porcentaje: 26 }])
    expect(x.personal[0]).toMatchObject({ ejercicio: 2024, mes: 1, actividad: 2, linea: 1, trabajadores: 1, sueldo: 1000, cuota_irpf: 150, seguridad_social: 330, dietas: 20 })
    expect(x.meses[0]).toMatchObject({ ejercicio: 2024, actividad: 2, meses: [1, 2], cerrado: '*', definitivo: null })
  })
  it('las cifras de control del fichero: el gasto de personal sin la retención', () => {
    expect(cifrasDelFichero(t)).toEqual({ '013': { filas: 0, importe: 0 }, '016': { filas: 3, importe: 1510 }, '017': { filas: 2, importe: 484.48 }, '018': { filas: 1, importe: 1350 }, '092': { filas: 1, importe: 2 } })
    expect(textoCifra('016', { filas: 3, importe: 1510 })).toBe('3 bienes · 1.510,00 € de precio')
  })
})

describe('BIE1 · el inventario: ninguna de las cuatro queda «no se trae»', () => {
  it('016, 017, 018 y 092 se traen (y la comprobación las cuenta)', () => {
    for (const n of ['016', '017', '018', '092']) expect(INVENTARIO_ESTIMACION[n].estado, n).toBe('trae_bie1')
    const xs = explicarTablas('E00001', 'estimacion', ['016', '017', '018', '092'].map((n) => ({ nombre: `E00001${n}`, filas: 1, columnas: [] })))
    expect(xs.every((y) => !y.rojo)).toBe(true)
  })
  it('lo que no cuadra dice «No cuadra» con las dos cifras', () => {
    expect(textoEstadoTabla({ tabla: '016', filas: 3, que: 'Bienes', estado: 'trae_bie1', porque: 'en ERP10 3 bienes; en Sumied 2 bienes', rojo: true })).toBe('No cuadra: en ERP10 3 bienes; en Sumied 2 bienes')
  })
})
