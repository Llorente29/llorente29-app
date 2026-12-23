// tests/conta/erp10/cambiosVista.test.ts — ESP7 · Lo que se dice de lo corregido o borrado en ERP10 (src/modules/conta/erp10/cambiosErp10.ts). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { aCambios, sumaCambios, tituloPorDecidir, tituloSolos } from '@/modules/conta/erp10/cambiosErp10'

describe('lo que ha cambiado en ERP10, dicho', () => {
  const c = aCambios({
    traida: true, encendida: true, esperan: [{ clave: '2026|3|11', tipo: 'cambiado', fecha: '2026-12-02', numero: '3/11', que: 'la fecha', importe_sumied: 1, importe_erp10: 2 }],
    consultar: [
      { clave: '2026|1|10', tipo: 'cambiado', fecha: '2026-11-03', numero: '1/10', que: 'la cuenta 43000901: 121,00 en Sumied, 133,10 en ERP10', importe_sumied: '121.00', importe_erp10: 133.1, motivo: 'x', se_puede: true, pedido: false },
      { clave: '2025|3|7', tipo: 'nuevo', fecha: '2025-03-01', numero: '3/7', que: 'Está en ERP10 y Sumied no lo tiene.', importe_sumied: null, importe_erp10: 10.05, motivo: 'Es de 2025.', se_puede: false, con_permiso: true },
      { clave: '2026|3|8', tipo: 'borrado', fecha: '2026-10-01', numero: '3/8', que: 'ERP10 ya no lo tiene.', importe_sumied: 20.2, importe_erp10: null, motivo: null, se_puede: false },
    ],
    igualados: [{ id: 'h', tipo: 'borrado', fecha: '2026-12-01', numero: '3/9', que: 'ERP10 ya no lo tiene.', importe_antes: 5, importe_despues: null, hecho_en: '2026-12-22T10:00:00Z' }],
  })
  it('la frase de cada uno, y qué lado no lo tiene', () => {
    expect(c.porDecidir.map((x) => x.que)).toEqual(['La cuenta 43000901: 121,00 en Sumied, 133,10 en ERP10.', 'Está en ERP10 y Sumied no lo tiene.', 'ERP10 ya no lo tiene.'])
    expect(c.porDecidir.map((x) => [x.sumied, x.erp10, x.sePuede])).toEqual([[121, 133.1, true], [null, 10.05, true], [20.2, null, false]])
    expect(c.igualados).toMatchObject([{ antes: 5, despues: null, tipo: 'borrado' }])
  })
  it('la cifra de arriba es lo que suma cada columna', () => {
    expect(sumaCambios(c.porDecidir)).toEqual({ sumied: 141.2, erp10: 143.15 })
    expect([tituloPorDecidir(1), tituloPorDecidir(3)]).toEqual(['1 documento no está igual en ERP10 y en Sumied', '3 documentos no están igual en ERP10 y en Sumied'])
  })
  it('lo que se iguala solo, encendida y apagada', () => {
    expect(c.esperan).toEqual([{ clave: '2026|3|11', tipo: 'cambiado', fecha: '2026-12-02', numero: '3/11', que: 'La fecha.', sumied: 1, erp10: 2 }])
    expect(tituloSolos(c)).toBe('1 cambio de ERP10 se iguala solo en la próxima vuelta')
    expect(tituloSolos({ encendida: false, esperan: [...c.esperan, ...c.esperan] })).toBe('2 cambios de ERP10 que se igualarían solos si lo enciendes')
    expect(aCambios({})).toEqual({ traida: false, encendida: false, porDecidir: [], esperan: [], igualados: [] })
  })
})
