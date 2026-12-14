// tests/unit/modules/conta/fp2e/hoyToca.test.ts
//
// FP2e · «Hoy toca»: lo que el calendario prepara hoy. Regla 7: el que no tiene correo no se esconde, sale aparte.

import { describe, expect, it } from 'vitest'
import { clasificarHoy } from '../../../../../src/modules/conta/facturacion/recibos/reclamar'
import type { FilaRecibo } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const fila = (x: Partial<FilaRecibo>): FilaRecibo => ({
  clave: x.reciboRecobro ?? 'r', reciboRecobro: 'r', nombre: 'Cliente', correo: 'c@ejemplo.test', movil: null, sinFicha: false, anulado: false,
  fase: 'aviso', debeCent: 5100, parada: null, tocaHoy: { tipo: 'aviso', n: 1 }, ...x,
} as FilaRecibo)

describe('FP2e · «Hoy toca»', () => {
  it('los que se pueden mandar, por nombre; el que no tiene correo, aparte (no se esconde)', () => {
    const r = clasificarHoy([
      fila({ reciboRecobro: 'b', nombre: 'Beta' }),
      fila({ reciboRecobro: 'a', nombre: 'Alfa' }),
      fila({ reciboRecobro: 'c', nombre: 'Sin correo', correo: null }),
      fila({ reciboRecobro: 'd', nombre: 'Hoy no', tocaHoy: null }),
    ], new Set())
    expect(r.listos.map((p) => p.f.nombre)).toEqual(['Alfa', 'Beta'])
    expect(r.sinCorreo.map((p) => p.f.nombre)).toEqual(['Sin correo'])
  })
  it('la suspensión ya enviada no vuelve; la parada no toca', () => {
    const r = clasificarHoy([
      fila({ reciboRecobro: 's', tocaHoy: { tipo: 'suspension' } }),
      fila({ reciboRecobro: 'p', parada: 'pausado' }),
    ], new Set(['s']))
    expect(r.listos).toEqual([])
    expect(r.sinCorreo).toEqual([])
  })
})
