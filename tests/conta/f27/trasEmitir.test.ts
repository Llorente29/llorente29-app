// tests/conta/f27/trasEmitir.test.ts — EMI3 (30/12) · Lo que se dice al emitir: con Diez apagado no se nombra; si sale sola a ERP10, se dice.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const X = vi.hoisted(() => ({ diez: { encendido: false, mensual: false, alMomento: false }, salida: null as Record<string, unknown> | null, enviados: 0, estado: 'en_diez', falla: false }))
vi.mock('@/modules/conta/services/bd', () => {
  const c: Record<string, unknown> = {}
  for (const k of ['select', 'eq']) c[k] = () => c
  c.maybeSingle = async () => ({ data: X.salida, error: null })
  return { tabla: () => c }
})
vi.mock('@/modules/conta/services/envioDiezService', () => ({ leerEnvioEmpresa: async () => { if (X.falla) throw new Error('sin red'); return X.diez } }))
vi.mock('@/modules/conta/services/conDiezService', () => ({ enviarADiez: async () => { X.enviados++; return { estado: X.estado, texto: X.estado === 'en_diez' ? 'En Diez · 1/7.' : 'No ha llegado a Diez: falta su PDF.' } } }))

import { trasEmitir } from '@/modules/conta/services/trasEmitirService'
const P = { accountId: 'c', companyId: 'e', entryId: 'a', fecha: '2026-12-30', rectificativa: false }
const QBO = { encendida: true, desde: '2026-10-26', facturas_al_emitir: true, rectificativas_solas: true, libro_sola: false }
const SOLA = { ok: true, texto: 'Pasa sola a ERP10 en unos minutos; si no entrara, Sumied te avisa.' }

beforeEach(() => { X.diez = { encendido: false, mensual: false, alMomento: false }; X.salida = null; X.enviados = 0; X.estado = 'en_diez'; X.falla = false })

describe('EMI3 · tras emitir', () => {
  it('como QBO (factura y rectificativa) y como Anny (libro): pasa sola, sin llamar a Diez', async () => {
    X.salida = QBO
    expect(await trasEmitir(P)).toEqual(SOLA)
    expect(await trasEmitir({ ...P, rectificativa: true })).toEqual(SOLA)
    X.salida = { ...QBO, facturas_al_emitir: false, rectificativas_solas: false, libro_sola: true }
    expect(await trasEmitir({ ...P, rectificativa: true })).toEqual(SOLA)
    expect(X.enviados).toBe(0)
  })
  it('si no sale sola, no se promete nada ni se habla de Diez', async () => {
    for (const s of [null, { ...QBO, encendida: false }, { ...QBO, facturas_al_emitir: false }, { ...QBO, desde: '2027-01-01' }]) { X.salida = s; expect(await trasEmitir(P)).toBeNull() }
    X.salida = { ...QBO, rectificativas_solas: false }
    expect(await trasEmitir({ ...P, rectificativa: true })).toBeNull()
    expect(X.enviados).toBe(0)
  })
  it('con Diez encendido, como siempre: se manda y se dice, también si no llega; en traspaso mensual, nada', async () => {
    X.diez = { encendido: true, mensual: false, alMomento: true }
    expect(await trasEmitir(P)).toEqual({ ok: true, texto: 'En Diez · 1/7.' })
    X.estado = 'no_llega'
    expect(await trasEmitir(P)).toEqual({ ok: false, texto: 'No ha llegado a Diez: falta su PDF.' })
    X.diez = { encendido: true, mensual: true, alMomento: false }
    expect(await trasEmitir(P)).toBeNull()
    expect(X.enviados).toBe(2)
  })
  it('si no se puede leer, calla: la factura ya está emitida', async () => { X.falla = true; expect(await trasEmitir(P)).toBeNull() })
})
