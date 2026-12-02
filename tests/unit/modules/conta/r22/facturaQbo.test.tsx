// tests/unit/modules/conta/r22/facturaQbo.test.tsx
//
// R22c · La factura de QBO de la maqueta aprobada, en HTML (FacturaQbo.tsx) y en PDF (_shared/facturaQboPdf.ts): los
// mismos textos en las dos, sin nada del revisor dentro (ni «Concepto de Cegid» ni el texto de GoCardless), sin QR ni
// VERI*FACTU, con «Pagado el …» y «Pendiente de pago» bajo el total, el IBAN oculto y la hoja aparte con más de 10
// trabajadores. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { renderToStaticMarkup } from 'react-dom/server'
import { FacturaQbo } from '@/modules/conta/gestoria/r22/FacturaQbo'
import { facturaQboPdf, logoAnchoLibre, type DatosFacturaQbo, type TrabajadorQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { pngDePrueba } from '../r23n/logoDePrueba'

const t = (nombre: string): TrabajadorQbo => ({ nombre, cantidad: 1, precioCent: 1000, importeCent: 1000 })
const datos = (trabajadores: TrabajadorQbo[]): DatosFacturaQbo => {
  const base = 5000 + trabajadores.length * 1000
  const iva = Math.round(base * 0.21)
  return {
    emisor: { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null },
    numero: null, fecha: null,
    cliente: { nombre: 'Restaurante Ejemplo, S.L.', nif: 'B00000000', direccion: ['Calle Prueba 12', '28027 Madrid'], codigo: 1259 },
    filas: [
      { tipo: 'linea', nombre: 'Gestoría mensual', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 5000, importeCent: 5000 },
      { tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores },
    ],
    pago: { forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• ••34' },
    porTipo: [{ tipo: 21, baseCent: base, ivaCent: iva }], baseCent: base, ivaCent: iva, retencion: null, totalCent: base + iva,
    pagado: { fecha: '2026-11-04', cent: base + iva }, pie: { registro: null, datos: null },
  }
}
const textosDelPdf = (d: DatosFacturaQbo) => {
  const textos: string[] = []
  const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
    const doc = new jsPDF(o)
    const text = doc.text.bind(doc)
    doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
    return doc
  }
  const bytes = facturaQboPdf(Espia as unknown as typeof jsPDF, d)
  return { textos, paginas: (new TextDecoder('latin1').decode(bytes).match(/\/Type \/Page\b/g) ?? []).length }
}

describe('R22c · la factura de QBO, en la pantalla y en el PDF', () => {
  it('como la maqueta: «Factura», el número y la fecha por poner, el cliente, el servicio con su mes y los trabajadores', () => {
    const d = datos([t('Trabajadora Uno Prueba'), t('Trabajador Dos Prueba')])
    const h = renderToStaticMarkup(<FacturaQbo d={d} etiqueta="Factura de prueba" />)
    const { textos, paginas } = textosDelPdf(d)
    for (const x of ['Factura', 'Nº se pone al emitir', 'Fecha: Se pone al emitir', 'Gestoría de Prueba, S.L.', 'NIF B00000001', 'Restaurante Ejemplo, S.L.', 'Código cliente 1259',
      'Gestoría mensual', ' · octubre 2026', 'Gestión laboral', 'Trabajadora Uno Prueba', 'Trabajador Dos Prueba', 'Domiciliación bancaria SEPA',
      'IBAN ES•• •••• •••• •••• •••• ••34', 'Base imponible', 'IVA 21 %', 'Total', '84,70 €', 'Pagado el 04/11/2026', 'Pendiente de pago', '0,00 €', 'Página 1 de 1']) {
      expect(h, `HTML: ${x}`).toContain(x)
      expect(textos.join('\n'), `PDF: ${x}`).toContain(x)
    }
    expect(paginas).toBe(1)
    // El grupo no lleva importes: 50,00 de la gestoría y 10,00 de cada trabajador, ninguno de 20,00.
    expect(h).not.toContain('20,00 €')
    expect(textos).not.toContain('20,00 €')
    // Nada del revisor ni de Verifactu dentro de la factura.
    for (const x of ['Concepto de Cegid', 'VERI*FACTU', 'Verifactu', 'GoCardless', 'Pagada el']) {
      expect(h).not.toContain(x)
      expect(textos.join('\n')).not.toContain(x)
    }
  })
  it('con más de 10 trabajadores, a la hoja aparte (el grupo lleva su total)', () => {
    const d = datos(Array.from({ length: 12 }, (_, i) => t(`Trabajador ${i + 1} Prueba`)))
    const h = renderToStaticMarkup(<FacturaQbo d={d} etiqueta="Factura de prueba" />)
    const { textos, paginas } = textosDelPdf(d)
    expect(paginas).toBe(2)
    expect(h).toContain('data-prueba="hoja-aparte"')
    for (const x of ['Los 12 trabajadores, en la hoja aparte', '120,00 €', 'Trabajador 12 Prueba', 'Página 1 de 2', 'Página 2 de 2']) {
      expect(h).toContain(x)
      expect(textos.join('\n')).toContain(x)
    }
  })
  it('si no cuadra, no hay PDF', () => {
    expect(() => facturaQboPdf(jsPDF as never, { ...datos([t('Uno Prueba')]), totalCent: 1 })).toThrow(/no cuadra/)
  })
})

// A11 (Julio, 02/12) · El logo de la factura, sin deformar y hasta 4 veces más ancho que alto (antes, 2: un logo 4:1 salía
// pequeño). Más alargado, o más ancho que el sitio libre hasta «Factura / Nº / Fecha», baja el alto; nunca se monta con ella.
describe('A11 · el logo de la factura', () => {
  const MM = 210 / 794
  const logoDelPdf = (ancho: number, alto: number, o: Partial<DatosFacturaQbo> = {}) => {
    const imgs: { x: number; y: number; w: number; h: number }[] = []
    const derecha: number[] = []
    const Espia = function (op: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(op)
      const add = doc.addImage.bind(doc), text = doc.text.bind(doc)
      doc.addImage = ((img: string, f: string, x: number, y: number, w: number, h: number) => { imgs.push({ x, y, w, h }); return (add as (...a: unknown[]) => typeof doc)(img, f, x, y, w, h) }) as typeof doc.addImage
      doc.text = ((t: string | string[], x: number, y: number, op2?: { align?: string }) => {
        // Lo de la derecha de la cabecera (alineado a la derecha y arriba): dónde empieza.
        if (op2?.align === 'right' && y < 60 && typeof t === 'string') derecha.push(x - doc.getTextWidth(t))
        return (text as (...a: unknown[]) => typeof doc)(t, x, y, op2)
      }) as typeof doc.text
      return doc
    }
    const d = { ...datos([t('Uno Prueba')]), ...o }
    facturaQboPdf(Espia as unknown as typeof jsPDF, { ...d, emisor: { ...d.emisor, logo: { base64: pngDePrueba(ancho, alto), formato: 'PNG' } } })
    return { img: imgs[0], derecha: Math.min(...derecha) }
  }
  it('un logo 4:1 sale a 128 px de alto y 512 de ancho, sin deformar (antes, 256 × 128)', () => {
    const { img, derecha } = logoDelPdf(800, 200)
    expect(img.h / MM).toBeCloseTo(128)
    expect(img.w / MM).toBeCloseTo(512)
    expect(img.x + img.w).toBeLessThan(derecha)
  })
  it('cuadrado o 2:1, como antes: 128 px de alto y su proporción', () => {
    expect(logoDelPdf(300, 300).img.w / MM).toBeCloseTo(128)
    expect(logoDelPdf(400, 200).img.w / MM).toBeCloseTo(256)
  })
  it('más alargado que 4:1 (8:1): el ancho de 4:1 y el alto baja a la mitad, centrado en su caja; nunca deformado', () => {
    const { img } = logoDelPdf(1600, 200)
    expect(img.w / img.h).toBeCloseTo(8)
    expect(img.w / MM).toBeCloseTo(512)
    expect(img.h / MM).toBeCloseTo(64)
    expect(img.y / MM).toBeCloseTo(52 + 32)
  })
  it('con un número, una fecha y el periodo largos: nunca se monta con «Factura / Nº / Fecha» (24 px de aire)', () => {
    const { img, derecha } = logoDelPdf(800, 200, { numero: '2026/1/000123456', fecha: '2026-11-30', periodo: 'septiembre, octubre y noviembre 2026' })
    expect(img.w / img.h).toBeCloseTo(4)
    expect(img.x + img.w).toBeLessThanOrEqual(derecha - 24 * MM + 0.01)
    expect(img.w / MM).toBeLessThanOrEqual(logoAnchoLibre(0))
  })
  it('en la pantalla: el mismo tope (512 px) y object-fit para no deformar', async () => {
    const css = (await import('node:fs')).readFileSync('src/modules/conta/estilo/revisarFacturas.css', 'utf8')
    const regla = css.match(/\.fq-logo \{[^}]*\}/)![0]
    expect(regla).toContain('max-width: 512px')
    expect(regla).toContain('object-fit: contain')
    expect(css).toMatch(/\.fq-titulo \{ flex: 0 0 auto;/)
  })
})

