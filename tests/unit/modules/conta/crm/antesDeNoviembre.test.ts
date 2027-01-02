// CLI30 · Lo de antes de noviembre sin pago comprobado se enseña aparte y no suma en «Debe».
import { describe, expect, it } from 'vitest'
import { antesPorCliente, leerAntes, sumaDeAntes } from '../../../../../supabase/functions/_shared/cobros/antesDeNoviembre'
import { modeloClientes } from '@/modules/conta/gestoria/g04/modelo'
import type { DatosClientes } from '@/modules/conta/gestoria/g04/datos'
import { clasificar, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados'

const base = { party_id: 'c1', empresa_id: 'e1', estado: 'charged_back' }
const antes = leerAntes([{ ...base, gc_id: 'P1', fecha: '2026-09-04', cent: 6050 }, { ...base, gc_id: 'P2', fecha: '2026-10-05', cent: 6050 }])

const cuota = (gcId: string, fecha: string): CuotaDevuelta => ({ gcId, reciboId: null, partyId: 'c1', cliente: 'Cliente Inventado', mes: fecha.slice(0, 7), estadoGc: 'failed', fecha,
  devueltoEl: null, cent: 4000, motivo: null, concepto: null, pagadoPor: null, pagadoEl: null, correo: null })
const datos: DatosClientes = {
  clientes: [{ cliente_id: 'c1', empresa_id: 'e1', cliente: 'Cliente Inventado', situacion: 'activo' }], cuotasGc: [], proximos: [], queHacer: [], asignaciones: [], precios: [],
  servicios: [], niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [], crm: [],
  cargos: [{ gc_id: 'P1', empresa_id: 'e1', clientes: ['c1'], estado: 'charged_back', fecha: '2026-09-04', importe: 60.5 }], delBanco: { cruzadas: ['e1'] },
  motor: [{ empresaId: 'e1', cuotas: clasificar([cuota('P9', '2026-11-04')], [], '2026-12-01') }], antes,
}

describe('antes de noviembre, sin confirmar', () => {
  it('se lee y se suma por cliente', () => {
    expect(sumaDeAntes(antes)).toBe(12100)
    expect(antesPorCliente(antes).get('c1')).toBe(12100)
    expect(leerAntes(null)).toEqual([])
  })
  it('en Clientes va aparte: «Debe» y «Te deben» son los del motor y no lo suman', () => {
    const m = modeloClientes(datos, [{ id: 'e1', nombre: 'Asesoría' }], ['e1'], '2026-12-01')
    expect(m.filas[0].debeCent).toBe(4000)
    expect(m.filas[0].antesCent).toBe(12100)
    expect(m.filas[0].devueltos.map((x) => x.id)).toEqual(['P9'])
    expect(m.cifras.noCobrado.titulo).toBe('Te deben')
    expect(m.cifras.noCobrado.lista.totalCent).toBe(4000)
    expect(m.cifras.antes.totalCent).toBe(12100)
  })
})
