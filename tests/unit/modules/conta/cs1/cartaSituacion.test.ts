// tests/unit/modules/conta/cs1/cartaSituacion.test.ts
//
// CS1 · La carta de situación: la cuenta del cliente recibo a recibo dentro del correo de recobro (desgloseCarta.ts y
// componerAviso), con la deuda anterior, lo pagado por otra vía (también en el banco de otra empresa), el recargo de
// 2,00 € por recibo devuelto y el total, que tiene que ser lo que pide el aviso o no sale. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { componerAviso, enviarAvisoRecobro, ASUNTO_SITUACION, type EmpezadoRecobro, type Piezas, type Vias } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'
import {
  conceptosDeRecibos, desgloseDeLaBase, desgloseEnHtml, desgloseEnTexto, otraViaDeFilas, type ExtrasDesglose,
} from '../../../../../supabase/functions/_shared/cobros/desgloseCarta'

const P = 'p-1'
const fila = (x: Record<string, unknown>) => ({ party_id: P, cliente: 'Cliente de Ejemplo', recibo_id: 'r-1', motivo: 'Fondos insuficientes', pagado_por: null, pagado_el: null, correo: null, concepto: null, devuelto_el: null, ...x })
const IMP = {
  hoy: '2026-12-16',
  cuotas: [
    fila({ gc_id: 'PM-NOV', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-04', devuelto_el: '2026-11-10', cent: 8480 }),
    fila({ gc_id: 'deuda:0001', mes: '2026-11', estado_gc: 'deuda_anterior', fecha: '2026-07-01', cent: 34520, concepto: 'Cuotas de julio a octubre', motivo: null }),
    fila({ gc_id: 'PM-OCT', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-03', devuelto_el: '2026-11-08', cent: 28400, pagado_por: 'otra_via', pagado_el: '2026-11-12' }),
    fila({ gc_id: 'PM-DIC', mes: '2026-12', estado_gc: 'cancelled', fecha: '2026-12-04', cent: 8480 }),
    fila({ gc_id: 'PM-OTRO', party_id: 'p-2', cliente: 'Otro Cliente', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-04', cent: 5300 }),
  ],
  cobros_sin_cuota: [],
}
const EXTRAS: ExtrasDesglose = {
  conceptos: conceptosDeRecibos([{ mes: '2026-12', lineas: [{ id: 'PM-NOV', concepto: 'Asesoría de autónomos' }, { id: 'mov:1', concepto: null }] }]),
  otraVia: otraViaDeFilas([{ gc_id: 'PM-OCT', via: 'transferencia', movement_id: 'm-1' }], new Map([['m-1', 'Gestoría Hermana SL']])),
}

describe('CS1 · el desglose de un cliente', () => {
  const d = desgloseDeLaBase(IMP, P, EXTRAS)
  it('solo las suyas, sin las anuladas, de la más antigua a la más nueva', () => {
    expect(d.lineas.map((l) => l.id)).toEqual(['deuda:0001', 'PM-OCT', 'PM-NOV'])
  })
  it('la deuda anterior con su concepto, sin cargo, sin devolución y sin recargo', () => {
    expect(d.lineas[0]).toMatchObject({ concepto: 'Cuotas de julio a octubre (desde el 01/07/2026)', cargado: null, devuelto: null, pendienteCent: 34520, recargoCent: 0 })
  })
  it('lo cobrado en el banco de otra empresa sale pagado, con cómo y dónde, y no suma', () => {
    expect(d.lineas[1]).toMatchObject({ pagado: '12/11 · transferencia a Gestoría Hermana SL', pendienteCent: 0, recargoCent: 0 })
  })
  it('la devuelta sin pagar: su servicio, sus días y 2,00 € de recargo', () => {
    expect(d.lineas[2]).toMatchObject({ concepto: 'Recibo de noviembre 2026 · Asesoría de autónomos', cargado: '2026-11-04', devuelto: '2026-11-10', pendienteCent: 8480, recargoCent: 200 })
  })
  it('total = pendiente + 2,00 € por recibo devuelto', () => {
    expect(d).toMatchObject({ pendienteCent: 43000, recargoCent: 200, devueltosConRecargo: 1, totalCent: 43200 })
  })
  it('en texto y en HTML, con el total y el recargo; lo de fuera, escapado', () => {
    expect(desgloseEnTexto(d)).toContain('· Recargo por devolución (1 recibo × 2,00 €): 2,00 €\nTOTAL PENDIENTE: 432,00 €')
    const raro = desgloseDeLaBase({ ...IMP, cuotas: [fila({ gc_id: 'deuda:2', estado_gc: 'deuda_anterior', fecha: '2026-06-01', cent: 100, concepto: '<b>IS</b>' })] }, P)
    expect(desgloseEnHtml(raro, '#0B6B67')).toContain('&lt;b&gt;IS&lt;/b&gt;')
    expect(desgloseEnHtml(d, '#0B6B67')).toContain('background:#0B6B67')
  })
})

const SOLO_TRANSF: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
const EMPRESA = '11111111-1111-1111-1111-111111111111'
const base = (x: Partial<EmpezadoRecobro> = {}): EmpezadoRecobro => ({
  envio: 'e-1', tabla: 'aviso', tipo: 'aviso', prueba: false, para: 'cliente@ejemplo.test', para_cliente: 'cliente@ejemplo.test',
  recibo: 'r-1', n: 2, de: 3, cliente: 'Cliente de Ejemplo', empresa: 'Gestoría de Prueba Norte', mes: '2026-12', importe_cent: 43200,
  referencia: 'REC 2026-12/0003', iban: 'ES0099990000000000007181', suspension_dia: null, textos: null, gmail_desde: 'cobros@ejemplo.test', gmail_nombre: 'GESTORÍA NORTE',
  account_id: 'a-1', company_id: EMPRESA, ...x,
})

describe('CS1 · dentro del correo', () => {
  const d = desgloseDeLaBase(IMP, P, EXTRAS)
  it('la tabla va tras el párrafo del saldo, antes de cómo pagar', () => {
    const c = componerAviso(base(), SOLO_TRANSF, null, { desglose: d })
    const i = c.texto.indexOf('Situación de tu cuenta:')
    expect(i).toBeGreaterThan(c.texto.indexOf('432,00 €'))
    expect(i).toBeLessThan(c.texto.indexOf('Transferencia a:'))
    expect(c.html).toContain('<table')
    expect(c.texto).not.toMatch(/[-]/)
  })
  it('con {desglose} en su párrafo, va ahí; sin desglose, el hueco desaparece', () => {
    const textos = { 2: { asunto: 'Pendiente', cuerpo: 'Hola {nombre}:\n\n{desglose}\n\nDebes {saldo_total}.\n\n{formas}' } }
    expect(componerAviso(base({ textos }), SOLO_TRANSF, null, { desglose: d }).texto).toMatch(/^Hola Cliente de Ejemplo:\n\nSituación de tu cuenta:/)
    expect(componerAviso(base({ textos }), SOLO_TRANSF, null).texto).not.toContain('{desglose}')
  })
  it('la carta de situación: asunto y primer párrafo dicen que corrige el aviso anterior; la suspensión no', () => {
    const c = componerAviso(base(), SOLO_TRANSF, null, { desglose: d, situacion: true })
    expect(c.asunto.startsWith(`${ASUNTO_SITUACION} · `)).toBe(true)
    expect(c.texto.split('\n\n')[1]).toContain('Sustituye a lo que te dijimos en nuestro aviso anterior')
    expect(componerAviso(base({ tipo: 'suspension' }), SOLO_TRANSF, null, { situacion: true }).asunto).not.toContain(ASUNTO_SITUACION)
  })
})

describe('CS1 · el envío', () => {
  const piezas = (e: EmpezadoRecobro, x: Partial<Piezas> = {}) => {
    const mandados: { asunto: string; texto: string }[] = []
    const apuntes: { ok: boolean; motivo: string | null }[] = []
    const p: Piezas = {
      empezar: async () => ({ ok: true, e }), apuntar: async (_e, r) => { apuntes.push({ ok: r.ok, motivo: r.motivo }) }, esDeVerdad: async () => true,
      abiertos: EMPRESA, vias: async () => SOLO_TRANSF, enlace: async () => null, web: 'https://app.ejemplo.test',
      gmail: async (_emp, c) => { mandados.push(c); return { ok: true, id: 'g-1' } }, buzonDePruebas: null,
      desglose: async () => desgloseDeLaBase(IMP, P, EXTRAS), ...x,
    }
    return { p, mandados, apuntes }
  }
  it('sale con la tabla y lo dice con su contenido', async () => {
    const { p, mandados } = piezas(base(), { situacion: true })
    const r = await enviarAvisoRecobro(p)
    expect(r.enviado).toBe(true)
    expect(r.texto).toContain('(carta de situación)')
    expect(r.texto).toContain('3 líneas y 432,00 € pendientes')
    expect(mandados[0].texto).toContain('TOTAL PENDIENTE: 432,00 €')
  })
  it('si la situación no suma lo que pide el aviso, no sale y lo dice con las dos cifras', async () => {
    const { p, mandados, apuntes } = piezas(base({ importe_cent: 8680 }))
    const r = await enviarAvisoRecobro(p)
    expect(r.enviado).toBe(false)
    expect(r.texto).toContain('suma 432,00 € y el aviso pide 86,80 €')
    expect(mandados).toHaveLength(0)
    expect(apuntes[0].ok).toBe(false)
  })
  it('si no se puede leer la situación, no sale', async () => {
    const { p, mandados } = piezas(base(), { desglose: async () => { throw new Error('sin permiso') } })
    const r = await enviarAvisoRecobro(p)
    expect(r).toMatchObject({ enviado: false })
    expect(r.texto).toContain('no se ha podido leer la situación de la cuenta de Cliente de Ejemplo (sin permiso)')
    expect(mandados).toHaveLength(0)
  })
})

describe('CS1 · el logo del aviso', () => {
  it('el de la firma del envío si está activa y es png o jpeg; si no, ninguno (va el de Ajustes)', async () => {
    const { logoDeLaFirma } = await import('../../../../../supabase/functions/_shared/cobros/avisoCorreo')
    const b64 = btoa('PNGINVENTADO')
    expect(logoDeLaFirma({ activa: true, logo_tipo: 'image/png', logo_b64: b64 })).toMatchObject({ tipo: 'image/png' })
    expect(logoDeLaFirma({ activa: true, logo_tipo: 'image/png', logo_b64: b64 })!.bytes.length).toBe(12)
    expect(logoDeLaFirma({ activa: false, logo_tipo: 'image/png', logo_b64: b64 })).toBeNull()
    expect(logoDeLaFirma({ activa: true, logo_tipo: 'image/gif', logo_b64: b64 })).toBeNull()
    expect(logoDeLaFirma({ activa: true, logo_tipo: 'image/png', logo_b64: '%%%' })).toBeNull()
    expect(logoDeLaFirma(null)).toBeNull()
  })
})
