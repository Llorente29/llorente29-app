import { describe, expect, it } from 'vitest'
import {
  ajustesValidos, avisosDeHoy, calendario, proximoDiaDelMes, textoAjustes, type ReciboEnRecobro,
} from '../../../../../supabase/functions/_shared/cobros/recobro'
import {
  CLAVE_SUSPENSION, errorDeTexto, FIRME_CON_SUSPENSION, TEXTOS_DE_SERIE, textoDeSerie, textoDelAviso, vistaPrevia,
} from '../../../../../supabase/functions/_shared/cobros/textosAviso'

const ANNY = { cadaDias: 3, avisos: 3, suspensionDia: 18 }

describe('FP2d · el día de suspensión en el calendario', () => {
  it('el próximo día del mes, este mes o el siguiente (y cambia de año)', () => {
    expect(proximoDiaDelMes('2026-12-13', 18)).toBe('2026-12-18')
    expect(proximoDiaDelMes('2026-12-18', 18)).toBe('2026-12-18')
    expect(proximoDiaDelMes('2026-12-29', 18)).toBe('2027-01-18')
    expect(proximoDiaDelMes('2027-01-31', 28)).toBe('2027-02-28')
  })
  it('devuelto el 04/12: avisos el 04, 07 y 10, y la suspensión el 18/12 (no el 13, que sería «lo decide»)', () => {
    const base = { devueltoEl: '2026-12-04', ajustes: ANNY, parada: null } as const
    const tres = ['2026-12-04', '2026-12-07', '2026-12-10']
    const c13 = calendario({ ...base, hoy: '2026-12-13', avisosEnviados: tres })
    expect(c13.tocaHoy).toBeNull()
    expect(c13.siguiente).toEqual({ paso: { tipo: 'suspension' }, el: '2026-12-18' })
    expect(c13.frase).toContain('toca la suspensión del servicio')
    const c18 = calendario({ ...base, hoy: '2026-12-18', avisosEnviados: tres })
    expect(c18.tocaHoy).toEqual({ tipo: 'suspension' })
    expect(c18.frase).toContain('sale cuando la confirméis')
  })
  it('devuelto el 20/12: los avisos acaban el 26 y la suspensión pasa al 18 del mes siguiente', () => {
    const c = calendario({ devueltoEl: '2026-12-20', hoy: '2026-12-29', ajustes: ANNY, parada: null, avisosEnviados: ['2026-12-20', '2026-12-23', '2026-12-26'] })
    expect(c.siguiente?.el).toBe('2027-01-18')
  })
  it('si un aviso se confirmó tarde, la suspensión espera cadaDias después del último', () => {
    const c = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-16', ajustes: ANNY, parada: null, avisosEnviados: ['2026-12-04', '2026-12-07', '2026-12-16'] })
    expect(c.siguiente?.el).toBe('2027-01-18')
  })
  it('sin día de suspensión, como antes: lo decide', () => {
    const c = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-13', ajustes: { cadaDias: 3, avisos: 3 }, parada: null, avisosEnviados: ['2026-12-04', '2026-12-07', '2026-12-10'] })
    expect(c.tocaHoy).toEqual({ tipo: 'decide_qbo' })
  })
  it('parado (ha pagado o dice que ha pagado): no hay suspensión', () => {
    const c = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-18', ajustes: ANNY, parada: 'dice_que_ha_pagado', avisosEnviados: ['2026-12-04', '2026-12-07', '2026-12-10'] })
    expect(c.tocaHoy).toBeNull()
  })
  it('valida el día (1–28) y lo dice en palabras', () => {
    expect(ajustesValidos(ANNY)).toBeNull()
    expect(ajustesValidos({ ...ANNY, suspensionDia: 31 })).toMatch(/del 1 al 28/)
    expect(ajustesValidos({ ...ANNY, suspensionDia: null })).toBeNull()
    expect(textoAjustes(ANNY)).toBe('2 avisos: los días 0 y 3. El último aviso es la suspensión del servicio: si sigue sin pagar, sale el día 18 del mes.')
  })
  it('la lista de hoy separa las suspensiones de los avisos', () => {
    const r: ReciboEnRecobro = {
      reciboId: 'r1', cliente: 'Cliente de ejemplo', emisor: 'Tu empresa', mes: '2026-12', devueltoCent: 5000, devueltoEl: '2026-12-04',
      parada: null, avisosEnviados: ['2026-12-04', '2026-12-07', '2026-12-10'],
    }
    const h = avisosDeHoy([r], '2026-12-18', ANNY)
    expect(h.avisos).toEqual([])
    expect(h.suspender).toEqual(['r1'])
    expect(h.decideQbo).toEqual([])
  })
})

describe('FP2d · el aviso de suspensión y los textos de serie', () => {
  it('los cuatro de serie y el firme con suspensión son válidos', () => {
    for (const t of Object.values(TEXTOS_DE_SERIE)) expect(errorDeTexto(t)).toBeNull()
    expect(errorDeTexto(FIRME_CON_SUSPENSION, true)).toBeNull()
  })
  it('con suspensión, el firme de serie dice el día; sin ella, no la menciona', () => {
    expect(textoDeSerie(3, 3, true)).toBe(FIRME_CON_SUSPENSION)
    expect(textoDeSerie(3, 3, false).cuerpo).not.toContain('suspend')
    expect(textoDeSerie(CLAVE_SUSPENSION, 3).asunto).toContain('Servicio suspendido')
  })
  it('{dia_suspension} solo vale con suspensión', () => {
    const t = { asunto: 'A', cuerpo: 'El día {dia_suspension}. {formas}' }
    expect(errorDeTexto(t, true)).toBeNull()
    expect(errorDeTexto(t, false)).toMatch(/dia_suspension/)
  })
  it('el texto propio de la suspensión manda sobre el de serie', () => {
    expect(textoDelAviso({ suspension: { asunto: 'Suspendido', cuerpo: 'Paga {formas}' } }, CLAVE_SUSPENSION, 3).asunto).toBe('Suspendido')
  })
  it('la vista previa del urgente con suspensión avisa de la suspensión (FP2g: el aviso 3 de los modelos)', () => {
    const v = vistaPrevia(FIRME_CON_SUSPENSION, 'Mi despacho', 'por transferencia', 18)
    expect(v.asunto).toBe('URGENTE · Aviso de cobro y posible suspensión del servicio')
    expect(v.cuerpo).toContain('suspender temporalmente la prestación de nuestros servicios')
    expect(v.cuerpo).not.toMatch(/\{[a-z_]+\}/)
  })
})
