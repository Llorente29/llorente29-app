// tests/unit/modules/conta/r22/textoLinea.test.tsx
//
// R22g · «Añadir un texto» a una línea de la factura (Julio, 29/11). Dos líneas iguales confunden al cliente: el texto
// añadido sale detrás del mes, en la misma línea y con el mismo estilo, y se deshace como las demás correcciones.
//   · el texto propuesto, de los textos de GoCardless: con la forma de los cuatro reales de noviembre (dos de vigilancia
//     de un cliente, «Vigilancia de Notificaciones» y «Vigilancia de Notificaciones <EMPRESA> SOCIEDAD LIMITADA»; y dos
//     de otro, «Gestion <EMPRESA> SL»), con nombres inventados (T11). Con los cuatro reales se comprobó a mano el 29/11
//     y salen «», «AMP Grow Business Consulting, S.L.» y los otros dos igual de limpios;
//   · el texto guardado sale en la línea; «Deshacer» lo quita;
//   · «Dos líneas iguales» no sale con textos distintos y sí con iguales;
//   · un texto de 80 letras no rompe la tabla del PDF: se parte dentro de la celda del concepto y los importes no se mueven.

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { renderToStaticMarkup } from 'react-dom/server'
import { filasDeFactura, textoPropuesto } from '@/modules/conta/gestoria/r22/lineas'
import { correccionesPorFactura, MAX_TEXTO, type CorreccionGuardada } from '@/modules/conta/gestoria/r22/correcciones'
import { FacturaQbo } from '@/modules/conta/gestoria/r22/FacturaQbo'
import { facturaQboPdf, type DatosFacturaQbo, type FilaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const MES = '2026-11'
const titulos = new Map<string, string | null>()
const VIG = 'Vigilancia de notificaciones'

describe('R22g · el texto propuesto', () => {
  it('lo que el texto de GoCardless añade al servicio, limpio: sin «Gestión», sin el servicio, en letra normal y con la forma de la sociedad', () => {
    expect(textoPropuesto('Vigilancia de Notificaciones', VIG)).toBe('')
    expect(textoPropuesto('Vigilancia de Notificaciones ABC EJEMPLO BUSINESS CONSULTING SOCIEDAD LIMITADA', VIG)).toBe('ABC Ejemplo Business Consulting, S.L.')
    expect(textoPropuesto('Gestion INMOBILIARIA PRUEBA SL', VIG)).toBe('Inmobiliaria Prueba, S.L.')
    expect(textoPropuesto('Gestion CLINICA DE EJEMPLO MUESTRA SL', VIG)).toBe('Clínica de Ejemplo Muestra, S.L.')
  })
  it('lo que ya viene en letra normal se queda como viene; las otras formas de sociedad; nunca más de 80 letras', () => {
    expect(textoPropuesto('Vigilancia de notificaciones - Taller Ejemplo', VIG)).toBe('Taller Ejemplo')
    expect(textoPropuesto('Gestión EMPRESA PRUEBA S.A.', VIG)).toBe('Empresa Prueba, S.A.')
    expect(textoPropuesto('Gestion EMPRESA PRUEBA SLU', VIG)).toBe('Empresa Prueba, S.L.U.')
    const largo = textoPropuesto(`Gestion ${'EMPRESA DE PRUEBA '.repeat(8)}SL`, VIG)
    expect(largo.length).toBeLessThanOrEqual(MAX_TEXTO)
    expect(MAX_TEXTO).toBe(80)
  })
})

describe('R22g · el texto en la línea de la factura', () => {
  const lineas = (a?: string, b?: string) => filasDeFactura([
    { clave: 'a', concepto: '0021', texto: 'Vigilancia de Notificaciones', baseCent: 1500, ...(a !== undefined ? { correccion: { texto: a } } : {}) },
    { clave: 'b', concepto: '0021', texto: 'Vigilancia de Notificaciones ABC EJEMPLO SL', baseCent: 1500, ...(b !== undefined ? { correccion: { texto: b } } : {}) },
  ], MES, titulos, null)
  const iguales = (fs: ReturnType<typeof filasDeFactura>) => fs.flatMap((f) => f.avisos).filter((x) => x.tipo === 'iguales')

  it('el texto guardado sale detrás del mes, en la misma línea', () => {
    const fs = lineas(undefined, 'ABC Ejemplo, S.L.')
    expect(fs.map((f) => `${f.fila.nombre} · ${f.fila.mes}`)).toEqual([`${VIG} · octubre 2026`, `${VIG} · octubre 2026 · ABC Ejemplo, S.L.`])
  })
  it('«Dos líneas iguales» no sale con textos distintos, y sí con textos iguales (o sin texto)', () => {
    expect(iguales(lineas())).toHaveLength(1)
    expect(iguales(lineas(undefined, 'ABC Ejemplo, S.L.'))).toEqual([])
    expect(iguales(lineas('Otra de Prueba, S.L.', 'ABC Ejemplo, S.L.'))).toEqual([])
    expect(iguales(lineas('ABC Ejemplo, S.L.', 'ABC Ejemplo, S.L.'))).toHaveLength(1)
  })
  it('«Deshacer» lo quita: la corrección deshecha ya no está viva y la línea sale como venía', () => {
    const c = (deshechoAt: string | null): CorreccionGuardada => ({ cliente: 101, serie: '1', clave: 'b', quien: 'Persona de Prueba', at: '2026-11-29T17:00:00Z', deshechoAt,
      tipo: 'servicio', datos: { texto: 'ABC Ejemplo, S.L.' } })
    const viva = correccionesPorFactura([c(null)], '1').vivas
    const deshecha = correccionesPorFactura([c('2026-11-29T17:05:00Z')], '1').vivas
    const de = (v: typeof viva) => [...v.values()].flatMap((m) => [...m.entries()]).find(([k]) => k === 'b')?.[1].servicio
    expect(de(viva)).toEqual({ texto: 'ABC Ejemplo, S.L.' })
    expect(de(deshecha)).toBeUndefined()
    expect(lineas(undefined, de(deshecha)?.texto)[1].fila.mes).toBe('octubre 2026')
  })
})

describe('R22g · un texto de 80 letras no rompe la tabla del PDF', () => {
  const texto80 = 'Empresa de Prueba con un Nombre Muy Largo para Ver Cómo se Parte, S.L. Ejemplo X'
  const filas: FilaQbo[] = [
    { tipo: 'linea', nombre: VIG, mes: `octubre 2026 · ${texto80}`, explicacion: null, cantidad: 1, precioCent: 1500, importeCent: 1500 },
    { tipo: 'linea', nombre: VIG, mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 1500, importeCent: 1500 },
  ]
  const d: DatosFacturaQbo = {
    emisor: { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null },
    numero: null, fecha: null, cliente: { nombre: 'Cliente de Prueba, S.L.', nif: 'B00000000', direccion: ['Calle Prueba 12'], codigo: 1 },
    filas, pago: { forma: 'Domiciliación bancaria SEPA', detalle: null },
    porTipo: [{ tipo: 21, baseCent: 3000, ivaCent: 630 }], baseCent: 3000, ivaCent: 630, retencion: null, totalCent: 3630, pagado: null, pie: { registro: null, datos: null },
  } as DatosFacturaQbo
  it('tiene 80 letras', () => expect(texto80).toHaveLength(80))

  it('se parte dentro de la celda del concepto; los importes siguen en su sitio, en la primera línea de la fila', () => {
    const escritos: { t: string; x: number; y: number; w: number; derecha: boolean }[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((t: string, x: number, y: number, op?: { align?: string }) => {
        escritos.push({ t, x, y, w: doc.getTextWidth(t), derecha: op?.align === 'right' })
        return (text as (...a: unknown[]) => typeof doc)(t, x, y, op)
      }) as typeof doc.text
      return doc
    }
    facturaQboPdf(Espia as unknown as typeof jsPDF, d)
    const MM = 210 / 794
    const finConcepto = (794 - 56 - 90 - 12 - 90 - 12 - 70 - 12) * MM
    const i = escritos.findIndex((e) => e.t === VIG)
    const j = escritos.findIndex((e, k) => k > i && e.t === '15,00 €' && e.derecha)
    const nombre = escritos.slice(i, escritos.length).filter((e, k) => !e.derecha && (k === 0 || e.x < finConcepto) && e.y < escritos[escritos.findIndex((x, n) => n > i + 1 && x.t === VIG)].y)
    // El nombre entero, partido: «Vigilancia de notificaciones», « · octubre 2026 · …» y lo que sigue debajo.
    expect(nombre.map((e) => e.t.trim()).join(' ').replace(/\s+/g, ' ')).toContain(texto80)
    expect(nombre.length).toBeGreaterThan(2)
    // Nada del nombre se mete en la columna de la cantidad.
    for (const e of nombre) expect(e.x + e.w, e.t).toBeLessThanOrEqual(finConcepto + 0.01)
    // Los importes, a la altura de la primera línea del nombre.
    expect(escritos[j].y).toBeCloseTo(escritos[i].y, 5)
    // La fila siguiente empieza por debajo de la última línea del texto.
    const siguiente = escritos.findIndex((e, k) => k > i + 1 && e.t === VIG)
    expect(escritos[siguiente].y).toBeGreaterThan(Math.max(...nombre.map((e) => e.y)))
  })

  it('en la pantalla, el texto va con el mes y la celda lo parte sola', () => {
    const h = renderToStaticMarkup(<FacturaQbo d={d} etiqueta="Factura de prueba" />)
    expect(h).toContain(` · octubre 2026 · ${texto80}`)
  })
})
