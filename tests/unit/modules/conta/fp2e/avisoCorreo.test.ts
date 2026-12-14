// tests/unit/modules/conta/fp2e/avisoCorreo.test.ts
//
// FP2e · El envío de verdad del aviso de impagado: las puertas (nada a un cliente sin la empresa abierta por Julio; la
// prueba solo a quien pulsa; la demo al buzón de pruebas), el correo que sale y el registro de cada resultado.
// Todo inventado (T11): IBAN del banco 9999, correos de ejemplo.

import { describe, expect, it } from 'vitest'
import {
  componerAviso, envioRealAbierto, enviarAvisoRecobro, formasEnTexto, viasDeCatalogo, ENLACE_EN_PRUEBA,
  type EmpezadoRecobro, type Piezas, type Vias,
} from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'

const EMPRESA = '11111111-1111-1111-1111-111111111111'
const IBAN = 'ES0099990000000000007181'
const base = (x: Partial<EmpezadoRecobro> = {}): EmpezadoRecobro => ({
  envio: 'e-1', tabla: 'aviso', tipo: 'aviso', prueba: false, para: 'cliente@ejemplo.test', para_cliente: 'cliente@ejemplo.test',
  recibo: 'r-1', n: 1, de: 3, cliente: 'Cliente de Ejemplo, S.L.', empresa: 'Gestoría de Prueba Norte', mes: '2026-12', importe_cent: 5100,
  referencia: 'REC 2026-12/0003', iban: IBAN, suspension_dia: null, textos: null, gmail_desde: 'cobros@ejemplo.test', gmail_nombre: 'GESTORÍA NORTE',
  account_id: 'a-1', company_id: EMPRESA, ...x,
})
const SOLO_TRANSF: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }

function piezas(e: EmpezadoRecobro, x: Partial<Piezas> = {}) {
  const apuntes: { ok: boolean; motivo: string | null; asunto: string | null; enlace: string | null }[] = []
  const mandados: { para: string; asunto: string; texto: string; desdeNombre: string }[] = []
  const p: Piezas = {
    empezar: async () => ({ ok: true, e }),
    apuntar: async (_e, r) => { apuntes.push({ ok: r.ok, motivo: r.motivo, asunto: r.asunto, enlace: r.enlace }) },
    esDeVerdad: async () => true,
    abiertos: EMPRESA,
    vias: async () => SOLO_TRANSF,
    enlace: async () => 'a'.repeat(64),
    web: 'https://app.ejemplo.test',
    gmail: async (_emp, c) => { mandados.push(c); return { ok: true, id: 'g-1' } },
    buzonDePruebas: 'pruebas@ejemplo.test',
    ...x,
  }
  return { p, apuntes, mandados }
}

describe('FP2e · el correo que sale', () => {
  it('el aviso 1 de serie, con la transferencia, el IBAN entero y la referencia', () => {
    const c = componerAviso(base(), SOLO_TRANSF, null)
    // FP2g · El de los modelos: saldo pendiente total y la transferencia como bloque.
    expect(c.asunto).toBe('Recibo pendiente de pago · Gestoría de Prueba Norte')
    expect(c.texto).toContain('Hola, Cliente de Ejemplo, S.L.:')
    expect(c.texto).toContain('saldo pendiente con Gestoría de Prueba Norte de 51,00 €')
    expect(c.texto).toContain('Transferencia a:\nES00 9999 0000 0000 0000 7181 — Titular: Gestoría de Prueba Norte\nIndica en el concepto la referencia REC 2026-12/0003 y envíanos el justificante.')
    expect(c.texto).not.toMatch(/\{[a-z_]+\}/)
    expect(c.html).toContain('<p style=')
  })
  it('el último aviso con suspensión dice el día; el de suspensión es el suyo', () => {
    expect(componerAviso(base({ n: 3, suspension_dia: 18 }), SOLO_TRANSF, null).texto).toContain('nos veremos obligados a suspender temporalmente')
    expect(componerAviso(base({ tipo: 'suspension', n: 3, suspension_dia: 18 }), SOLO_TRANSF, null).asunto).toBe('Servicio suspendido por impago · Gestoría de Prueba Norte')
  })
  it('el texto propio de la empresa manda', () => {
    const c = componerAviso(base({ textos: { 1: { asunto: 'Pendiente {mes}', cuerpo: 'Hola {nombre}, paga {formas}.' } } }), SOLO_TRANSF, null)
    expect(c.asunto).toBe('Pendiente diciembre')
    expect(c.texto).toMatch(/^Hola Cliente de Ejemplo, S.L., paga por transferencia/)
  })
  it('{formas}: enlace, transferencia y, sin ninguna, que responda (nunca vacío)', () => {
    const d = { enlace: 'https://x.test/p', iban: IBAN, referencia: 'REC 2026-12/0003', mes: '2026-12' }
    expect(formasEnTexto({ tarjeta: true, bizum: true, transferencia: true, domiciliacion: false }, d)).toBe(
      'con tarjeta o Bizum, aquí: https://x.test/p o por transferencia a la cuenta ES00 9999 0000 0000 0000 7181, indicando la referencia «REC 2026-12/0003»')
    expect(formasEnTexto({ tarjeta: false, bizum: false, transferencia: false, domiciliacion: false }, d)).toBe('respondiendo a este correo y te decimos cómo')
    expect(formasEnTexto({ tarjeta: true, bizum: false, transferencia: false, domiciliacion: false }, { ...d, enlace: null })).toBe('respondiendo a este correo y te decimos cómo')
  })
  it('las vías del catálogo: solo encendida, en el aviso y lista', () => {
    expect(viasDeCatalogo({ formas: [
      { forma: 'transferencia', encendida: true, en_aviso: true, estado: 'lista' },
      { forma: 'tarjeta', encendida: true, en_aviso: true, estado: 'pruebas' },
      { forma: 'bizum', encendida: false, en_aviso: true, estado: 'lista' },
    ] })).toEqual({ tarjeta: false, bizum: false, transferencia: true, domiciliacion: false })
    expect(viasDeCatalogo(null)).toEqual({ tarjeta: false, bizum: false, transferencia: false, domiciliacion: false })
  })
})

describe('FP2e · las puertas', () => {
  it('la empresa abierta solo si está en RECOBRO_ENVIO_REAL', () => {
    expect(envioRealAbierto(null, EMPRESA)).toBe(false)
    expect(envioRealAbierto('', EMPRESA)).toBe(false)
    expect(envioRealAbierto(`otra, ${EMPRESA.toUpperCase()}`, EMPRESA)).toBe(true)
  })
  it('si la base dice que no, no sale nada ni se apunta', async () => {
    const { p, apuntes, mandados } = piezas(base(), { empezar: async () => ({ ok: false, porque: '«Reclamar solo» está apagado en esta empresa.' }) })
    expect(await enviarAvisoRecobro(p)).toEqual({ enviado: false, texto: 'No ha salido: «Reclamar solo» está apagado en esta empresa.' })
    expect(mandados).toEqual([])
    expect(apuntes).toEqual([])
  })
  it('a un cliente con la empresa cerrada: no sale, queda en fallo y se dice', async () => {
    const { p, apuntes, mandados } = piezas(base(), { abiertos: null })
    const r = await enviarAvisoRecobro(p)
    expect(r.enviado).toBe(false)
    expect(r.texto).toBe('No ha salido el aviso 1 de 3 a cliente@ejemplo.test: los avisos a clientes de esta empresa aún están cerrados (los abre Julio). Puedes mandarte una prueba.')
    expect(mandados).toEqual([])
    expect(apuntes).toHaveLength(1)
    expect(apuntes[0].ok).toBe(false)
  })
  it('la prueba sale con todo cerrado, solo a quien pulsa, marcada y sin crear el enlace', async () => {
    let enlaces = 0
    const e = base({ tabla: 'prueba', prueba: true, para: 'julio@ejemplo.test' })
    const { p, mandados, apuntes } = piezas(e, { abiertos: null, vias: async () => ({ ...SOLO_TRANSF, tarjeta: true }), enlace: async () => { enlaces++; return 'x' } })
    const r = await enviarAvisoRecobro(p)
    expect(r.enviado).toBe(true)
    expect(mandados).toHaveLength(1)
    expect(mandados[0].para).toBe('julio@ejemplo.test')
    expect(mandados[0].asunto).toMatch(/^\[PRUEBA\] /)
    expect(mandados[0].texto).toContain('De verdad iría a cliente@ejemplo.test')
    expect(mandados[0].texto).toContain(ENLACE_EN_PRUEBA)
    expect(enlaces).toBe(0)
    expect(r.texto).toBe('Prueba enviada a julio@ejemplo.test (el aviso 1 de 3, desde cobros@ejemplo.test). No le ha llegado nada a Cliente de Ejemplo, S.L. y no cuenta en el calendario.')
    expect(apuntes[0].ok).toBe(true)
  })
  it('en la demo, solo al buzón de pruebas', async () => {
    const { p, mandados } = piezas(base(), { esDeVerdad: async () => false, abiertos: null })
    expect((await enviarAvisoRecobro(p)).enviado).toBe(true)
    expect(mandados[0].para).toBe('pruebas@ejemplo.test')
  })
})

describe('FP2e · el envío de verdad', () => {
  it('sale desde la dirección comprobada, con el nombre visible y el enlace del recibo', async () => {
    const { p, mandados, apuntes } = piezas(base(), { vias: async () => ({ ...SOLO_TRANSF, bizum: true }) })
    const r = await enviarAvisoRecobro(p)
    expect(r).toMatchObject({ enviado: true, para: 'cliente@ejemplo.test' })
    expect(r.texto).toBe('Enviado el aviso 1 de 3 a Cliente de Ejemplo, S.L. (cliente@ejemplo.test), desde cobros@ejemplo.test. Queda apuntado en el recibo.')
    expect(mandados[0].desdeNombre).toBe('GESTORÍA NORTE')
    expect(mandados[0].texto).toContain(`Con Bizum, aquí:\nhttps://app.ejemplo.test/pagar.html?t=${'a'.repeat(64)}`)
    expect(apuntes[0]).toMatchObject({ ok: true, enlace: 'a'.repeat(64) })
  })
  it('la suspensión dice que el recibo queda suspendido', async () => {
    const { p } = piezas(base({ tabla: 'suspension', tipo: 'suspension', n: 3, suspension_dia: 18 }))
    expect((await enviarAvisoRecobro(p)).texto).toBe('Enviado el aviso de suspensión a Cliente de Ejemplo, S.L. (cliente@ejemplo.test), desde cobros@ejemplo.test. El recibo queda «Servicio suspendido».')
  })
  it('un límite de Gmail: no ha salido, en fallo y para la tanda', async () => {
    const { p, apuntes } = piezas(base(), { gmail: async () => ({ ok: false, tipo: 'limite', porque: 'Gmail ha puesto un límite de envíos a esta cuenta por ahora' }) })
    const r = await enviarAvisoRecobro(p)
    expect(r).toMatchObject({ enviado: false, limite: true })
    expect(apuntes[0].ok).toBe(false)
  })
  it('un corte a mitad: no se sabe si ha salido, se dice dónde mirar y queda en fallo', async () => {
    const { p, apuntes } = piezas(base(), { gmail: async () => { throw new Error('red caída') } })
    const r = await enviarAvisoRecobro(p)
    expect(r.texto).toBe('No se sabe si ha salido el aviso 1 de 3: red caída. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.')
    expect(apuntes[0].ok).toBe(false)
  })
})
