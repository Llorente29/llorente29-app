// R24 · paso 3 · Lo que pinta «Impagados» (src/modules/conta/gestoria/r24/impagados.ts): las columnas, la lista de hoy, la
// pregunta antes de enviar y «Reclamar». Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { bloqueoDe, columnaDe, lineasDe, listaDeHoy, preguntaLista, puedeReclamar, siNoPaga, totalDebe } from '@/modules/conta/gestoria/r24/impagados'
import type { DatosRecobro, ReciboImpagado } from '@/modules/conta/services/recobroService'

const recibo = (x: Partial<ReciboImpagado> = {}): ReciboImpagado => ({
  id: 'r1', partyId: 'p1', cliente: 'Cliente Uno, S.L.', mes: '2026-11', estado: 'devuelto', devueltoCent: 4840, otraViaCent: 0, otraVia: null, otraViaEl: null, sinCargo: false, devueltoEl: '2026-11-28',
  motivo: 'Fondos insuficientes', correo: 'uno@ejemplo.test', correoVale: true, parada: null, paradaPor: null, avisos: [], enlace: null, ...x,
})
const datos = (recibos: ReciboImpagado[], x: Partial<DatosRecobro['ajustes']> = {}, faltaTpv: string | null = null, faltaGmail: string | null = null): DatosRecobro => ({
  hoy: '2026-11-30', empresa: 'Gestoría de Prueba', empresaCorreo: null, esAdmin: true, faltaTpv, faltaGmail, gmailDesde: faltaGmail ? null : 'cobros@ejemplo.test',
  ajustes: { cadaDias: 3, avisos: 3, reclamarSolo: true, reclamarSoloAt: null, reclamarSoloPor: null, asunto: null, cuerpo: null, cambiadoAt: null, cambiadoPor: null, ...x },
  recibos,
})
const enviado = (el: string, n: number) => ({ n, de: 3, estado: 'enviado' as const, el, at: `${el}T09:00:00Z`, quien: 'Persona', para: 'uno@ejemplo.test', motivo: null, aMano: false })

describe('R24c · las columnas de la maqueta', () => {
  it('por avisar, enlace enviado, dice que ha pagado, pagado e incobrable', () => {
    expect(columnaDe(recibo())).toBe('por_avisar')
    expect(columnaDe(recibo({ estado: 'reclamado', avisos: [enviado('2026-11-28', 1)] }))).toBe('enviado')
    expect(columnaDe(recibo({ parada: 'dice_que_ha_pagado' }))).toBe('dice_pagado')
    expect(columnaDe(recibo({ enlace: { estado: 'banco_dice_pagado', totalCent: 5040, bancoDiceAt: '2026-11-29T10:00:00Z', pagadoAt: null, pagadoRef: null } }))).toBe('dice_pagado')
    expect(columnaDe(recibo({ estado: 'pagado' }))).toBe('pagado')
    expect(columnaDe(recibo({ estado: 'incobrable' }))).toBe('incobrable')
  })
  it('la línea de cómo va: el siguiente aviso y su día; el día 9, lo decide QBO', () => {
    const d = datos([])
    expect(lineasDe(recibo({ estado: 'reclamado', avisos: [enviado('2026-11-28', 1)] }), d).detalle).toBe('Aviso 1 de 3 enviado · el 01/12, aviso 2')
    const tarde = recibo({ estado: 'reclamado', devueltoEl: '2026-11-21', avisos: [enviado('2026-11-21', 1), enviado('2026-11-24', 2), enviado('2026-11-27', 3)] })
    expect(lineasDe(tarde, d)).toMatchObject({ detalle: 'Ya no hay más avisos: lo decide QBO', tono: 'mal' })
    expect(totalDebe(datos([recibo(), recibo({ id: 'r2', estado: 'pagado' })]))).toBe(4840)
  })
})

describe('R24c · la lista de hoy y su confirmación', () => {
  it('tocan los que tocan; sin correo en la ficha no entra en el envío y se dice', () => {
    const d = datos([recibo({ devueltoEl: '2026-11-30' }), recibo({ id: 'r2', cliente: 'Cliente Dos', correo: null, correoVale: false, devueltoEl: '2026-11-30' }),
      recibo({ id: 'r3', cliente: 'Cliente Tres', estado: 'reclamado', devueltoEl: '2026-11-29', avisos: [enviado('2026-11-29', 1)] })])
    const h = listaDeHoy(d)
    expect(h.avisos.map((a) => a.reciboId)).toEqual(['r1'])
    expect(h.sinPoder).toEqual([{ reciboId: 'r2', cliente: 'Cliente Dos', porque: 'Falta el correo en su ficha' }])
    expect(h.frase).toBe('Hoy toca 1 aviso. No sale ninguno hasta que lo confirméis.')
    expect(h.avisos[0].texto).toContain('50,40 €')
    expect(h.avisos[0].texto).toContain('[enlace de pago]')
    const q = preguntaLista(h.avisos)
    expect(q.pregunta).toBe('¿Enviar el aviso a Cliente Uno, S.L.? Le llega un enlace de pago de 50,40 €.')
    expect(q.quienes).toEqual(['Cliente Uno, S.L. · aviso 1 de 3 · 50,40 € · uno@ejemplo.test'])
  })
  it('dos: cuántos, a cuántos clientes y por cuánto', () => {
    const d = datos([recibo({ devueltoEl: '2026-11-30' }), recibo({ id: 'r2', cliente: 'Cliente Dos', devueltoCent: 12100, devueltoEl: '2026-11-30', correo: 'dos@ejemplo.test' })])
    expect(preguntaLista(listaDeHoy(d).avisos).pregunta).toBe('¿Enviar 2 avisos a 2 clientes? Les llegan enlaces de pago por 173,40 € en total.')
  })
  it('parado o «el banco dice que ha pagado»: no toca', () => {
    const d = datos([recibo({ devueltoEl: '2026-11-30', parada: 'pausado' }), recibo({ id: 'r2', devueltoEl: '2026-11-30', enlace: { estado: 'banco_dice_pagado', totalCent: 5040, bancoDiceAt: null, pagadoAt: null, pagadoRef: null } })])
    expect(listaDeHoy(d).avisos).toHaveLength(0)
  })
})

describe('R24c · la deuda real: lo pagado por otra vía no se reclama', () => {
  const pagado = recibo({ id: 'r9', cliente: 'Cliente Pagado', devueltoCent: 7260, otraViaCent: 7260, otraVia: 'transferencia', otraViaEl: '2026-11-19', devueltoEl: '2026-11-30' })
  it('pagado por transferencia: va a «Pagado», no cuenta en «Te deben», no toca hoy y no se puede reclamar', () => {
    const d = datos([recibo({ devueltoEl: '2026-11-30' }), pagado])
    expect(columnaDe(pagado)).toBe('pagado')
    expect(lineasDe(pagado, d)).toMatchObject({ detalle: 'Pagado por transferencia el 19/11: no se le reclama', tono: 'bien' })
    expect(totalDebe(d)).toBe(4840)
    expect(listaDeHoy(d).avisos.map((a) => a.reciboId)).toEqual(['r1'])
    expect(puedeReclamar(pagado, d)).toEqual({ si: false, porque: 'Ya lo ha pagado por transferencia: no se le reclama.' })
  })
  it('pagado en parte: se reclama solo el resto, y el enlace es el resto más 2,00 €', () => {
    const parte = recibo({ devueltoCent: 12100, otraViaCent: 6050, otraVia: 'traspaso', devueltoEl: '2026-11-30' })
    const d = datos([parte])
    expect(totalDebe(d)).toBe(6050)
    expect(lineasDe(parte, d).detalle).toBe('Devolvió 121,00 € y ya ha pagado 60,50 € por traspaso: debe el resto')
    expect(listaDeHoy(d).avisos[0].enlaceCent).toBe(6250)
  })
})

describe('R24c · por el Gmail de la empresa (el de las facturas)', () => {
  it('sin el Gmail conectado y comprobado: no deja enviar y lo dice; con él, nada que decir', () => {
    const falta = 'Los avisos salen desde el Gmail de la empresa, el mismo de las facturas, y aún no está conectado.'
    expect(bloqueoDe(datos([], {}, null, falta))).toBe(falta)
    expect(puedeReclamar(recibo(), datos([], {}, null, falta)).porque).toBe(falta)
    expect(bloqueoDe(datos([]))).toBeNull()
    expect(bloqueoDe(datos([], { reclamarSolo: false }, null, falta))).toMatch(/«Reclamar solo» está apagado/)
  })
})

describe('R24c · «Reclamar» para uno', () => {
  it('apagado, sin TPV, sin correo, dos el mismo día o agotados: no, con su porqué', () => {
    expect(puedeReclamar(recibo(), datos([], { reclamarSolo: false })).porque).toMatch(/«Reclamar solo» está apagado/)
    expect(puedeReclamar(recibo(), datos([], {}, 'Falta el TPV de QBO en Ajustes › Cobros.')).porque).toBe('Falta el TPV de QBO en Ajustes › Cobros.')
    expect(puedeReclamar(recibo({ correoVale: false }), datos([])).porque).toBe('Falta el correo en su ficha.')
    expect(puedeReclamar(recibo({ avisos: [enviado('2026-11-30', 1)] }), datos([])).porque).toMatch(/nunca dos el mismo día/)
    expect(puedeReclamar(recibo({ avisos: [enviado('2026-11-20', 1), enviado('2026-11-23', 2), enviado('2026-11-26', 3)] }), datos([])).porque).toMatch(/lo decide QBO/)
    expect(puedeReclamar(recibo(), datos([]))).toEqual({ si: true, porque: '' })
  })
  it('«Si no paga»: cada 3 días, 3 avisos (lo de Ajustes)', () => {
    expect(siNoPaga(datos([]))).toBe('cada 3 días, 3 avisos')
    expect(siNoPaga(datos([], { cadaDias: 1, avisos: 1 }))).toBe('cada 1 día, 1 aviso')
  })
})
