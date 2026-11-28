// tests/unit/modules/conta/r22/suplidos.test.tsx
//
// R22e · Los suplidos en la revisión de las facturas de QBO (suplidos.ts, borradores.ts, el modelo de la factura en
// pantalla y en PDF y el panel del revisor). Todo suplido, una parte suplido, deshacer, y que el total de la factura
// sigue siendo lo cobrado al céntimo (también recorriendo importes uno a uno). Y «Puede llevar suplidos». Datos
// inventados (T11). Lo que se pulsa y lo que se manda a la base lo prueba la e2e tests/e2e/conta/r22/suplidos.spec.ts.
//
// Contra la población real: el caso que lo destapó es un cobro con tarjeta de 1.000,00 € de «Otros trámites» de
// noviembre que se preparó como 826,45 + 173,55 de IVA y es todo suplido: es el primer caso de aquí, con otro cliente.

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { renderToStaticMarkup } from 'react-dom/server'
import { comprobarFacturaQbo, facturaQboPdf, suplidosDe, type DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { armarRevision, filasExcel, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'
import { FacturaQbo } from '@/modules/conta/gestoria/r22/FacturaQbo'
import { RevisarFacturas, type PropsRevisarFacturas } from '@/modules/conta/gestoria/r22/RevisarFacturas'
import { estadoDe } from '@/modules/conta/gestoria/r22/revision'
import { baseQueDa, centDeTexto, puedeLlevarSuplidos, repartirConSuplidos, UMBRAL_SUPLIDOS_CENT, type SuplidoGuardado } from '@/modules/conta/gestoria/r22/suplidos'

const MES = '2026-11'
const TPV = 'tpv:2026-11-05T08:37:18Z|1000.00'
const l = (gc: string, cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada =>
  ({ gcCobroId: gc, cliente, serie: '1', estado: 'mandada', concepto: '00001', texto: 'GESTION MENSUAL', base, total, origen: null, ...o })
const tramite = (o: Partial<LineaMandada> = {}) => l(TPV, 101, 826.45, 1000, { concepto: '0039', texto: 'OTROS TRAMITES PRUEBA', origen: TPV, fecha: '2026-11-05', ...o })
const sup = (clave: string, cent: number, frase: string, o: Partial<SuplidoGuardado> = {}): SuplidoGuardado =>
  ({ cliente: 101, serie: '1', clave, cent, frase, quien: 'Persona de Prueba', at: '2026-11-28T20:00:00Z', deshechoAt: null, ...o })
const entrada = (mandado: LineaMandada[], suplidos: SuplidoGuardado[] = []): EntradaRevision => ({
  mes: MES, serie: '1', mandado, suplidos,
  clientes: [{ codigo: 101, nombre: 'Sociedad Nueva de Prueba, S.L.', nif: 'B00000000' }],
  conceptos: [{ codigo: '00001', descripcion: 'GESTORIA MENSUAL', porIva: 21, conRetencion: false }, { codigo: '0039', descripcion: 'OTROS TRAMITES Y GESTIONES', porIva: 21, conRetencion: false },
    { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  anteriores: [],
})
const emisor = { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null }
const textosDelPdf = (d: DatosFacturaQbo) => {
  const textos: string[] = []
  const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
    const doc = new jsPDF(o)
    const text = doc.text.bind(doc)
    doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
    return doc
  }
  facturaQboPdf(Espia as unknown as typeof jsPDF, d)
  return textos
}
const total = (f: { baseCent: number; ivaCent: number; suplidos: { cent: number }[] }) => f.baseCent + f.ivaCent + f.suplidos.reduce((t, x) => t + x.cent, 0)

describe('R22e · todo suplido', () => {
  const r = armarRevision(entrada([tramite()], [sup(TPV, 100000, 'Notaría y registro constitución')]))
  const f = r.facturas[0]
  it('la línea entera sale en «Suplidos», sin IVA; la base y el IVA a 0 y el total, lo cobrado', () => {
    expect(r.noCuadran).toEqual([])
    expect(f).toMatchObject({ baseCent: 0, ivaCent: 0, totalCent: 100000, porTipo: [{ tipo: 21, baseCent: 0, ivaCent: 0 }] })
    expect(f.suplidos).toEqual([{ clave: TPV, cent: 100000, frase: 'Notaría y registro constitución' }])
    expect(total(f)).toBe(100000)
    // Ninguna línea con IVA: la que era todo suplido no sale entre ellas.
    expect(f.filas).toEqual([])
    expect(f.lineas[0]).toMatchObject({ baseCent: 0, baseMandadaCent: 82645, totalCent: 100000, suplido: { cent: 100000, frase: 'Notaría y registro constitución' } })
    expect(filasExcel(r.facturas)[0].slice(5)).toEqual([0, 21, 0, 0, 1000, 1000])
  })
  it('la factura, en pantalla y en PDF, con «Suplidos · …» y los totales Base, IVA, Suplidos y Total', () => {
    const d = datosBorrador(f, emisor)
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(d.suplidos).toEqual([{ frase: 'Notaría y registro constitución', cent: 100000 }])
    expect(d.pagado).toEqual({ fecha: '2026-11-05', cent: 100000 })
    const h = renderToStaticMarkup(<FacturaQbo d={d} etiqueta="Factura" />)
    expect(h).toContain('data-prueba="linea-suplido"')
    expect(h).toMatch(/<span class="fq-negrita" data-prueba="servicio">Suplidos<\/span> · Notaría y registro constitución/)
    expect(h).toContain('Sin IVA: pagado en nombre del cliente')
    const totales = h.slice(h.indexOf('fq-totales'))
    const orden = ['Base imponible', 'IVA 21 %', '>Suplidos<', '>Total<'].map((x) => totales.indexOf(x))
    expect(orden.every((x, i) => x > 0 && (i === 0 || x > orden[i - 1]))).toBe(true)
    expect(totales).toContain('data-prueba="suplidos">1.000,00 €')
    expect(totales).toContain('data-prueba="total-factura">1.000,00 €')
    const t = textosDelPdf(d)
    for (const x of ['Suplidos', '· Notaría y registro constitución', 'Sin IVA: pagado en nombre del cliente', 'Base imponible', 'IVA 21 %', 'Total', '1.000,00 €', '0,00 €']) expect(t).toContain(x)
    // En los totales, «Suplidos» va después del IVA y antes del total.
    const iBase = t.indexOf('Base imponible')
    expect(t.indexOf('IVA 21 %')).toBeGreaterThan(iBase)
    expect(t.lastIndexOf('Suplidos')).toBeGreaterThan(t.indexOf('IVA 21 %'))
    expect(t.lastIndexOf('Total')).toBeGreaterThan(t.lastIndexOf('Suplidos'))
  })
  it('sin «Puede llevar suplidos» una vez marcado', () => {
    expect(f.avisos.filter((a) => a.tipo === 'suplidos')).toEqual([])
  })
})

describe('R22e · una parte suplido', () => {
  // Con honorarios: 400,00 de suplido; el resto, 600,00, es base 495,87 + IVA 104,13. Y la gestoría del mes, entera.
  const r = armarRevision(entrada([tramite(), l('PM1', 101, 100, 121)], [sup(TPV, 40000, 'Tasas del registro')]))
  const f = r.facturas[0]
  it('el resto de la línea es base / 1,21 con su IVA, y el total sigue siendo lo cobrado al céntimo', () => {
    expect(f.totalCent).toBe(112100)
    expect(f).toMatchObject({ baseCent: 49587 + 10000, ivaCent: 10413 + 2100, porTipo: [{ tipo: 21, baseCent: 59587, ivaCent: 12513 }] })
    expect(f.suplidos).toEqual([{ clave: TPV, cent: 40000, frase: 'Tasas del registro' }])
    expect(total(f)).toBe(112100)
    const fila = f.filas.find((x) => x.claves[0] === TPV)!.fila
    expect(fila).toMatchObject({ tipo: 'linea', precioCent: 49587, importeCent: 49587 })
    const d = datosBorrador(f, emisor)
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(d.baseCent + d.ivaCent + suplidosDe(d)).toBe(d.totalCent)
    expect(filasExcel(r.facturas).find((x) => x[4] === 'OTROS TRAMITES PRUEBA')!.slice(5)).toEqual([495.87, 21, 104.13, 0, 400, 1000])
  })
  it('un importe que no deja el resto al céntimo con el IVA: no se aplica, va a «Para mirar» y dice con cuál sí', () => {
    let malo = 0
    for (let s = 40000; s < 41000 && !malo; s++) if (baseQueDa(100000 - s, 21) == null) malo = s
    expect(malo).toBeGreaterThan(0)
    const x = armarRevision(entrada([tramite()], [sup(TPV, malo, 'Tasas')])).facturas[0]
    expect(x.suplidos).toEqual([])
    expect(x).toMatchObject({ baseCent: 82645, ivaCent: 17355, totalCent: 100000 })
    const a = x.avisos.find((y) => y.tipo === 'suplido_no_cuadra')!
    expect(a.texto).toMatch(/^Con .* de suplido, el resto no sale al céntimo con el IVA del 21 %: pon .*\. No se aplica: cámbialo o deshazlo\.$/)
  })
  it('más que lo cobrado en la línea: no', () => {
    expect(repartirConSuplidos([{ clave: 'a', baseCent: 82645, totalCent: 100000, ivaPct: 21 }], new Map([['a', { cent: 100001, frase: 'x' }]]))).toMatchObject({ ok: false })
  })
})

describe('R22e · el total, igual a lo cobrado al céntimo', () => {
  it('recorriendo importes: o cuadra al céntimo, o se dice y se propone uno que cuadra', () => {
    let vistos = 0
    for (const [base, tot] of [[82645, 100000], [10000, 12100], [4000, 4840], [1, 1]] as const) {
      for (let s = 1; s <= tot; s += tot > 5000 ? 37 : 1) {
        const r = repartirConSuplidos([{ clave: 'a', baseCent: base, totalCent: tot, ivaPct: 21 }, { clave: 'b', baseCent: 5000, totalCent: 6050, ivaPct: 21 }], new Map([['a', { cent: s, frase: 'x' }]]))
        vistos++
        if (r.ok) expect(r.baseCent + r.ivaCent + s).toBe(base + 5000 + Math.round(((base + 5000) * 21) / 100))
        else expect(r.porque).toMatch(/no sale al céntimo|no deja una base/)
      }
    }
    expect(vistos).toBeGreaterThan(1000)
  })
  it('con la factura armada: base + IVA + suplidos = lo mandado, siempre que se aplica', () => {
    for (let s = 100; s <= 100000; s += 997) {
      const f = armarRevision(entrada([tramite(), l('PM1', 101, 100, 121)], [sup(TPV, s, 'Notaría')])).facturas[0]
      expect(f.totalCent).toBe(112100)
      expect(total(f)).toBe(112100)
      expect(comprobarFacturaQbo(datosBorrador(f, emisor))).toEqual([])
    }
  })
})

describe('R22e · deshacer', () => {
  const deshecho = sup(TPV, 100000, 'Notaría', { at: '2026-11-28T20:00:00Z', deshechoAt: '2026-11-28T20:05:00Z' })
  const f = armarRevision(entrada([tramite()], [deshecho])).facturas[0]
  it('un suplido deshecho no se aplica: la línea vuelve a ir entera con IVA', () => {
    expect(f.suplidos).toEqual([])
    expect(f).toMatchObject({ baseCent: 82645, ivaCent: 17355, totalCent: 100000 })
    expect(f.lineas[0].suplido).toBeNull()
    expect(f.filas).toHaveLength(1)
    expect(datosBorrador(f, emisor).suplidos).toEqual([])
    // Y vuelve a avisar.
    expect(f.avisos.map((a) => a.tipo)).toContain('suplidos')
  })
  it('una revisión de antes del último cambio de suplidos ya no vale («Ha cambiado»); una de después, sí', () => {
    expect(f.suplidosAt).toBe('2026-11-28T20:05:00Z')
    const rev = (at: string) => new Map([[101, { cliente: 101, serie: '1', totalCent: 100000, estado: 'bien' as const, frase: null, quien: 'Persona de Prueba', at }]])
    expect(estadoDe(f, rev('2026-11-28T20:01:00Z'))).toEqual({ que: 'cambiada', antesCent: 100000, porSuplido: true })
    expect(estadoDe(f, rev('2026-11-28T20:06:00Z'))).toMatchObject({ que: 'bien' })
  })
})

describe('R22e · «Puede llevar suplidos»', () => {
  const base = { concepto: '0039', titulo: 'OTROS TRAMITES Y GESTIONES', texto: 'OTROS TRAMITES', origen: null }
  it('«Otros trámites», constitución o notaría por encima del umbral; no por debajo', () => {
    expect(UMBRAL_SUPLIDOS_CENT).toBe(30000)
    expect(puedeLlevarSuplidos({ ...base, totalCent: 30001 })).toMatch(/^«Otros trámites» de 300,01 €/)
    expect(puedeLlevarSuplidos({ ...base, totalCent: 30000 })).toBeNull()
    expect(puedeLlevarSuplidos({ concepto: '0099', titulo: null, texto: 'CONSTITUCION SOCIEDAD PRUEBA', totalCent: 50000, origen: null })).toMatch(/^Un trámite de 500,00 €/)
    expect(puedeLlevarSuplidos({ concepto: '0099', titulo: 'TRAMITES DE NOTARIA', texto: 'X', totalCent: 50000, origen: null })).not.toBeNull()
    expect(puedeLlevarSuplidos({ concepto: '00001', titulo: 'GESTORIA MENSUAL', texto: 'GESTION MENSUAL', totalCent: 50000, origen: null })).toBeNull()
  })
  it('un cobro del banco o con tarjeta cuyo producto en Bitrix o texto lleve «suplid», sea cual sea el importe', () => {
    expect(puedeLlevarSuplidos({ concepto: '00001', titulo: null, texto: 'PAGO', totalCent: 5000, origen: TPV, producto: 'Suplidos de notaría' })).toMatch(/^Cobro con tarjeta de 50,00 € y su producto en Bitrix dice «suplido»/)
    expect(puedeLlevarSuplidos({ concepto: '00001', titulo: null, texto: 'TRANSFERENCIA SUPLIDO REGISTRO', totalCent: 5000, origen: 'mov:x' })).toMatch(/^Cobro por el banco de 50,00 € y su texto dice/)
    // Por GoCardless, «suplid» en el texto solo no basta (no es un cobro del banco ni con tarjeta) si no pasa el umbral.
    expect(puedeLlevarSuplidos({ concepto: '00001', titulo: null, texto: 'SUPLIDO', totalCent: 5000, origen: null })).toBeNull()
  })
  it('en la revisión, en «Para mirar», en su línea', () => {
    const f = armarRevision(entrada([tramite(), l('PM1', 101, 100, 121)])).facturas[0]
    expect(f.avisos.filter((a) => a.tipo === 'suplidos').map((a) => [a.linea, a.texto])).toEqual([[0, '«Otros trámites» de 1.000,00 €: si lleva notaría, registro o tasas pagadas en nombre del cliente, márcalo como suplido (va sin IVA).']])
  })
  it('una línea de la gestión laboral no se marca: si llega uno, no se aplica y lo dice', () => {
    const f = armarRevision(entrada([l('PM9', 101, 100, 121, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR DE PRUEBA' })], [sup('PM9', 12100, 'X')])).facturas[0]
    expect(f.suplidos).toEqual([])
    expect(f.avisos.find((a) => a.tipo === 'suplido_no_cuadra')?.texto).toBe('Hay un suplido marcado en una línea de la gestión laboral: no se aplica. Deshazlo.')
  })
})

describe('R22e · en el panel del revisor', () => {
  const props = (rev: ReturnType<typeof armarRevision>, x: Partial<PropsRevisarFacturas> = {}): PropsRevisarFacturas => ({
    empresa: 'Gestoría de Prueba, S.L.', mes: MES, emisor, revision: rev, paso4: { totalCent: rev.totalCent, facturas: rev.numero }, alVolver: () => undefined,
    alBajarPdf: async () => '', alBajarExcel: () => '', revisiones: new Map(), alRevisar: async () => '', alTodoCorrecto: async () => '',
    alSuplido: async () => '', alQuitarSuplido: async () => '', ...x })
  it('sin suplido: «Es suplido (sin IVA)» en la línea, no en la de laboral; «Puede llevar suplidos» en «Para mirar»', () => {
    const rev = armarRevision(entrada([tramite(), l('PM9', 101, 100, 121, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR DE PRUEBA' })]))
    const h = renderToStaticMarkup(<RevisarFacturas {...props(rev)} />)
    expect(h.match(/data-prueba="es-suplido"[^>]*>Es suplido \(sin IVA\)</g)).toHaveLength(1)
    expect(h).toContain('Para mirar (2)')
    expect(h).toContain('<span class="r22-chip">Puede llevar suplidos</span>')
  })
  it('con suplido: cuánto y qué es, con «Cambiar» y «Quitar el suplido»; sin los botones, nada', () => {
    const rev = armarRevision(entrada([tramite()], [sup(TPV, 40000, 'Tasas del registro')]))
    const h = renderToStaticMarkup(<RevisarFacturas {...props(rev)} />)
    expect(h).toContain('<strong>Suplido:</strong> 400,00 € · Tasas del registro (el resto, 600,00 €, con IVA)')
    expect(h).toContain('>Cambiar<')
    expect(h).toContain('>Quitar el suplido<')
    expect(h).not.toContain('data-prueba="es-suplido"')
    const sin = renderToStaticMarkup(<RevisarFacturas {...props(rev, { alSuplido: undefined, alQuitarSuplido: undefined })} />)
    expect(sin).not.toContain('data-prueba="suplido-linea"')
  })
  it('el importe escrito: «1.000,00», «1000», «400,5 €»', () => {
    expect(centDeTexto('1.000,00')).toBe(100000)
    expect(centDeTexto('1000')).toBe(100000)
    expect(centDeTexto('400,5 €')).toBe(40050)
    expect(centDeTexto('1.000')).toBe(100000)
    expect(centDeTexto('12,345')).toBeNull()
    expect(centDeTexto('abc')).toBeNull()
    expect(centDeTexto('')).toBeNull()
  })
})
