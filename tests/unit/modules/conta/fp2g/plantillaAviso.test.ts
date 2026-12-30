// tests/unit/modules/conta/fp2g/plantillaAviso.test.ts
//
// FP2g · La plantilla del aviso de impagado (Julio, 14/12: «no se parece en nada al previsto en los pdf»): el correo sale
// con la cara de los modelos (logo, negritas, IBAN y firma en el color de la empresa), con el SALDO TOTAL (no «el recibo
// de noviembre» por tres meses) y una fecha límite. Todo inventado (T11): IBAN del banco 9999, correos de ejemplo.

import { describe, expect, it } from 'vitest'
import { componerAviso, enviarAvisoRecobro, firmaEnTexto, type EmpezadoRecobro, type Piezas, type Vias } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'
import { colorDe, errorDePlantilla, fechaLimite, plantillaDe, PLANTILLA_VACIA, type Plantilla } from '../../../../../supabase/functions/_shared/cobros/plantillaAviso'
import { correoEntero } from '../../../../../supabase/functions/_shared/gmail/gmail'
import { errorDeTexto, textoDeSerie } from '../../../../../supabase/functions/_shared/cobros/textosAviso'

const IBAN = 'ES0099990000000000004336'
const SOLO_TRANSF: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
const PL: Plantilla = { nombre: 'Gestoría de Prueba Norte', firma: 'Ana Prueba', telefonos: '600 000 000 · 900 000 000', correo: 'cobros@ejemplo.test', color: '', dias_limite: 3 }
const e = (x: Partial<EmpezadoRecobro> = {}) => ({
  tipo: 'aviso' as const, n: 1, de: 3, cliente: 'Cliente de Ejemplo, S.L.', empresa: 'PRUEBA NORTE, GESTORIA', mes: '2026-11', importe_cent: 21600,
  referencia: 'REC 2026-12/0003', suspension_dia: null, textos: null, iban: IBAN, ...x,
})

describe('FP2g · la plantilla', () => {
  it('lo que no se entiende, de serie; y lo que no vale se dice', () => {
    expect(plantillaDe(null)).toEqual(PLANTILLA_VACIA)
    expect(plantillaDe({ color: 'rojo', dias_limite: 99, firma: '  Ana  ' })).toMatchObject({ color: '', dias_limite: 3, firma: 'Ana' })
    expect(errorDePlantilla({ ...PL, correo: 'malo' })).toBe('El correo de la firma no parece un correo.')
    expect(errorDePlantilla({ ...PL, dias_limite: 0 })).toBe('Los días para pagar, de 1 a 30.')
    expect(errorDePlantilla(PL)).toBeNull()
  })
  it('el color: el de la plantilla, el de la empresa o el de serie', () => {
    expect(colorDe({ ...PL, color: '#112233' }, '#0B6B67')).toBe('#112233')
    expect(colorDe(PL, '#0B6B67')).toBe('#0B6B67')
    expect(colorDe(PL, null)).toBe('#0B1F3B')
  })
  it('{fecha_limite}: hoy más los días, también cambiando de mes y de año', () => {
    expect(fechaLimite('2026-12-14', 3)).toBe('17/12/2026')
    expect(fechaLimite('2026-12-30', 3)).toBe('02/01/2027')
  })
  it('{fecha_limite} con suspensión el 18: nunca después del 17 (Julio, 14/12)', () => {
    expect(fechaLimite('2026-12-14', 3, 18)).toBe('17/12/2026')
    expect(fechaLimite('2026-12-16', 3, 18)).toBe('17/12/2026')
    expect(fechaLimite('2026-12-17', 3, 18)).toBe('17/12/2026')
    expect(fechaLimite('2026-12-21', 3, 18)).toBe('24/12/2026')
    expect(fechaLimite('2026-12-10', 3, 18)).toBe('13/12/2026')
  })
  it('{firma}: quien firma y, debajo, la empresa, los teléfonos y el correo', () => {
    expect(firmaEnTexto(PL, PL.nombre).replace(/[\uE000\uE001]/g, '')).toBe('Un saludo,\nAna Prueba\nGestoría de Prueba Norte · 600 000 000 · 900 000 000 · cobros@ejemplo.test')
    expect(firmaEnTexto(PLANTILLA_VACIA, 'Gestoría X').replace(/[\uE000\uE001]/g, '')).toBe('Un saludo,\nGestoría X')
  })
})

describe('FP2g · el correo con la cara de los modelos', () => {
  const c = componerAviso(e(), SOLO_TRANSF, null, { plantilla: PL, colorEmpresa: '#0B6B67', logo: 'cid:logo', hoy: '2026-12-14' })
  it('el saldo TOTAL, la fecha límite y el nombre de la plantilla (no el de la ficha fiscal)', () => {
    expect(c.texto).toContain('mantienes un saldo pendiente con Gestoría de Prueba Norte de 216,00 €')
    expect(c.texto).toContain('Puedes regularizarlo antes del 17/12/2026.')
    expect(c.asunto).toBe('Recibo pendiente de pago · Gestoría de Prueba Norte')
    expect(c.texto).not.toContain('PRUEBA NORTE, GESTORIA')
  })
  it('el texto plano, sin marcas: ni ** ni las del color', () => {
    expect(c.texto).not.toMatch(/\*\*|[\uE000\uE001]|\{[a-z_]+\}/)
    expect(c.texto.endsWith('Un saludo,\nAna Prueba\nGestoría de Prueba Norte · 600 000 000 · 900 000 000 · cobros@ejemplo.test')).toBe(true)
  })
  it('el HTML: el logo arriba, negritas, el IBAN y la firma en el color, y el correo que se pulsa', () => {
    expect(c.html).toMatch(/^<div[^>]*><div[^>]*><img src="cid:logo"/)
    expect(c.html).toContain('<b>216,00 €</b>')
    expect(c.html).toContain('<b>antes del 17/12/2026</b>')
    expect(c.html).toContain('<b style="color:#0B6B67">ES00 9999 0000 0000 0000 4336</b> — Titular: Gestoría de Prueba Norte')
    expect(c.html).toContain('<b style="color:#0B6B67">Ana Prueba</b>')
    expect(c.html).toContain('<a href="mailto:cobros@ejemplo.test"')
    expect(c.html).toContain('la referencia <b>REC 2026-12/0003</b>')
  })
  it('sin logo, el nombre de la empresa en su color', () => {
    expect(componerAviso(e(), SOLO_TRANSF, null, { plantilla: PL, colorEmpresa: '#0B6B67' }).html).toContain('font-style:italic;color:#0B6B67">Gestoría de Prueba Norte</div>')
  })
  it('el urgente con suspensión y la suspensión, como los modelos 3 y 4', () => {
    expect(componerAviso(e({ n: 3, suspension_dia: 18 }), SOLO_TRANSF, null, { plantilla: PL, hoy: '2026-12-14' }).asunto).toBe('URGENTE · Aviso de cobro y posible suspensión del servicio')
    const s = componerAviso(e({ tipo: 'suspension', n: 3, suspension_dia: 18 }), SOLO_TRANSF, null, { plantilla: PL, hoy: '2026-12-14' })
    expect(s.texto).toContain('desde hoy suspendemos temporalmente la prestación de nuestros servicios')
    expect(s.texto).toContain('Para reactivarlo, regulariza el importe:\n\nTransferencia a:')
  })
  it('un texto propio con {formas} dentro de una frase sigue saliendo como frase', () => {
    const p = componerAviso(e({ textos: { 1: { asunto: 'Pendiente', cuerpo: 'Paga {formas}. **Gracias**' } } }), SOLO_TRANSF, null, { plantilla: PL })
    expect(p.texto).toBe('Paga por transferencia a la cuenta ES00 9999 0000 0000 0000 4336, indicando la referencia «REC 2026-12/0003». Gracias')
    expect(p.html).toContain('<b>Gracias</b>')
  })
  it('los textos de serie usan solo huecos que existen y llevan {formas}', () => {
    for (const n of [1, 2, 3] as const) expect(errorDeTexto(textoDeSerie(n, 3, true))).toBeNull()
    expect(errorDeTexto(textoDeSerie('suspension', 3, true))).toBeNull()
  })
})

describe('FP2g · el envío lleva el logo dentro', () => {
  const emp: EmpezadoRecobro = {
    envio: 'e-1', tabla: 'prueba', prueba: true, para: 'yo@ejemplo.test', para_cliente: 'cliente@ejemplo.test', recibo: 'r-1', gmail_desde: 'cobros@ejemplo.test',
    gmail_nombre: 'NORTE', account_id: 'a-1', company_id: 'c-1', ...e(),
  }
  const base = (x: Partial<Piezas>): Piezas => ({
    empezar: async () => ({ ok: true, e: emp }), apuntar: async () => {}, esDeVerdad: async () => true, abiertos: '', vias: async () => SOLO_TRANSF,
    enlace: async () => null, web: 'https://app.ejemplo.test', gmail: async () => ({ ok: true, id: 'g' }), buzonDePruebas: null, ...x,
  })
  it('con logo: cid:logo en el HTML y los bytes al Gmail', async () => {
    const mandados: { html: string; logo: unknown }[] = []
    const r = await enviarAvisoRecobro(base({
      decorado: async () => ({ plantilla: PL, colorEmpresa: '#0B6B67', logo: { bytes: new Uint8Array([1, 2, 3]), tipo: 'image/png' } }),
      gmail: async (_e, c) => { mandados.push(c); return { ok: true, id: 'g' } },
    }))
    expect(r.enviado).toBe(true)
    expect(mandados[0].html).toContain('src="cid:logo"')
    expect(mandados[0].logo).toMatchObject({ tipo: 'image/png' })
  })
  it('si no se puede leer la plantilla, no sale y se dice (regla 8)', async () => {
    const r = await enviarAvisoRecobro(base({ decorado: async () => { throw new Error('sin red') } }))
    expect(r).toMatchObject({ enviado: false })
    expect(r.texto).toBe('No ha salido el aviso 1 de 3: no se ha podido leer la plantilla del aviso (sin red).')
  })
  it('SUS5 · un error de Gmail que no dice si ha salido se apunta como «No se sabe», y así el automático no lo repite', async () => {
    const motivos: (string | null)[] = []
    const r = await enviarAvisoRecobro(base({ apuntar: async (_e, x) => { motivos.push(x.motivo) }, gmail: async () => ({ ok: false, tipo: 'otro', porque: 'error 500', dudoso: true }) }))
    expect(r.enviado).toBe(false)
    expect(motivos).toEqual(['No se sabe si ha salido el aviso 1 de 3: error 500. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.'])
  })
  it('el correo entero: multipart/related con la imagen y su Content-ID', () => {
    const m = correoEntero({ desde: 'a@ejemplo.test', desdeNombre: 'A', para: 'b@ejemplo.test', responderA: null, asunto: 'x', texto: 't', html: '<img src="cid:logo">',
      adjunto: null, clave: 'fp2g-1', imagenes: [{ cid: 'logo', tipo: 'image/png', bytes: new Uint8Array([1, 2, 3]) }] })
    expect(m).toContain('Content-Type: multipart/related;')
    expect(m).toContain('Content-ID: <logo>')
    expect(m).toContain('Content-Disposition: inline; filename="logo"')
    expect(m).toContain('AQID')
  })
})
