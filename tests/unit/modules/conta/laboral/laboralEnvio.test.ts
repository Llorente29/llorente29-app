// tests/unit/modules/conta/laboral/laboralEnvio.test.ts
//
// A1 · Mandar un envío laboral (_shared/laboralEnvio), contra una base de mentira que sigue las reglas de la de verdad: primero se apunta que sale, se
// llama una sola vez, y lo que no se sabe no se repite. Nunca contra un organismo.

import { describe, expect, it } from 'vitest'
import { CARTEROS, type Cartero, NoHaSalido } from '../../../../../supabase/functions/_shared/laboralEnvio/cartero'
import { consultar, enviar, type Partes } from '../../../../../supabase/functions/_shared/laboralEnvio/enviar'

function montar(fila: { pruebas: boolean; escenario?: string; estado?: string; intento?: number }, otras: { carteros?: Record<string, Cartero>; demo?: boolean; puerta?: string; noApunta?: boolean } = {}) {
  const e = { cuenta: 'c', tramite: 'alta', escenario: null as string | null, estado: 'confirmado', intento: 0, referencia: null as string | null, ...fila }
  const pasos: string[] = []
  const ok = (data: unknown) => Promise.resolve({ data, error: null })
  const mal = (message: string) => Promise.resolve({ data: null, error: { message } })
  const partes: Partes = {
    usuario: 'u', carteros: otras.carteros, puedeSalir: async () => !otras.demo,
    persona: { rpc: (f) => (f === 'lab_envio_puedo' ? ok({ ...e }) : mal(`no es de la persona: ${f}`)) },
    servidor: { rpc: (f, a) => {
      if (f === 'lab_envio_salir') {
        if (otras.puerta) return mal(otras.puerta)
        e.estado = 'no_se_sabe'; e.intento++; pasos.push('sale')
        return ok({ tramite: e.tramite, pruebas: e.pruebas, intento: e.intento, contenido: { dato: 1 }, referencia: null })
      }
      if (otras.noApunta) return mal('sin base')
      const r = a!.p_resultado as string
      pasos.push(r)
      if (r === 'no_salio') e.estado = 'confirmado'
      else if (['enviado', 'aceptado', 'rechazado'].includes(r)) e.estado = r
      return ok({ estado: e.estado })
    } },
  }
  return { partes, e, pasos }
}
const cartero = (mandar: Cartero['mandar']): Cartero => ({ mandar, consultar: async () => { throw new Error('caído') } })

describe('A1 · envíos laborales', () => {
  it('no hay ningún cartero de verdad, y sin él no se toca la base', async () => {
    expect(Object.keys(CARTEROS)).toEqual([])
    const m = montar({ pruebas: false })
    expect(await enviar(m.partes, 'x')).toMatchObject({ ok: false, http: 409, mensaje: expect.stringContaining('cerrados') })
    expect(await consultar(montar({ pruebas: false, estado: 'enviado' }).partes, 'x')).toMatchObject({ ok: false, http: 409 })
    expect(m.pasos).toEqual([])
    expect(m.e.estado).toBe('confirmado')
  })

  it.each([
    ['aceptado', ['sale', 'aceptado'], 'aceptado', true],
    ['tarda', ['sale', 'enviado'], 'enviado', true],
    ['rechazado', ['sale', 'rechazado'], 'rechazado', true],
    ['sin_respuesta', ['sale', 'no_se_sabe'], 'no_se_sabe', false],
    ['no_sale', ['sale', 'no_salio'], 'confirmado', false],
  ])('el doble, «%s»', async (escenario, pasos, estado, ok) => {
    const m = montar({ pruebas: true, escenario })
    expect(await enviar(m.partes, 'x')).toMatchObject({ ok, estado, http: 200 })
    expect(m.pasos).toEqual(pasos)
  })

  it('lo que tarda se consulta; lo que no consta sigue sin saberse y decide una persona', async () => {
    const tarda = montar({ pruebas: true, escenario: 'tarda', estado: 'enviado', intento: 1 })
    expect(await consultar(tarda.partes, 'x')).toMatchObject({ ok: true, estado: 'aceptado' })
    const corte = montar({ pruebas: true, escenario: 'sin_respuesta', estado: 'no_se_sabe', intento: 1 })
    expect(await consultar(corte.partes, 'x')).toMatchObject({ estado: 'no_se_sabe', mensaje: expect.stringContaining('no lo tiene') })
    expect(corte.pasos).toEqual(['no_consta'])
  })

  it('lo que no está confirmado no sale: ni lo que no se sabe, ni lo ya enviado', async () => {
    for (const estado of ['preparado', 'no_se_sabe', 'enviado', 'aceptado', 'rechazado', 'anulado']) {
      const m = montar({ pruebas: true, escenario: 'aceptado', estado })
      expect(await enviar(m.partes, 'x'), estado).toMatchObject({ ok: false, http: 409 })
      expect(m.pasos).toEqual([])
    }
  })

  it('con cartero de verdad: la puerta de la base y la demo lo paran antes de llamar', async () => {
    let llamadas = 0
    const carteros = { alta: cartero(async () => { llamadas++; return { resultado: 'aceptado', texto: 'Sí' } }) }
    expect(await enviar(montar({ pruebas: false }, { carteros, puerta: 'ENVIO_PUERTA_CERRADA' }).partes, 'x')).toMatchObject({ ok: false, http: 409 })
    expect(await enviar(montar({ pruebas: false }, { carteros, demo: true }).partes, 'x')).toMatchObject({ ok: false, http: 409 })
    expect(llamadas).toBe(0)
    // Una prueba nunca llega al de verdad, aunque exista
    expect(await enviar(montar({ pruebas: true, escenario: 'rechazado' }, { carteros }).partes, 'x')).toMatchObject({ estado: 'rechazado' })
    expect(llamadas).toBe(0)
  })

  it('un error cualquiera es «no se sabe», y solo NoHaSalido deja repetir', async () => {
    const corte = montar({ pruebas: false }, { carteros: { alta: cartero(async () => { throw new TypeError('fetch failed') }) } })
    expect(await enviar(corte.partes, 'x')).toMatchObject({ ok: false, estado: 'no_se_sabe' })
    const fuera = montar({ pruebas: false }, { carteros: { alta: cartero(async () => { throw new NoHaSalido('Sin certificado.') }) } })
    expect(await enviar(fuera.partes, 'x')).toMatchObject({ ok: false, estado: 'confirmado', mensaje: expect.stringContaining('se puede repetir') })
    const caido = montar({ pruebas: false, estado: 'enviado' }, { carteros: { alta: cartero(async () => { throw new Error() }) } })
    expect(await consultar(caido.partes, 'x')).toMatchObject({ ok: false, estado: 'enviado' })
    expect(caido.pasos).toEqual([])
  })

  it('si no se puede apuntar la respuesta, queda en «no se sabe»', async () => {
    const m = montar({ pruebas: true, escenario: 'aceptado' }, { noApunta: true })
    expect(await enviar(m.partes, 'x')).toMatchObject({ ok: false, estado: 'no_se_sabe', http: 500 })
    expect(m.e.estado).toBe('no_se_sabe')
  })
})
