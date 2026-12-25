// 25/12 · Qué fallos del envío son pasajeros o de la empresa (_shared/facturaQboEnviar.ts, _shared/gmail), y que la base los cuenta igual.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { accesoGmail, enviarPorGmail, FalloGmail } from '../../../../../supabase/functions/_shared/gmail/gmail'
import { FALLO_PASAJERO } from '../../../../../supabase/functions/_shared/facturaQboEnviar'

const contesta = (estado: number, cuerpo: unknown) => (async () => new Response(JSON.stringify(cuerpo), { status: estado })) as unknown as typeof fetch
const correo = { desde: 'a@ejemplo.test', desdeNombre: null, para: 'b@ejemplo.test', responderA: null, asunto: 'x', texto: 'x', html: 'x', adjunto: null, clave: 'c' }

describe('fallos pasajeros del envío', () => {
  it('Google no contesta: el permiso (5xx, 429) y un 503 de Gmail se pueden repetir; otro 5xx suyo no dice si ha salido', async () => {
    const pasa = async (estado: number) => await accesoGmail(contesta(estado, {}), { clientId: 'i', clave: 'k' }, 'r').then(() => null, (e: FalloGmail) => e.pasajero)
    expect([await pasa(503), await pasa(429), await pasa(400)]).toEqual([true, true, false])
    const gmail = async (estado: number) => { const r = await enviarPorGmail(contesta(estado, {}), 't', correo); return r.ok ? null : r.pasajero ? 'pasajero' : r.dudoso ? 'dudoso' : 'no' }
    expect([await gmail(500), await gmail(503), await gmail(502), await gmail(504), await gmail(400)]).toEqual(['dudoso', 'pasajero', 'dudoso', 'dudoso', 'no'])
  })
  it('la base y el servidor cuentan los mismos', () => {
    const sql = readFileSync('supabase/migrations/20261225T2200_9i563i_espera_y_envio_automatico.sql', 'utf8')
    expect(sql).toContain(`!~ '${FALLO_PASAJERO.source}'`)
  })
})
