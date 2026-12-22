// R24 · paso 2 · El recobro por calendario (_shared/cobros/recobro.ts). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  AJUSTES_DE_SERIE, ajustesValidos, avisosNormales, avisosDeHoy, calendario, diaDecideQbo, diasDeLosAvisos, importeEnlaceCent, puedeSalir, RECARGO_DEVUELTO,
  textoAjustes, textoAviso, textoConfirmar, type EntradaCalendario, type ReciboEnRecobro,
} from '../../../../../supabase/functions/_shared/cobros/recobro'

const base = (x: Partial<EntradaCalendario> = {}): EntradaCalendario => ({ devueltoEl: '2026-11-04', hoy: '2026-11-04', ajustes: AJUSTES_DE_SERIE, parada: null, avisosEnviados: [], ...x })

describe('R24 · el calendario: 3 avisos cada 3 días y el día 9 lo decide QBO', () => {
  it('de serie: días 0, 3 y 6, y el 9', () => {
    expect(diasDeLosAvisos(AJUSTES_DE_SERIE)).toEqual([0, 3, 6])
    expect(diaDecideQbo(AJUSTES_DE_SERIE)).toBe(9)
    expect(textoAjustes(AJUSTES_DE_SERIE)).toBe('3 avisos: los días 0, 3 y 6. El día 9, lo decide QBO.')
  })
  it('día 0: toca el aviso 1, y sale cuando lo confirméis', () => {
    const c = calendario(base())
    expect([c.dia, c.tocaHoy, c.siguiente]).toEqual([0, { tipo: 'aviso', n: 1 }, { paso: { tipo: 'aviso', n: 1 }, el: '2026-11-04' }])
    expect(c.frase).toBe('Devuelto hace 0 días. Sin avisos todavía. Hoy toca el aviso 1 de 3: sale cuando lo confirméis.')
  })
  it('enviado el 1 el día 0: el día 2 dice «Mañana toca el aviso 2 de 3»', () => {
    const c = calendario(base({ hoy: '2026-11-06', avisosEnviados: ['2026-11-04'] }))
    expect(c.tocaHoy).toBeNull()
    expect(c.frase).toBe('Enviados 1 de 3 avisos (el último, el 04/11). Mañana toca el aviso 2 de 3.')
  })
  it('los tres enviados a su día: el día 9 pasa a «Lo decide QBO», y nada más', () => {
    const hechos = ['2026-11-04', '2026-11-07', '2026-11-10']
    expect(calendario(base({ hoy: '2026-11-12', avisosEnviados: hechos })).frase).toContain('Mañana pasa a «Lo decide QBO».')
    const c = calendario(base({ hoy: '2026-11-13', avisosEnviados: hechos }))
    expect(c.tocaHoy).toEqual({ tipo: 'decide_qbo' })
    expect(c.frase).toContain('Ya no hay más avisos: lo decide QBO.')
  })
  it('sin reintento por GoCardless: ningún paso del calendario es un reintento', () => {
    const vistos = new Set<string>()
    let enviados: string[] = []
    for (let d = 0; d <= 12; d++) {
      const hoy = `2026-11-${String(4 + d).padStart(2, '0')}`
      const c = calendario(base({ hoy, avisosEnviados: enviados }))
      if (c.tocaHoy) { vistos.add(c.tocaHoy.tipo); if (c.tocaHoy.tipo === 'aviso') enviados = [...enviados, hoy] }
    }
    expect([...vistos]).toEqual(['aviso', 'decide_qbo'])
    expect(enviados).toEqual(['2026-11-04', '2026-11-07', '2026-11-10'])
  })
  it('un aviso sin confirmar sigue tocando al día siguiente, solo uno; y el siguiente se corre', () => {
    // El 1 no se confirmó hasta el día 2: el 2 no toca el día 3, sino el 5.
    expect(calendario(base({ hoy: '2026-11-05' })).tocaHoy).toEqual({ tipo: 'aviso', n: 1 })
    const c = calendario(base({ hoy: '2026-11-07', avisosEnviados: ['2026-11-06'] }))
    expect([c.tocaHoy, c.siguiente?.el]).toEqual([null, '2026-11-09'])
    // Muchos días sin confirmar: toca uno, no tres de golpe.
    expect(calendario(base({ hoy: '2026-11-20' })).tocaHoy).toEqual({ tipo: 'aviso', n: 1 })
  })
  it('con otros ajustes (Ajustes › Cobros), el calendario los sigue', () => {
    const a = { cadaDias: 5, avisos: 2 }
    expect(diasDeLosAvisos(a)).toEqual([0, 5])
    expect(diaDecideQbo(a)).toBe(10)
    expect(calendario(base({ hoy: '2026-11-09', ajustes: a, avisosEnviados: ['2026-11-04'] })).tocaHoy).toEqual({ tipo: 'aviso', n: 2 })
    expect(textoAjustes({ cadaDias: 3, avisos: 1 })).toBe('1 aviso: el día 0. El día 3, lo decide QBO.')
  })
})

describe('R24 · el calendario se para', () => {
  it('por el pago, por «Dice que ha pagado» y por la pausa: nada toca y lo dice', () => {
    for (const [parada, texto] of [['pagado', 'ha entrado el pago'], ['dice_que_ha_pagado', 'dice que ha pagado'], ['pausado', 'QBO lo ha pausado']] as const) {
      const c = calendario(base({ hoy: '2026-11-07', parada }))
      expect([c.tocaHoy, c.siguiente]).toEqual([null, null])
      expect(c.frase).toContain(texto)
    }
  })
})

describe('R24 · los ajustes', () => {
  it('los de serie valen; fuera de 1–15 días o 1–5 avisos, no', () => {
    expect(ajustesValidos(AJUSTES_DE_SERIE)).toBeNull()
    expect(ajustesValidos({ cadaDias: 0, avisos: 3 })).toBe('Entre aviso y aviso, de 1 a 15 días.')
    expect(ajustesValidos({ cadaDias: 3, avisos: 9 })).toBe('De 1 a 5 avisos.')
    expect(ajustesValidos({ cadaDias: 2.5, avisos: 3 })).not.toBeNull()
  })
})

describe('R24 · el recargo por devuelto, dentro del enlace', () => {
  it('concepto 0018: 1,65 € + IVA 21 % = 2,00 €', () => {
    expect(RECARGO_DEVUELTO.concepto).toBe('0018')
    expect(RECARGO_DEVUELTO.baseCent + RECARGO_DEVUELTO.ivaCent).toBe(RECARGO_DEVUELTO.totalCent)
    expect(Math.round(RECARGO_DEVUELTO.baseCent * RECARGO_DEVUELTO.ivaPct / 100)).toBe(RECARGO_DEVUELTO.ivaCent)
    expect(importeEnlaceCent(4840)).toBe(5040)
  })
})

describe('R24 · la lista de hoy: preparada, sin mandar', () => {
  const r = (x: Partial<ReciboEnRecobro>): ReciboEnRecobro => ({ reciboId: 'r', cliente: 'Cliente Ejemplo, S.L.', emisor: 'Emisor Ejemplo', mes: '2026-11', devueltoCent: 4840, devueltoEl: '2026-11-04', parada: null, avisosEnviados: [], ...x })
  const recibos = [
    r({ reciboId: 'a', cliente: 'Zeta Ejemplo' }),
    r({ reciboId: 'b', cliente: 'Alfa Ejemplo', devueltoCent: 12100, devueltoEl: '2026-11-01', avisosEnviados: ['2026-11-01'] }),
    r({ reciboId: 'c', cliente: 'Pagado Ejemplo', parada: 'pagado' }),
    r({ reciboId: 'd', cliente: 'Hecho Ejemplo', devueltoEl: '2026-10-20', avisosEnviados: ['2026-10-20', '2026-10-23', '2026-10-26'] }),
  ]
  it('«Hoy tocan N avisos», con su vista previa y el importe con el recargo', () => {
    const h = avisosDeHoy(recibos, '2026-11-04', AJUSTES_DE_SERIE)
    expect(h.frase).toBe('Hoy tocan 2 avisos. No sale ninguno hasta que lo confirméis.')
    expect(h.avisos.map((a) => [a.cliente, a.n, a.enlaceCent])).toEqual([['Alfa Ejemplo', 2, 12300], ['Zeta Ejemplo', 1, 5040]])
    expect(h.decideQbo).toEqual(['d'])
    expect(h.avisos[1].vistaPrevia).toBe('Hola. El recibo de noviembre (48,40 €) nos ha llegado devuelto. Puedes pagarlo aquí, con tarjeta, en un minuto: [enlace]. El total es 50,40 €: incluye 2,00 € de gastos de devolución. Gracias, Emisor Ejemplo.')
    expect(h.avisos[0].vistaPrevia).toContain('Es el aviso 2 de 3.')
  })
  it('la pregunta antes de lanzar dice cuántos, a quién y cuánto', () => {
    const h = avisosDeHoy(recibos, '2026-11-04', AJUSTES_DE_SERIE)
    expect(textoConfirmar(h.avisos)).toBe('¿Enviar 2 avisos a 2 clientes? Les llegan enlaces de pago por 173,40 € en total.')
    expect(textoConfirmar(h.avisos.slice(1))).toBe('¿Enviar el aviso a Zeta Ejemplo? Le llega un enlace de pago de 50,40 €.')
    expect(avisosDeHoy([], '2026-11-04', AJUSTES_DE_SERIE).frase).toBe('Hoy no toca ningún aviso.')
  })
})

describe('R24 · nada sale sin confirmación, y nada con «Reclamar solo» apagado', () => {
  it('apagado: no sale ni confirmado; encendido: solo con la confirmación de una persona', () => {
    expect(puedeSalir({ reclamarSolo: false, confirmadoPor: null }).si).toBe(false)
    const apagado = puedeSalir({ reclamarSolo: false, confirmadoPor: 'Persona de QBO' })
    expect(apagado.si).toBe(false)
    expect(apagado.porque).toBe('«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende Julio en Ajustes › Cobros.')
    expect(puedeSalir({ reclamarSolo: true, confirmadoPor: null }).si).toBe(false)
    expect(puedeSalir({ reclamarSolo: true, confirmadoPor: '  ' }).si).toBe(false)
    expect(puedeSalir({ reclamarSolo: true, confirmadoPor: 'Persona de QBO' })).toEqual({ si: true, porque: 'Confirmado por Persona de QBO.' })
  })
})

describe('FP2b · textoAviso con las formas encendidas', () => {
  const r = { emisor: 'Gestoría de Prueba Norte', mes: '2026-12', devueltoCent: 27830, recargoCent: 200, referencia: 'REC 2026-12/0003' }
  it('enlace con tarjeta y Bizum, y transferencia con referencia', () => {
    const t = textoAviso(r, 1, 3, { tipo: 'formas', tarjeta: true, bizum: true, iban: 'ES0099990000000000007181' })
    expect(t).toContain('con tarjeta o Bizum, aquí: [enlace], o por transferencia a la cuenta ES0099990000000000007181, indicando la referencia «REC 2026-12/0003»')
    expect(t).toContain('280,30 €')
  })
  it('solo transferencia: sin enlace', () => {
    const t = textoAviso(r, 1, 3, { tipo: 'formas', tarjeta: false, bizum: false, iban: 'ES0099990000000000007181' })
    expect(t).not.toContain('[enlace]')
  })
  it('el aviso sin tarjeta ni Bizum cuenta como «falta el TPV»', () => {
    const rec = [{ reciboId: 'a', cliente: 'Ejemplo', ...r, devueltoEl: '2026-11-01', parada: null, avisosEnviados: [] }] as never
    const h = avisosDeHoy(rec, '2026-11-04', AJUSTES_DE_SERIE, { tipo: 'formas', tarjeta: false, bizum: false, iban: 'ES0099990000000000007181' })
    expect(h.avisos[0]?.faltaTpv).toBe(true)
  })
})

describe('CAL3 · con día de suspensión, el último aviso es la suspensión (día 18)', () => {
  const aj = { ...AJUSTES_DE_SERIE, suspensionDia: 18 }
  it('de 3 avisos, 2 son avisos (días 0 y 3) y el 3.º es la suspensión', () => {
    expect(avisosNormales(aj)).toBe(2)
    expect(avisosNormales(AJUSTES_DE_SERIE)).toBe(3)
    expect(diasDeLosAvisos(aj)).toEqual([0, 3])
  })
  it('devuelto el 04/12, avisos el 04 y el 07: tras el 2.º toca la suspensión el 18/12', () => {
    const c = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-10', ajustes: aj, parada: null, avisosEnviados: ['2026-12-04', '2026-12-07'] })
    expect(c.tocaHoy).toBeNull()
    expect(c.siguiente).toEqual({ paso: { tipo: 'suspension' }, el: '2026-12-18' })
    const hoy = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-18', ajustes: aj, parada: null, avisosEnviados: ['2026-12-04', '2026-12-07'] })
    expect(hoy.tocaHoy).toEqual({ tipo: 'suspension' })
  })
  it('no sale un 3.er aviso normal: tras el 2.º ya no toca ningún aviso', () => {
    const c = calendario({ devueltoEl: '2026-12-04', hoy: '2026-12-12', ajustes: aj, parada: null, avisosEnviados: ['2026-12-04', '2026-12-07'] })
    expect(c.siguiente?.paso.tipo).toBe('suspension')
  })
})

describe('CAL3 · tono y validación con suspensión', () => {
  it('con suspensión, el último aviso normal (2 de 3) es el firme con suspensión', async () => {
    const { textoDeSerie, FIRME_CON_SUSPENSION } = await import('../../../../../supabase/functions/_shared/cobros/textosAviso')
    expect(textoDeSerie(2, 3, true)).toBe(FIRME_CON_SUSPENSION)
    expect(textoDeSerie(2, 3, false)).not.toBe(FIRME_CON_SUSPENSION)
  })
  it('con día de suspensión hacen falta 2 avisos o más', () => {
    expect(ajustesValidos({ ...AJUSTES_DE_SERIE, avisos: 1, suspensionDia: 18 })).toMatch(/al menos 2/)
    expect(ajustesValidos({ ...AJUSTES_DE_SERIE, avisos: 2, suspensionDia: 18 })).toBeNull()
  })
})
