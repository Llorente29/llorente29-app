// tests/unit/modules/conta/r22/correcciones.test.tsx
//
// R22f · PR 1 · «Corregir» en cada línea de las facturas de QBO (correcciones.ts, borradores.ts, lineas.ts y el panel
// del revisor). Cada corrección cambia la factura al momento y se deshace; «No se factura» sale de la factura y del
// total facturado, y lo mandado sigue cuadrando con el paso 4; «GESTION LABORAL (2)» son dos trabajadores sin nombre.
// Datos inventados (T11). Contra la población real: la línea «GESTION LABORAL (2)» de 40 € (48,40 cobrados) es la de
// un cliente de noviembre de QBO, con otro número; el cobro con tarjeta de 1.000,00 € de «Otros trámites», también.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRevision, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { contarCorrecciones, correccionesPorFactura, fraseNoSeFactura, mesesParaElegir, serviciosParaElegir, sumaTrabajadores, type CorreccionGuardada } from '@/modules/conta/gestoria/r22/correcciones'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'
import { RevisarFacturas, type PropsRevisarFacturas } from '@/modules/conta/gestoria/r22/RevisarFacturas'
import { avance, estadoDe } from '@/modules/conta/gestoria/r22/revision'
import { comprobarFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const MES = '2026-11'
const TPV = 'tpv:2026-11-05T08:37:18Z|1000.00'
const l = (gc: string, cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada =>
  ({ gcCobroId: gc, cliente, serie: '1', estado: 'mandada', concepto: '00001', texto: 'GESTORIA MENSUAL EMPRESA DE PRUEBA SL', base, total, origen: null, ...o })
const gestoria = () => l('PM1', 101, 120, 145.2)
const laboral2 = () => l('PM2', 101, 40, 48.4, { concepto: '0008', texto: 'GESTION LABORAL (2)' })
const tramite = () => l(TPV, 102, 826.45, 1000, { concepto: '0039', texto: 'OTROS TRAMITES PRUEBA', origen: TPV })
const corr = (clave: string, cliente: number, x: Pick<CorreccionGuardada, 'tipo' | 'datos'>, o: Partial<CorreccionGuardada> = {}): CorreccionGuardada =>
  ({ cliente, serie: '1', clave, quien: 'Persona de Prueba', at: '2026-11-28T21:00:00Z', deshechoAt: null, ...x, ...o } as CorreccionGuardada)
const entrada = (mandado: LineaMandada[], correcciones: CorreccionGuardada[] = []): EntradaRevision => ({
  mes: MES, serie: '1', mandado, correcciones,
  clientes: [{ codigo: 101, nombre: 'EMPRESA DE PRUEBA SL', nif: null }, { codigo: 102, nombre: 'OTRA DE PRUEBA SL', nif: null }],
  conceptos: [{ codigo: '00001', descripcion: 'SERVICIOS CONTABLES MES', porIva: 21, conRetencion: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false },
    { codigo: '0039', descripcion: 'OTROS TRAMITES Y GESTIONES', porIva: 21, conRetencion: false }, { codigo: '0017', descripcion: 'DECLARACION RENTA ANUAL', porIva: 21, conRetencion: false }],
  anteriores: [],
})
const emisor = { nombre: 'GESTORÍA DE PRUEBA, S.L.', nif: 'B00000000', direccion: ['Calle de Prueba 1', '28000 Madrid'], logo: null } as unknown as PropsRevisarFacturas['emisor']
const trabajadores = (f: ReturnType<typeof armarRevision>['facturas'][number]) =>
  f.filas.flatMap((x) => (x.fila.tipo === 'grupo' ? x.fila.trabajadores.map((t) => `${t.nombre} ${t.cantidad}×${t.precioCent}`) : []))

describe('R22f · «GESTION LABORAL (2)»: dos trabajadores sin nombre, nunca un trabajador «2»', () => {
  it('2 × «Trabajador sin nombre» a 20 € (cantidad 1 cada uno), el total igual y en «Para mirar»', () => {
    const f = armarRevision(entrada([gestoria(), laboral2()])).facturas[0]
    expect(trabajadores(f)).toEqual(['Trabajador sin nombre 1×2000', 'Trabajador sin nombre 1×2000'])
    expect(f.totalCent).toBe(19360)
    expect(f.avisos.map((a) => a.tipo)).toContain('sin_trabajador')
    expect(comprobarFacturaQbo(datosBorrador(f, emisor, {}))).toEqual([])
  })
  it('si no cuadra al céntimo, uno solo con el importe entero y lo dice', () => {
    const f = armarRevision(entrada([l('PM3', 101, 40.01, 48.41, { concepto: '0008', texto: 'GESTION LABORAL (2)' })])).facturas[0]
    expect(trabajadores(f)).toEqual(['2 trabajadores sin nombre 1×4001'])
  })
})

describe('R22f · «El servicio o el mes»', () => {
  it('los trabajadores corregidos salen con su nombre e importe y ya no van a «Para mirar»; el total no cambia', () => {
    const c = corr('PM2', 101, { tipo: 'servicio', datos: { trabajadores: [{ nombre: 'Ana Prueba', cent: 2000 }, { nombre: 'Luis Ejemplo', cent: 2000 }] } })
    const f = armarRevision(entrada([gestoria(), laboral2()], [c])).facturas[0]
    expect(trabajadores(f)).toEqual(['Ana Prueba 1×2000', 'Luis Ejemplo 1×2000'])
    expect(f.avisos.map((a) => a.tipo)).not.toContain('sin_trabajador')
    expect(f.totalCent).toBe(19360)
    expect(f.correccionesAt).toBe('2026-11-28T21:00:00Z')
  })
  it('el mes y el servicio: «Gestión laboral · septiembre 2026»; otro servicio fuera de la tabla, con su nombre y sin mes', () => {
    const mes = armarRevision(entrada([laboral2()], [corr('PM2', 101, { tipo: 'servicio', datos: { mes: '2026-09' } })])).facturas[0]
    expect(mes.filas[0].fila).toMatchObject({ nombre: 'Gestión laboral', mes: 'septiembre 2026' })
    const renta = armarRevision(entrada([gestoria()], [corr('PM1', 101, { tipo: 'servicio', datos: { concepto: '0017' } })])).facturas[0]
    expect(renta.filas[0].fila).toMatchObject({ nombre: 'Renta', mes: null })
    expect(renta.totalCent).toBe(14520)
  })
  it('deshacer: la línea vuelve a salir como viene, y la revisión de antes ya no vale', () => {
    const c = corr('PM2', 101, { tipo: 'servicio', datos: { mes: '2026-09' } }, { deshechoAt: '2026-11-28T22:00:00Z' })
    const f = armarRevision(entrada([laboral2()], [c])).facturas[0]
    expect(f.filas[0].fila).toMatchObject({ mes: 'octubre 2026' })
    const rv = new Map([[101, { cliente: 101, serie: '1', totalCent: 4840, estado: 'bien' as const, frase: null, quien: null, at: '2026-11-28T21:30:00Z' }]])
    expect(estadoDe(f, rv)).toEqual({ que: 'cambiada', antesCent: 4840, porCorreccion: true })
  })
  it('la suma de los trabajadores, igual que la línea', () => {
    expect(sumaTrabajadores([{ cent: 2000 }, { cent: 2000 }], 4000)).toEqual({ ok: true, texto: 'Suma 40,00 € · igual que la línea (sin IVA)' })
    expect(sumaTrabajadores([{ cent: 2000 }, { cent: 2420 }], 4000)).toEqual({ ok: false, texto: 'Suma 44,20 € y la línea es de 40,00 € (sin IVA): sobran 4,20 €.' })
    expect(sumaTrabajadores([{ cent: null }], 4000).ok).toBe(false)
  })
  it('los servicios y los meses que se pueden elegir', () => {
    expect(serviciosParaElegir().map((x) => x.codigo)).toContain('0008')
    expect(serviciosParaElegir().map((x) => x.codigo)).not.toContain('0016') // Contasimple es de la serie 3
    expect(mesesParaElegir(MES).slice(0, 2)).toEqual([{ mes: '2026-11', texto: 'noviembre 2026' }, { mes: '2026-10', texto: 'octubre 2026' }])
    expect(mesesParaElegir(MES)).toHaveLength(13)
  })
})

describe('R22f · «No se factura»', () => {
  const fuera = corr(TPV, 102, { tipo: 'no_se_factura', datos: { motivo: 'ya_facturado', factura: '2026/1/0412' } })
  it('sale de la factura y del total facturado, con su motivo; lo mandado sigue cuadrando con el paso 4', () => {
    const rev = armarRevision(entrada([gestoria(), tramite()], [fuera]))
    expect(rev.totalCent).toBe(114520)
    expect(rev.numero).toBe(2)
    expect(rev.fueraCent).toBe(100000)
    expect(rev.fuera.map((x) => fraseNoSeFactura(x.linea.noSeFactura))).toEqual(['Ya facturado en la 2026/1/0412'])
    const f = rev.facturas.find((x) => x.cliente.codigo === 102)!
    expect(f.lineas).toEqual([])
    expect(f.totalCent).toBe(0)
    expect(f.mandadoCent).toBe(100000)
    // Sigue en la lista (para deshacerlo) y se revisa sobre lo mandado.
    const rv = new Map([[102, { cliente: 102, serie: '1', totalCent: 100000, estado: 'bien' as const, frase: null, quien: null, at: '2026-11-28T21:30:00Z' }]])
    expect(estadoDe(f, rv).que).toBe('bien')
    expect(avance(rev.facturas, new Map()).corregidas).toBe(1)
  })
  it('una línea de una factura con más: la factura sale sin ella, al céntimo', () => {
    const rev = armarRevision(entrada([gestoria(), l('PM4', 101, 100, 121, { texto: 'OTRO COBRO' })], [corr('PM4', 101, { tipo: 'no_se_factura', datos: { motivo: 'no_es_cliente', frase: 'Devolución de una fianza' } })]))
    const f = rev.facturas[0]
    expect(f.lineas.map((x) => x.gcCobroId)).toEqual(['PM1'])
    expect(f.totalCent).toBe(14520)
    expect(comprobarFacturaQbo(datosBorrador(f, emisor, {}))).toEqual([])
    expect(fraseNoSeFactura(f.fuera[0].noSeFactura)).toBe('No es de un cliente: Devolución de una fianza')
  })
  it('deshacer: la línea vuelve', () => {
    const rev = armarRevision(entrada([tramite()], [{ ...fuera, deshechoAt: '2026-11-28T22:00:00Z' }]))
    expect(rev.facturas[0].totalCent).toBe(100000)
    expect(rev.fuera).toEqual([])
  })
  it('el contador cuenta las vivas (y los suplidos vivos)', () => {
    expect(contarCorrecciones([fuera, { ...fuera, deshechoAt: 'x' }], [{ deshechoAt: null }])).toBe(2)
    expect(correccionesPorFactura([fuera], '1').vivas.get('1|102')?.get(TPV)?.noSeFactura).toEqual(fuera.datos)
  })
})

describe('R22f · en el panel: «Corregir» en cada línea (lo que se pulsa, la e2e tests/e2e/conta/r22/revisar-facturas.spec.ts)', () => {
  const pinta = (rev: ReturnType<typeof armarRevision>, x: Partial<PropsRevisarFacturas> = {}) => renderToStaticMarkup(<RevisarFacturas empresa="Gestoría de Prueba, S.L." mes={MES} emisor={emisor}
    revision={rev} paso4={{ totalCent: rev.totalCent, facturas: rev.numero }} alVolver={() => undefined} alBajarPdf={async () => ''} alBajarExcel={() => ''} revisiones={new Map()}
    alRevisar={async () => ''} alTodoCorrecto={async () => ''} alSuplido={async () => ''} alQuitarSuplido={async () => ''} alCorregir={async () => ''} alDeshacer={async () => ''} {...x} />)
  it('cada línea con «Corregir» (también la laboral); sin «Hay un error»; sin las funciones, sin «Corregir»', () => {
    const rev = armarRevision(entrada([gestoria(), laboral2()]))
    const h = pinta(rev, { correccionesMes: { este: 12, antes: 41 } })
    expect(h.match(/data-prueba="corregir"[^>]*>Corregir</g)).toHaveLength(2)
    expect(h).not.toContain('hay-un-error')
    expect(h).toContain('data-prueba="correcciones-este">12<')
    expect(h).toContain('data-prueba="correcciones-antes">octubre: 41<')
    expect(h).toContain('Laboral sin nombre de trabajador · cobro por GoCardless de 48,40 €')
    expect(pinta(rev, { alCorregir: undefined, alDeshacer: undefined })).not.toContain('data-prueba="corregir"')
  })
  it('lo corregido, con «Cambiar» y «Deshacer»; y «· 1 corregida» arriba', () => {
    const c = corr('PM2', 101, { tipo: 'servicio', datos: { trabajadores: [{ nombre: 'Ana Prueba', cent: 2000 }, { nombre: 'Luis Ejemplo', cent: 2000 }] } })
    const h = pinta(armarRevision(entrada([gestoria(), laboral2()], [c])))
    expect(h).toContain('<strong>Corregido:</strong> Gestión laboral · octubre 2026 · 2 trabajadores')
    expect(h).toContain('data-prueba="deshacer-servicio"')
    expect(h).toContain('data-prueba="avance-texto">Revisadas 0 de 1 · 1 corregida<')
  })
  it('una factura con todas sus líneas fuera no se emite: lo dice, con la línea y «Deshacer»; y arriba, lo que no se factura', () => {
    const rev = armarRevision(entrada([gestoria(), tramite()], [corr(TPV, 102, { tipo: 'no_se_factura', datos: { motivo: 'ya_facturado', factura: '2026/1/0412' } })]))
    const h = pinta(rev, { inicial: '1|102' })
    expect(h).toContain('data-prueba="no-se-emite"')
    expect(h).toContain('<strong>No se factura:</strong> Ya facturado en la 2026/1/0412.')
    expect(h).toContain('data-prueba="deshacer-no-se-factura"')
    expect(h).toMatch(/data-prueba="no-se-factura"[^>]*><span>No se factura<\/span><strong>1\.000,00 €<\/strong><span>1 línea · se factura 145,20 €<\/span>/)
  })
})
