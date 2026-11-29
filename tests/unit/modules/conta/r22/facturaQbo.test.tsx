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
import { facturaQboPdf, type DatosFacturaQbo, type TrabajadorQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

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
