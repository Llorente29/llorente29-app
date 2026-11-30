// tests/unit/modules/conta/r22/pantalla.test.tsx
//
// R22a · La pantalla «Revisar las N facturas» (RevisarFacturas.tsx) y su botón en el paso 4 de «Facturar el mes»,
// pintadas con datos inventados (T11). Lo que se pulsa (Anterior/Siguiente, el teclado, el buscador, el filtro, los
// avisos y las descargas) lo prueba la e2e tests/e2e/conta/r22/revisar-facturas.spec.ts.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { RevisarFacturas, type PropsRevisarFacturas } from '@/modules/conta/gestoria/r22/RevisarFacturas'
import { FacturarMes, type PropsFacturarMes } from '@/modules/conta/gestoria/r21/FacturarMes'
import { cuadreDelMes, pasoCuatro, pasosDelMes } from '../../../../../supabase/functions/_shared/factura/facturarMes'

const MES = '2026-11'
const l = (gc: string, cliente: number, base: number, total: number, texto = 'GESTION MENSUAL'): LineaMandada =>
  ({ gcCobroId: gc, cliente, serie: '1', estado: 'mandada', concepto: '0039', texto, base, total, origen: null })
const largo = 'GESTION LABORAL Y FISCAL MENSUAL DE LA EMPRESA DE PRUEBA'
const revision = armarRevision({ mes: MES, serie: '1', mandado: [l('PM1', 101, 100, 121), l('PM2', 102, 100, 121, largo), l('PM3', 102, 50, 60.5)],
  clientes: [{ codigo: 101, nombre: 'Construcciones Ficticias, S.A.', nif: 'A00000000' }, { codigo: 102, nombre: 'Talleres de Prueba, S.L.', nif: 'B00000000' }],
  conceptos: [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }],
  anteriores: [20260815, 20260915, 20261015].map((fecha) => ({ serie: '1', cliente: 101, fecha, total: 121 })) })
const nada = () => undefined
const props = (x: Partial<PropsRevisarFacturas> = {}): PropsRevisarFacturas => ({
  empresa: 'Gestoría de Prueba, S.L.', mes: MES, emisor: { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null },
  revision, paso4: { totalCent: 30250, facturas: 2 }, alVolver: nada, alBajarPdf: async () => '', alBajarExcel: () => '',
  revisiones: new Map(), alRevisar: async () => '', alTodoCorrecto: async () => '', ...x })

describe('R22a · la revisión de las facturas', () => {
  it('arriba el total y las facturas del paso 4, «Con avisos (N)» (R23r: las facturas sin revisar con avisos) y las descargas; la primera factura con el modelo de QBO', () => {
    const h = renderToStaticMarkup(<RevisarFacturas {...props()} />)
    expect(h).toContain('Revisar las facturas de noviembre de 2026')
    expect(h).toMatch(/data-prueba="total">302,50 €</)
    expect(h).toMatch(/data-prueba="numero">2</)
    // 102: «sin facturas anteriores» y (R22c) dos líneas iguales: las dos salen «Gestión». R22d: el texto largo ya no.
    // R23r · Cuenta FACTURAS sin revisar con avisos (la 102), no avisos; con la frase al pasar por encima.
    expect(h).toMatch(/data-prueba="con-avisos"[^>]*title="Avisos para QBO; no salen en la factura del cliente"[^>]*>Con avisos \(1\)</)
    expect(h).not.toContain('45 letras')
    expect(h).toContain('Descargar para QBO (PDF)')
    expect(h).toContain('Excel')
    expect(h).toContain('Factura 1 de 2')
    expect(h).toContain('Borrador: el número y la fecha se ponen al emitir')
    expect(h).toContain('Fecha: Se pone al emitir')
    expect(h).toContain('Construcciones Ficticias, S.A.')
    expect(h).toContain('NIF A00000000')
    expect(h).toContain('Código cliente 101')
    expect(h).toContain('Concepto de Cegid 0039 · Gestión')
    expect(h).toMatch(/data-prueba="base">100,00 €/)
    expect(h).toMatch(/data-prueba="iva">21,00 €/)
    expect(h).toMatch(/data-prueba="total-factura">121,00 €/)
    // R23r · «Ver: Todas · Sin revisar · Con avisos», y «Sin revisar (N)» al lado del avance.
    expect(h).toContain('data-prueba="filtro-sin-revisar">Sin revisar (2)<')
    expect(h).toContain('data-prueba="filtro-con-avisos"')
    expect(h).toMatch(/data-prueba="sin-revisar"[^>]*>Sin revisar \(2\)</)
    expect(h).toContain('Anterior')
    expect(h).toContain('Siguiente')
    // La primera no tiene nada que mirar: sin ámbar.
    expect(h).not.toContain('data-marca="si"')
    expect(h).not.toContain('data-prueba="no-cuadran"')
    for (const jerga of ['incidencia', 'conta_', 'Julio']) expect(h).not.toContain(jerga)
  })
  it('R22d · la laboral partida: un trabajador por línea en la factura y, en el panel, la línea de GoCardless entera con «Partida en 2 trabajadores»', () => {
    const texto = 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS'
    const r = armarRevision({ mes: MES, serie: '1', mandado: [{ ...l('PM1', 101, 40, 48.4, texto), concepto: '0008' }],
      clientes: [{ codigo: 101, nombre: 'Construcciones Ficticias, S.A.', nif: 'A00000000' }], conceptos: [{ codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
      anteriores: [{ serie: '1', cliente: 101, fecha: 20261015, total: 48.4 }] })
    const h = renderToStaticMarkup(<RevisarFacturas {...props({ revision: r, paso4: { totalCent: 4840, facturas: 1 } })} />)
    expect(h.match(/data-prueba="trabajador"/g)).toHaveLength(2)
    expect(h).toContain('Trabajador Uno')
    expect(h).toContain('Trabajadora Dos')
    expect(h).toMatch(/data-prueba="total-factura">48,40 €/)
    expect(h).toContain('Gestión laboral · octubre 2026 › Trabajador Uno · Trabajadora Dos')
    expect(h).toContain(`data-prueba="texto">${texto}<`)
    expect(h).toContain('data-prueba="partida">Partida en 2 trabajadores<')
    expect(h.match(/data-prueba="origen-linea"/g)).toHaveLength(1)
    // R23r · Sin facturas con avisos, la píldora no sale.
    expect(h).not.toContain('data-prueba="con-avisos"')
  })
  it('si lo revisado no es lo del paso 4, lo dice; y lo que no cuadra al céntimo, también', () => {
    const r = armarRevision({ ...{ mes: MES, serie: '1', clientes: [], conceptos: [], anteriores: [] }, mandado: [l('PM1', 101, 0.02, 0.02), l('PM2', 101, 0.02, 0.02), l('PM3', 101, 0.02, 0.02)] })
    const h = renderToStaticMarkup(<RevisarFacturas {...props({ revision: r })} />)
    expect(h).toContain('no es lo del paso 4')
    expect(h).toContain('1 factura no se enseña porque no cuadra al céntimo con lo mandado a Cegid')
    expect(h).toContain('Cliente 101 (101), 0,06 €')
    expect(h).toContain('Ninguna factura')
  })
  it('el paso 4 tiene «Revisar las N facturas», que no es el botón principal', () => {
    const paso4 = pasoCuatro([{ cliente: 101, nombre: 'Construcciones Ficticias, S.A.', serie: '1', totalCent: 12100, estado: 'mandada' }, { cliente: 102, nombre: 'Talleres', serie: '1', totalCent: 18150, estado: 'mandada' }])
    const cuadre = cuadreDelMes(MES, { cobradoCent: 30250, noEsCobroCent: 0, mandadoCent: 30250, pagaFacturasCent: 0 }, [])
    const p: PropsFacturarMes = {
      empresa: 'Gestoría de Prueba, S.L.', mes: MES, meses: [{ valor: MES, texto: 'Noviembre 2026' }], alCambiarMes: nada,
      pasos: pasosDelMes({ preparado: { cobradoCent: 30250, listos: 3, casos: 0 }, casos: [], cuadre, porMandar: 0, mandados: 3, paso4, vistoBueno: null, paso5: null }),
      preparar: { frase: null, alPulsar: nada }, casos: [], ocupado: null, frases: {}, conceptos: [], alAccion: nada, alDeshacer: nada, alDejarTodos: nada,
      cuadre, mandar: { cobros: 0, frase: null, alPulsar: nada }, serie1: paso4.serie1, vistoBueno: null, alCoincide: nada, serie3: paso4.serie3,
      contasimple: { cuotas: 0, cent: 0, frase: null, alPulsar: nada }, comprobar: { frase: null, faltan: null, alPulsar: nada }, pendientes: [], alResolverPendiente: nada,
      revisar: { facturas: 2, alAbrir: nada },
    }
    const h = renderToStaticMarkup(<FacturarMes {...p} />)
    expect(h).toContain('Revisar las 2 facturas')
    expect((h.match(/class="r21-boton"(?![^>]*data-tipo)/g) ?? []).length).toBe(1)
    expect(renderToStaticMarkup(<FacturarMes {...p} revisar={null} />)).not.toContain('Revisar las')
  })
})
