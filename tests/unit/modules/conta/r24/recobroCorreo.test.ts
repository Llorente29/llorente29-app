// R24 · paso 3 · El correo del aviso (_shared/cobros/recobroCorreo.ts) y su envío (_shared/cobros/recobroEnviar.ts) por el
// Gmail de la empresa, SIMULADO: nunca sale un correo ni se genera un enlace de verdad. Datos inventados (T11).
import { describe, expect, it, vi } from 'vitest'
import { correoRecobro, CUERPO_DE_SERIE, eurosCent, fraseDelAviso, marcaMala, mesEnPalabras, textoNoVale } from '../../../../../supabase/functions/_shared/cobros/recobroCorreo'
import { enviarAvisoRecobro, type Empezado, type Piezas } from '../../../../../supabase/functions/_shared/cobros/recobroEnviar'

const datos = { cliente: 'Cliente de Ejemplo, S.L.', mes: '2026-11', devueltoCent: 4840, empresa: 'Gestoría de Prueba', enlace: 'https://app.ejemplo.test/pagar.html?r=abc', n: 1, de: 3 }

describe('R24c · el texto del aviso', () => {
  it('el borrador de serie: sencillo, con lo devuelto, el recargo de 2,00 €, el total y el enlace', () => {
    const c = correoRecobro({}, datos)
    expect(c.asunto).toBe('Recibo de noviembre de 2026 devuelto · Gestoría de Prueba')
    expect(c.texto).toContain('Buenos días, Cliente de Ejemplo, S.L.:')
    expect(c.texto).toContain('El recibo de noviembre de 2026 (48,40 €) nos ha llegado devuelto por el banco.')
    expect(c.texto).toContain('El total es 50,40 €: incluye 2,00 € de gastos de devolución.')
    expect(c.texto).toContain(datos.enlace)
    expect(c.texto).not.toMatch(/\{[a-z]+\}/)
    expect(c.html).toContain('Pagar 50,40 €')
  })
  it('qué aviso es: nada en el primero, «2 de 3» y «el último»', () => {
    expect(fraseDelAviso(1, 3)).toBe('')
    expect(fraseDelAviso(2, 3)).toBe('Es el aviso 2 de 3.')
    expect(fraseDelAviso(3, 3)).toBe('Es el último aviso.')
    expect(correoRecobro({}, { ...datos, n: 3 }).texto).toContain('Es el último aviso.')
  })
  it('el texto propio de Ajustes, con sus marcas; el HTML no deja pasar etiquetas', () => {
    const c = correoRecobro({ asunto: 'Aviso de {empresa}', cuerpo: 'Hola <b>{cliente}</b>: {total} aquí {enlace}' }, datos)
    expect(c.asunto).toBe('Aviso de Gestoría de Prueba')
    expect(c.texto).toBe(`Hola <b>Cliente de Ejemplo, S.L.</b>: 50,40 € aquí ${datos.enlace}`)
    expect(c.html).toContain('&lt;b&gt;')
  })
  it('lo que no se puede guardar: una marca que no existe, sin {enlace}', () => {
    expect(marcaMala('Hola {nombre}')).toBe('nombre')
    expect(textoNoVale('x', 'Hola {nombre} {enlace}')).toMatch(/«\{nombre\}»/)
    expect(textoNoVale('x', 'Hola {cliente}')).toMatch(/\{enlace\}/)
    expect(textoNoVale('Recibo', CUERPO_DE_SERIE)).toBeNull()
  })
  it('importes y meses en palabras', () => {
    expect(eurosCent(123456)).toBe('1.234,56 €')
    expect(mesEnPalabras('2026-12')).toBe('diciembre de 2026')
  })
})

const empezado: Empezado = {
  aviso: 'av-1', para: 'cliente@ejemplo.test', token: 'f'.repeat(64), n: 2, de: 3, mes: '2026-11', cliente: 'Cliente de Ejemplo, S.L.',
  devuelto_cent: 4840, recargo_cent: 200, total_cent: 5040, empresa: 'Gestoría de Prueba', empresa_correo: 'gestoria@ejemplo.test',
  asunto: null, cuerpo: null, account_id: 'cuenta', company_id: 'empresa', gmail_desde: 'Cobros@Ejemplo.test',
}

function piezas(x: Partial<Piezas> = {}) {
  const apuntados: unknown[][] = []
  const mandar = vi.fn<Piezas['gmail']>(async () => ({ ok: true, id: 'gm_1' }))
  const p: Piezas = {
    empezar: async () => ({ ok: true, e: empezado }),
    apuntar: async (...a) => { apuntados.push(a) },
    esDeVerdad: async () => true,
    frenoAbierto: () => true,
    enlace: (t) => `https://app.ejemplo.test/pagar.html?r=${t}`,
    gmail: mandar,
    buzonDePruebas: null,
    ...x,
  }
  return { p, apuntados, mandar: (x.gmail as typeof mandar | undefined) ?? mandar }
}

describe('R24c · mandar un aviso por el Gmail de la empresa (simulado)', () => {
  it('la puerta de la base dice que no: no se apunta nada ni se toca el proveedor', async () => {
    const { p, apuntados, mandar } = piezas({ empezar: async () => ({ ok: false, porque: '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo.' }) })
    const r = await enviarAvisoRecobro(p, 'r1', false, 'Persona')
    expect(r).toEqual({ enviado: false, texto: '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo.' })
    expect(apuntados).toHaveLength(0)
    expect(mandar).not.toHaveBeenCalled()
  })
  it('el freno cerrado: no sale, y queda apuntado con su porqué', async () => {
    const { p, apuntados, mandar } = piezas({ frenoAbierto: () => false })
    const r = await enviarAvisoRecobro(p, 'r1', false, 'Persona')
    expect(r.enviado).toBe(false)
    expect(r.texto).toMatch(/aún están cerrados \(los abre Julio\)/)
    expect(mandar).not.toHaveBeenCalled()
    expect(apuntados[0].slice(0, 2)).toEqual(['av-1', false])
  })
  it('enviado: desde la dirección de las facturas, al correo de la ficha, con el enlace y el total con el recargo; queda apuntado', async () => {
    const { p, apuntados, mandar } = piezas()
    const r = await enviarAvisoRecobro(p, 'r1', true, 'Persona')
    expect(r).toMatchObject({ enviado: true, para: 'cliente@ejemplo.test', texto: 'Enviado el aviso 2 de 3 a Cliente de Ejemplo, S.L. (cliente@ejemplo.test) desde cobros@ejemplo.test.' })
    const [empresa, c, aviso] = mandar.mock.calls[0] as [string, { desde: string; para: string; responderA: string; texto: string; desdeNombre: string }, string]
    expect(empresa).toBe('empresa')
    expect(aviso).toBe('av-1')
    expect(c.desde).toBe('cobros@ejemplo.test')
    expect(c.responderA).toBe('cobros@ejemplo.test')
    expect(c.desdeNombre).toBe('Gestoría de Prueba')
    expect(c.para).toBe('cliente@ejemplo.test')
    expect(c.texto).toContain(`https://app.ejemplo.test/pagar.html?r=${'f'.repeat(64)}`)
    expect(c.texto).toContain('50,40 €')
    expect(c.texto).toContain('Es el aviso 2 de 3.')
    expect(apuntados[0].slice(0, 3)).toEqual(['av-1', true, 'gm_1'])
    expect(apuntados[0][4]).toBe('cobros@ejemplo.test')
  })
  it('sin la dirección comprobada: no toca Gmail y lo dice', async () => {
    const { p, mandar } = piezas({ empezar: async () => ({ ok: true, e: { ...empezado, gmail_desde: null } }) })
    const r = await enviarAvisoRecobro(p, 'r1', false, null)
    expect(r.texto).toMatch(/falta comprobar desde qué dirección del Gmail de la empresa/)
    expect(mandar).not.toHaveBeenCalled()
  })
  it('Gmail pone un límite o ya no deja enviar: se dice, y quien llama para', async () => {
    const lim = piezas({ gmail: vi.fn(async () => ({ ok: false as const, tipo: 'limite' as const, porque: 'límite' })) })
    expect(await enviarAvisoRecobro(lim.p, 'r1', false, null)).toMatchObject({ enviado: false, limite: true })
    const per = piezas({ gmail: vi.fn(async () => ({ ok: false as const, tipo: 'permiso' as const, porque: 'permiso' })) })
    const r = await enviarAvisoRecobro(per.p, 'r1', false, null)
    expect(r).toMatchObject({ enviado: false, reconectar: true })
    expect(r.texto).toMatch(/Vuelve a conectar en Ajustes › Ejercicio/)
  })
  it('la demo: solo al buzón de pruebas (y sin él, nada)', async () => {
    const sin = piezas({ esDeVerdad: async () => false })
    expect((await enviarAvisoRecobro(sin.p, 'r1', false, null)).enviado).toBe(false)
    expect(sin.mandar).not.toHaveBeenCalled()
    const con = piezas({ esDeVerdad: async () => false, buzonDePruebas: 'pruebas@ejemplo.test', frenoAbierto: () => false })
    const r = await enviarAvisoRecobro(con.p, 'r1', false, null)
    expect(r).toMatchObject({ enviado: true, demo: true, para: 'pruebas@ejemplo.test' })
  })
  it('Gmail lo rechaza o se corta la red: no se queda «enviando», queda en fallo con su porqué', async () => {
    const rechazo = piezas({ gmail: vi.fn(async () => ({ ok: false as const, tipo: 'otro' as const, porque: 'dirección no válida' })) })
    const r = await enviarAvisoRecobro(rechazo.p, 'r1', false, null)
    expect(r.texto).toMatch(/Gmail lo ha rechazado \(dirección no válida\)/)
    expect(rechazo.apuntados[0][1]).toBe(false)
    const corte = piezas({ gmail: vi.fn(async () => { throw new Error('sin red') }) })
    const r2 = await enviarAvisoRecobro(corte.p, 'r1', false, null)
    expect(r2.texto).toMatch(/No se sabe si ha salido .*sin red.*«Enviados» del Gmail de la empresa/)
    expect(corte.apuntados[0][1]).toBe(false)
  })
})
