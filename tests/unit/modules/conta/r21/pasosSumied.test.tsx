// tests/unit/modules/conta/r21/pasosSumied.test.tsx
//
// R23o · «Facturar el mes» con «Facturar con Sumied» encendido: los pasos 3 a 5 son «Revisar las facturas», «Emitir las
// facturas» y «Comprobar las facturas emitidas», sin «Mandar a Cegid» y sin hablar de Cegid (salvo «retira de Cegid»).
// Apagado, todo exactamente igual que antes. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { cuadreDelMes, pasoCuatro, pasosDelMes, type EstadoDelMes, type MandadoCegid } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { FacturarMes, type PropsFacturarMes } from '@/modules/conta/gestoria/r21/FacturarMes'

const NOV = '2026-11'
const nada = () => undefined
const mandado: MandadoCegid[] = [{ cliente: 1001, nombre: 'Cliente uno de prueba', serie: '1', totalCent: 12100, estado: 'mandada' }, { cliente: 1002, nombre: 'Cliente dos de prueba', serie: '1', totalCent: 6050, estado: 'mandada' }]
const paso4 = pasoCuatro(mandado)
const cuadre = cuadreDelMes(NOV, { cobradoCent: 18150, noEsCobroCent: 0, mandadoCent: 18150, pagaFacturasCent: 0 }, [])
const descuadre = cuadreDelMes(NOV, { cobradoCent: 20000, noEsCobroCent: 0, mandadoCent: 18150, pagaFacturasCent: 0 }, [])
const vb = { serie: '1', totalCent: 18150, facturas: 2, quien: 'Persona de prueba', at: '2026-11-30T10:00:00Z' }
const sinEmitir = { emitido: false, emitidas: 0, sinPdf: 0 }
const estado = (x: Partial<EstadoDelMes> = {}): EstadoDelMes => ({
  preparado: { cobradoCent: 18150, listos: 2, casos: 0 }, casos: [], cuadre, porMandar: 0, mandados: 2, paso4, vistoBueno: null, paso5: null, sumied: sinEmitir, ...x,
})
const props = (e: EstadoDelMes, x: Partial<PropsFacturarMes> = {}): PropsFacturarMes => ({
  empresa: 'Gestoría de Prueba, S.L.', mes: NOV, meses: [{ valor: NOV, texto: 'Noviembre 2026' }], alCambiarMes: nada, pasos: pasosDelMes(e),
  preparar: { frase: null, alPulsar: nada }, casos: [], ocupado: null, frases: {}, conceptos: [], alAccion: nada, alDeshacer: nada, alDejarTodos: nada,
  cuadre: e.cuadre, sinLinea: e.porMandar, serie1: paso4.serie1, vistoBueno: null, alCoincide: nada, serie3: paso4.serie3,
  contasimple: { cuotas: 0, cent: 0 }, comprobar: { frase: null, faltan: null, alPulsar: nada }, pendientes: [], alResolverPendiente: nada,
  revisar: { facturas: 2, alAbrir: nada }, relacion: e.sumied ? { alAbrir: nada } : null, sumied: e.sumied ? { alEmitir: nada } : null,
  conSumied: e.sumied ? { vistoBueno: { estado: e.vistoBueno ? 'bien' : 'mal', frase: e.vistoBueno ? 'QBO ha dado el visto bueno: 2 facturas, 181,50 €.' : 'Falta el visto bueno de QBO.' },
    emitidas: e.sumied.emitidas, sinPdf: e.sumied.sinPdf } : null, ...x,
})
/** El HTML de los pasos 3 a 5 (sin los pasos 1 y 2, que leen fichas de Cegid y no cambian). */
const pasos3a5 = (h: string) => h.slice(h.indexOf('data-prueba="paso-3"'))

describe('R23o · los pasos con «Facturar con Sumied»', () => {
  it('sin visto bueno: abre en el paso 3, aunque ya estén todos los cobros en sus facturas y el cuadre dé 0', () => {
    const p = pasosDelMes(estado())
    expect([p.sumied, p.actual, p.pasos.map((x) => x.hecho)]).toEqual([true, 3, [true, true, false, false, false]])
  })
  it('con cobros sin añadir a las facturas: el paso 3 sigue abierto y se pueden añadir (con el cuadre a 0)', () => {
    const p = pasosDelMes(estado({ porMandar: 16, vistoBueno: vb }))
    expect([p.actual, p.puedeMandar]).toEqual([3, true])
    expect(pasosDelMes(estado({ porMandar: 16, cuadre: descuadre })).puedeMandar).toBe(false)
  })
  it('el paso 4 se abre con el visto bueno de esas mismas facturas y la diferencia en 0,00', () => {
    expect(pasosDelMes(estado({ vistoBueno: vb })).actual).toBe(4)
    // Un visto bueno de otras cifras no vale.
    expect(pasosDelMes(estado({ vistoBueno: { ...vb, totalCent: 18000 } })).actual).toBe(3)
    // Con el visto bueno, pero sin cuadrar, no.
    expect(pasosDelMes(estado({ vistoBueno: vb, cuadre: descuadre })).actual).toBe(3)
  })
  it('emitido el mes, el paso 5; con todas sus PDF, terminado', () => {
    expect(pasosDelMes(estado({ vistoBueno: vb, sumied: { emitido: true, emitidas: 3, sinPdf: 1 } })).actual).toBe(5)
    // Con la emisión a medias, sigue en el 4.
    expect(pasosDelMes(estado({ vistoBueno: vb, sumied: { emitido: false, emitidas: 1, sinPdf: 0 } })).actual).toBe(4)
    const fin = pasosDelMes(estado({ vistoBueno: vb, sumied: { emitido: true, emitidas: 3, sinPdf: 0 } }))
    expect([fin.actual, fin.pasos.every((x) => x.hecho)]).toEqual([6, true])
    for (const x of fin.pasos) expect(x.resultado ?? '').not.toContain('Cegid')
  })
  it('apagado (sumied null o sin él): exactamente lo de antes', () => {
    for (const s of [null, undefined]) {
      const p = pasosDelMes(estado({ sumied: s }))
      expect([p.sumied, p.actual, p.pasos.map((x) => x.hecho)]).toEqual([false, 4, [true, true, true, false, false]])
      expect(p.pasos[2].resultado).toContain('Mandados 2 cobros')
    }
  })
})

describe('R23o · la pantalla con «Facturar con Sumied»', () => {
  it('paso 3 «Revisar las facturas»: el cuadre, un solo botón principal y ni «Mandar» ni Cegid', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado())} />)
    expect(h).toContain('Paso 3 de 5')
    for (const t of ['Revisar las facturas', 'Emitir las facturas', 'Comprobar las facturas emitidas', 'Revisar las 2 facturas', 'Cobros y facturas del mes',
      'Falta el visto bueno de QBO', '− En las facturas del mes (serie 1)']) expect(h).toContain(t)
    expect(h).not.toContain('Mandar a Cegid')
    expect(h).not.toMatch(/Mandar \d+ cobros?/)
    expect(pasos3a5(h)).not.toContain('Cegid')
    // Un solo botón principal en el paso activo («Cobros y facturas del mes» no lo es).
    expect((h.match(/class="r21-boton"(?![^>]*data-tipo)/g) ?? []).length).toBe(1)
  })
  it('F3b-2 · paso 3 con 16 cobros decididos sin línea: ya no hay «Añadir»; lo dice y el único botón principal es «Revisar»', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado({ porMandar: 16 }))} />)
    expect(h).not.toContain('Añadir')
    expect(h).toContain('Hay 16 cobros decididos que aún no están en ninguna factura.')
    expect(h).toContain('Revisar las 2 facturas')
    expect((h.match(/class="r21-boton"(?![^>]*data-tipo)/g) ?? []).length).toBe(1)
    // R23t (01/12) · Con «Facturar con Sumied», ningún texto dice «Cegid».
    expect(pasos3a5(h).match(/[^.]*Cegid[^.]*/g)).toBeNull()
  })
  it('paso 4 «Emitir las facturas», con el visto bueno: la cifra y su botón, sin instrucciones de Cegid', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado({ vistoBueno: vb }))} />)
    expect(h).toContain('Paso 4 de 5')
    expect(h).toContain('181,50 € · 2 facturas')
    expect(h).toMatch(/data-prueba="emitir-sumied"[\s\S]*Emitir las facturas/)
    for (const t of ['Precalcular', 'Generar', 'Coincide con Cegid', 'No coincide']) expect(h).not.toContain(t)
    expect(pasos3a5(h)).not.toContain('Cegid')
  })
  it('paso 5 «Comprobar las facturas emitidas»: cuántas y cuántas sin PDF', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado({ vistoBueno: vb, sumied: { emitido: true, emitidas: 3, sinPdf: 1 } }))} />)
    expect(h).toContain('Paso 5 de 5')
    expect(h).toContain('3 facturas emitidas; 1 no tiene su PDF')
    expect(h).toContain('Ver las facturas emitidas')
    expect(h).not.toContain('Mandar Contasimple')
    expect(pasos3a5(h)).not.toContain('Cegid')
  })
  it('apagado: los pasos de Cegid, como antes pero sin «Mandar» (F3b-2: esta pantalla ya no lleva nada a Cegid)', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado({ sumied: null }))} />)
    for (const t of ['Las líneas en Cegid', 'Precalcular en Cegid y pedir el visto bueno', 'Coincide con Cegid', 'Paso 4 de 5']) expect(h).toContain(t)
    for (const t of ['Emitir las facturas', 'Añadir', 'Comprobar las facturas emitidas', 'Mandar Contasimple', 'a Cegid</button>']) expect(h).not.toContain(t)
    expect(h).not.toMatch(/data-prueba="(mandar|anadir)"/)
  })
  it('F3b-2 · apagado, en el paso 3 con cobros sin línea: lo dice, sin botón para mandarlos', () => {
    const h = renderToStaticMarkup(<FacturarMes {...props(estado({ sumied: null, porMandar: 3, mandados: 0, paso4: null }))} />)
    expect(h).toContain('3 cobros decididos no tienen línea en Cegid')
    // Ningún botón para mandar ni añadir (lo que pasó en Cegid se sigue contando como pasó: «Mandados N cobros»).
    expect(h).not.toMatch(/data-prueba="(mandar|anadir)"|>Mandar \d|Añadir/)
  })
})
