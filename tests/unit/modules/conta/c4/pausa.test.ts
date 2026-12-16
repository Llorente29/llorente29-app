// C4 · Pausar y reanudar las suscripciones de GoCardless por tandas
// (supabase/functions/_shared/cobro/pausa.ts). Respuestas con la forma de la documentación de GoCardless;
// identificadores inventados.
import { describe, expect, it } from 'vitest'
import {
  cargosYaCreados, fraseFinal, leerSuscripcion, mesAlReanudar, pausaCuadra, queHacerAlPausar, queHacerAlReanudar, resumenDePausa,
  type SuscripcionLeida,
} from '../../../../../supabase/functions/_shared/cobro/pausa'
import type { CargoEnVivo } from '../../../../../supabase/functions/_shared/cobro/frenos'

const sub = (o: Partial<SuscripcionLeida> = {}): SuscripcionLeida => ({
  id: 'SB000INVENTADA', estado: 'active', importeCent: 5300, nombre: 'Cuota', proximos: ['2027-01-04'], reanudaEl: null, ...o,
})
const cargo = (o: Partial<CargoEnVivo> = {}): CargoEnVivo => ({ id: 'PM000INVENTADO', estado: 'pending_submission', importeCent: 5300, fecha: '2027-01-04', recibo: null, suscripcion: null, ...o })
const PAUSO_SUMIED = { accion: 'pausar' as const, estado: 'hecha' }

describe('C4 · leer la suscripción de GoCardless', () => {
  it('lee estado, importe, próximos cargos y el primer cargo si se reanuda', () => {
    const s = leerSuscripcion({ subscriptions: { id: 'SB1', status: 'paused', amount: 5300, name: 'Cuota', upcoming_payments: [], earliest_charge_date_after_resume: '2027-01-04' } })
    expect(s).toEqual({ id: 'SB1', estado: 'paused', importeCent: 5300, nombre: 'Cuota', proximos: [], reanudaEl: '2027-01-04' })
  })
  it('sin suscripción en la respuesta, falla (nunca se decide a ciegas)', () => {
    expect(() => leerSuscripcion({ error: {} })).toThrow(/no ha devuelto/)
  })
})

describe('C4 · pausar', () => {
  it('una activa se pausa', () => expect(queHacerAlPausar(sub())).toEqual({ tipo: 'hacer' }))
  it('una ya pausada se salta (no se pausa dos veces)', () => {
    expect(queHacerAlPausar(sub({ estado: 'paused' }))).toEqual({ tipo: 'saltar', porque: 'Ya estaba pausada en GoCardless.' })
  })
  it('una cancelada o terminada se salta con su estado en palabras', () => {
    const q = queHacerAlPausar(sub({ estado: 'cancelled' }))
    expect(q.tipo === 'saltar' && q.porque).toMatch(/cancelada/)
  })
  it('los cargos que ya tenía creados y sin presentar se dicen (pausar no los anula)', () => {
    const cs = [cargo({ suscripcion: 'SB000INVENTADA' }), cargo({ id: 'PM2', suscripcion: 'SB000INVENTADA', estado: 'paid_out' }),
      cargo({ id: 'PM3', suscripcion: 'OTRA' }), cargo({ id: 'PM4', suscripcion: 'SB000INVENTADA', fecha: '2026-12-04' })]
    expect(cargosYaCreados('SB000INVENTADA', cs, '2026-12-22').map((c) => c.id)).toEqual(['PM000INVENTADO'])
  })
})

describe('C4 · reanudar', () => {
  const pausada = sub({ estado: 'paused', proximos: [], reanudaEl: '2027-01-04' })
  it('la que pausó Sumied, sin cargos de nadie en el mes, se reanuda', () => {
    expect(queHacerAlReanudar(pausada, PAUSO_SUMIED, [])).toEqual({ tipo: 'hacer' })
  })
  it('la que no pausó Sumied se salta: se reanuda a mano en GoCardless', () => {
    const q = queHacerAlReanudar(pausada, null, [])
    expect(q.tipo === 'saltar' && q.porque).toMatch(/No la pausó Sumied/)
    expect(queHacerAlReanudar(pausada, { accion: 'reanudar', estado: 'hecha' }, []).tipo).toBe('saltar')
    expect(queHacerAlReanudar(pausada, { accion: 'pausar', estado: 'fallo' }, []).tipo).toBe('saltar')
  })
  it('una que ya no está pausada se salta (no se reanuda dos veces)', () => {
    expect(queHacerAlReanudar(sub(), PAUSO_SUMIED, []).tipo).toBe('saltar')
  })
  it('FRENO: si Sumied ya creó el cargo del cliente en ese mes, no se reanuda (cobraría dos veces)', () => {
    const q = queHacerAlReanudar(pausada, PAUSO_SUMIED, [cargo({ recibo: 'recibo:e:c:2027-01' })])
    expect(q.tipo).toBe('saltar')
    expect(q.tipo === 'saltar' && q.porque).toMatch(/creado por Sumied.*dos veces/)
  })
  it('FRENO: un cargo suelto vivo del cliente en el mes también para', () => {
    expect(queHacerAlReanudar(pausada, PAUSO_SUMIED, [cargo()]).tipo).toBe('saltar')
  })
  it('un cargo de otra suscripción de GoCardless, o uno cancelado o fallido, no para', () => {
    expect(queHacerAlReanudar(pausada, PAUSO_SUMIED, [cargo({ suscripcion: 'SB_OTRA' }), cargo({ estado: 'cancelled' }), cargo({ estado: 'failed' })]))
      .toEqual({ tipo: 'hacer' })
  })
  it('el mes que se mira es el del primer cargo tras reanudar, o el de hoy', () => {
    expect(mesAlReanudar(pausada, '2026-12-29')).toEqual({ desde: '2027-01-01', hasta: '2027-01-31' })
    expect(mesAlReanudar(sub({ reanudaEl: null }), '2026-12-29')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' })
  })
})

describe('C4 · la confirmación', () => {
  const filas = [{ que: { tipo: 'hacer' as const }, importeCent: 5300 }, { que: { tipo: 'hacer' as const }, importeCent: 2420 },
    { que: { tipo: 'saltar' as const, porque: 'Ya estaba pausada en GoCardless.' }, importeCent: 9999 }]
  it('cuenta solo las que se tocan y su importe al mes', () => {
    const r = resumenDePausa('pausar', filas)
    expect(r).toMatchObject({ n: 2, cent: 7720, saltadas: 1 })
    expect(r.frase).toBe('Se pausan 2 suscripciones (77,20 € al mes); 1 se salta, con su porqué.')
  })
  it('lo confirmado tiene que ser lo de ahora; si no, no se toca nada', () => {
    const r = resumenDePausa('pausar', filas)
    expect(pausaCuadra(r, { n: 2, cent: 7720 })).toBe(true)
    expect(pausaCuadra(r, { n: 3, cent: 7720 })).toBe(false)
    expect(pausaCuadra(r, { n: 2, cent: 7721 })).toBe(false)
    expect(pausaCuadra(r, null)).toBe(false)
  })
  it('la frase final dice cuántas, cuánto, el correo de GoCardless y los cargos ya creados', () => {
    expect(fraseFinal('pausar', 2, 7720, 0, 1, 1)).toBe('Pausadas 2 suscripciones (77,20 € al mes) en GoCardless. GoCardless avisa a cada cliente por correo.'
      + ' Ojo: 1 ya tenía su cargo creado; pausar no lo anula (está en el registro). 1 saltada.')
    expect(fraseFinal('reanudar', 1, 5300, 1, 0, 0)).toBe('Reanudada 1 suscripción (53,00 € al mes) en GoCardless. GoCardless avisa a cada cliente por correo. 1 ha fallado: mira el registro.')
  })
})
