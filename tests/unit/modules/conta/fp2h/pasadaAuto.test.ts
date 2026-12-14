// tests/unit/modules/conta/fp2h/pasadaAuto.test.ts
//
// FP2h · La pasada de cada mañana de los avisos automáticos: solo a las 9 de Madrid (invierno y verano), manda solo los
// que la base deja salir, apunta el porqué de los demás y no apunta los que aún no tocan. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { esLaHora, horaDeMadrid, recorrer, type Pendiente } from '../../../../../supabase/functions/conta-recobro-auto/pasada'

const p = (x: Partial<Pendiente>): Pendiente => ({ recibo_id: 'r-1', company_id: 'e-1', account_id: 'a-1', cliente: 'Cliente de Ejemplo', n: 2, motivo: null, ...x })

describe('la hora', () => {
  it('a las 8:00 UTC de diciembre son las 9 en Madrid; a las 7:00, no', () => {
    expect(horaDeMadrid(new Date('2026-12-16T08:00:00Z'))).toBe(9)
    expect(esLaHora(new Date('2026-12-16T08:00:00Z'))).toBe(true)
    expect(esLaHora(new Date('2026-12-16T07:00:00Z'))).toBe(false)
  })
  it('en verano, la de las 7:00 UTC', () => {
    expect(esLaHora(new Date('2027-06-16T07:00:00Z'))).toBe(true)
    expect(esLaHora(new Date('2027-06-16T08:00:00Z'))).toBe(false)
  })
})

describe('recorrer', () => {
  it('manda solo los que no tienen motivo, apunta el porqué de los demás y salta los que aún no tocan', async () => {
    const mandados: string[] = []
    const r = await recorrer([
      p({ recibo_id: 'r-1' }),
      p({ recibo_id: 'r-2', motivo: 'El cliente dice que ha pagado: se espera a ver el dinero.' }),
      p({ recibo_id: 'r-3', motivo: 'Aún no toca: el aviso 3 sale el 17/12.' }),
      p({ recibo_id: 'r-4', company_id: 'e-2', motivo: 'Ha entrado un pago de este cliente por el banco el 15/12: lo mira una persona.' }),
    ], async (x) => { mandados.push(x.recibo_id); return { enviado: true, texto: 'Enviado.' } })
    expect(mandados).toEqual(['r-1'])
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ empresa: 'e-1', enviados: 1, sinEnviar: 1 })
    expect(r[0].detalle.map((l) => l.recibo)).toEqual(['r-1', 'r-2'])
    expect(r[0].detalle[1].texto).toBe('No ha salido: El cliente dice que ha pagado: se espera a ver el dinero.')
    expect(r[1]).toMatchObject({ empresa: 'e-2', enviados: 0, sinEnviar: 1 })
  })
  it('un envío que no sale cuenta como sin enviar, con su frase', async () => {
    const r = await recorrer([p({})], async () => ({ enviado: false, texto: 'No ha salido: el Gmail pide volver a conectar.' }))
    expect(r[0]).toMatchObject({ enviados: 0, sinEnviar: 1 })
  })
})
