// tests/unit/modules/conta/r22/revision.test.tsx
//
// R22b · «Está bien» / «Hay un error» en «Revisar las N facturas»: el avance (revision.ts) y lo que pinta cada estado
// (RevisarFacturas.tsx), con datos inventados (T11). Lo que se pulsa (cada botón, B y E del teclado, «Guardar el error»,
// «Cancelar», «Todo correcto» y «Ver la factura» desde Pendientes) y lo que se manda a la base lo prueba la e2e
// tests/e2e/conta/r22/revisar-facturas.spec.ts: aquí no hay DOM (vitest corre en node, sin jsdom).

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { avance, conAvisosSinRevisar, estadoDe, queHaCambiado, filtrarFacturas, fraseAvance, siguienteSinRevisar, sinRevisar, type RevisionGuardada } from '@/modules/conta/gestoria/r22/revision'
import { RevisarFacturas, type PropsRevisarFacturas } from '@/modules/conta/gestoria/r22/RevisarFacturas'
import { FacturarMes, type PropsFacturarMes } from '@/modules/conta/gestoria/r21/FacturarMes'
import { cuadreDelMes, pasoCuatro, pasosDelMes } from '../../../../../supabase/functions/_shared/factura/facturarMes'

const MES = '2026-11'
const l = (gc: string, cliente: number, base: number, total: number): LineaMandada =>
  ({ gcCobroId: gc, cliente, serie: '1', estado: 'mandada', concepto: '0039', texto: 'GESTION MENSUAL', base, total, origen: null })
const revision = armarRevision({ mes: MES, serie: '1', mandado: [l('PM1', 101, 100, 121), l('PM2', 102, 150, 181.5)],
  clientes: [{ codigo: 101, nombre: 'Construcciones Ficticias, S.A.', nif: 'A00000000' }, { codigo: 102, nombre: 'Talleres de Prueba, S.L.', nif: 'B00000000' }],
  conceptos: [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }], anteriores: [] })
const AT = '2026-11-28T10:15:00Z'
const bien = (cliente: number, totalCent: number): [number, RevisionGuardada] => [cliente, { cliente, serie: '1', totalCent, estado: 'bien', frase: null, quien: 'Persona de Prueba', at: AT }]
const mal = (cliente: number, totalCent: number, frase: string): [number, RevisionGuardada] => [cliente, { cliente, serie: '1', totalCent, estado: 'error', frase, quien: 'Persona de Prueba', at: AT }]
const nada = () => undefined
const props = (x: Partial<PropsRevisarFacturas> = {}): PropsRevisarFacturas => ({
  empresa: 'Gestoría de Prueba, S.L.', mes: MES, emisor: { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: [], contacto: null, logo: null },
  revision, paso4: { totalCent: 30250, facturas: 2 }, alVolver: nada, alBajarPdf: async () => '', alBajarExcel: () => '',
  revisiones: new Map(), alRevisar: async () => '', alTodoCorrecto: async () => '', ...x })
const pinta = (x: Partial<PropsRevisarFacturas> = {}) => renderToStaticMarkup(<RevisarFacturas {...props(x)} />)

describe('R22b · el avance de la revisión', () => {
  it('sin revisar, bien, con error y revisada con otro total (vuelve a estar sin revisar)', () => {
    const [f1, f2] = revision.facturas
    expect(estadoDe(f1, new Map())).toEqual({ que: 'sin_revisar' })
    expect(estadoDe(f1, new Map([bien(101, 12100)])).que).toBe('bien')
    expect(estadoDe(f2, new Map([mal(102, 18150, 'Otro mes.')]))).toMatchObject({ que: 'error', frase: 'Otro mes.' })
    expect(estadoDe(f1, new Map([bien(101, 12000)]))).toEqual({ que: 'cambiada', antesCent: 12000, revisadaAt: AT })
    // Otra serie no cuenta para esta factura.
    expect(estadoDe(f1, new Map([[101, { ...bien(101, 12100)[1], serie: '3' }]])).que).toBe('sin_revisar')
  })
  it('cuenta las revisadas y las de error; «todas bien» solo sin errores y con todas', () => {
    expect(avance(revision.facturas, new Map())).toEqual({ total: 2, revisadas: 0, conError: 0, todasBien: false, corregidas: 0 })
    expect(avance(revision.facturas, new Map([bien(101, 12100)]))).toEqual({ total: 2, revisadas: 1, conError: 0, todasBien: false, corregidas: 0 })
    expect(avance(revision.facturas, new Map([bien(101, 12100), mal(102, 18150, 'x')]))).toEqual({ total: 2, revisadas: 2, conError: 1, todasBien: false, corregidas: 0 })
    expect(avance(revision.facturas, new Map([bien(101, 12100), bien(102, 18150)]))).toEqual({ total: 2, revisadas: 2, conError: 0, todasBien: true, corregidas: 0 })
    // Una revisada con otro total no cuenta.
    expect(avance(revision.facturas, new Map([bien(101, 12100), bien(102, 18000)]))).toEqual({ total: 2, revisadas: 1, conError: 0, todasBien: false, corregidas: 0 })
    expect(avance([], new Map()).todasBien).toBe(false)
    expect(fraseAvance({ total: 187, revisadas: 12, conError: 0, todasBien: false, corregidas: 0 })).toBe('Revisadas 12 de 187')
    expect(fraseAvance({ total: 15000, revisadas: 12000, conError: 2, todasBien: false })).toBe('Revisadas 12.000 de 15.000 · 2 con error')
  })
})

describe('R22b · los botones de cada factura', () => {
  it('sin revisar: «Está bien» (B) «o corrige la línea que esté mal» (R22f: ya no hay «Hay un error»), el avance a 0 y sin «Todo correcto»', () => {
    const h = pinta()
    expect(h).toContain('data-prueba="avance-texto">Revisadas 0 de 2<')
    expect(h).toContain('aria-valuenow="0"')
    expect(h).toContain('data-estado="sin_revisar"')
    expect(h).toContain('Sin revisar.')
    expect(h).toMatch(/data-prueba="esta-bien"[^>]*>Está bien <kbd>B<\/kbd>/)
    expect(h).not.toContain('data-prueba="hay-un-error"')
    expect(h).toContain('o corrige la línea que esté mal')
    expect(h).toContain('← y → para cambiar de factura y <kbd>B</kbd> si está bien.')
    expect(h).not.toContain('data-prueba="dar-visto-bueno"')
    expect(h).not.toContain('data-prueba="hay-errores"')
    // La marca nueva: el número ya no lo pone necesariamente Cegid.
    expect(h).toContain('Borrador: el número y la fecha se ponen al emitir')
    expect(h).not.toContain('lo pone Cegid</div>')
  })
  it('«Está bien»: la factura dice quién y cuándo, y cuenta en el avance', () => {
    const h = pinta({ revisiones: new Map([bien(101, 12100)]) })
    expect(h).toContain('data-prueba="avance-texto">Revisadas 1 de 2<')
    expect(h).toContain('data-estado="bien"')
    expect(h).toContain('<strong>Está bien.</strong> Lo dijo Persona de Prueba el 28/11, 11:15.')
  })
  it('«Hay un error»: la factura lo dice con su frase, sale en Pendientes y no deja dar el visto bueno', () => {
    const h = pinta({ revisiones: new Map([bien(102, 18150), mal(101, 12100, 'El texto dice octubre y es noviembre.')]) })
    expect(h).toContain('data-prueba="avance-texto">Revisadas 2 de 2 · 1 con error<')
    expect(h).toContain('data-prueba="avance" data-estado="error"')
    expect(h).toContain('«El texto dice octubre y es noviembre.»')
    expect(h).toContain('Está en Pendientes.')
    expect(h).toContain('La factura con error sale en Pendientes. Hasta que se corrijan, QBO no puede dar el visto bueno.')
    expect(h).not.toContain('data-prueba="dar-visto-bueno"')
  })
  it('revisada con otro total: «Ha cambiado», vuelve a mirarla', () => {
    const h = pinta({ revisiones: new Map([bien(101, 12000)]) })
    expect(h).toContain('data-estado="cambiada"')
    expect(h).toContain('se revisó con 120,00 € y ahora es 121,00 €. Vuelve a mirarla.')
    expect(h).toContain('Revisadas 0 de 2')
  })
  it('R23v · «Ha cambiado» dice qué cobro se añadió, de cuánto, de qué día y quién: lo demás ya está revisado', () => {
    const conFechas = (x: LineaMandada, at: string | null, fecha: string | null, texto = x.texto): LineaMandada => ({ ...x, mandadaAt: at, mandadaPor: 'Persona de Prueba', fecha, texto })
    const r2 = armarRevision({ mes: MES, serie: '1', mandado: [conFechas(l('PM1', 101, 100, 121), '2026-11-29T08:00:01Z', '2026-11-04'),
      conFechas(l('PM9', 101, 100, 121), '2026-11-30T12:00:00Z', '2026-11-27', 'Trámite contrato laboral'),
      // Uno que salió y volvió a entrar igual («Volver a mandar»): no cuenta.
      { ...conFechas(l('PM1', 101, 100, 121), '2026-11-20T09:00:00Z', '2026-11-04'), estado: 'deshecha', deshechaAt: '2026-11-29T08:00:00Z' }],
    clientes: [{ codigo: 101, nombre: 'Construcciones Ficticias, S.A.', nif: 'A00000000' }], conceptos: [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }], anteriores: [] })
    const f = r2.facturas[0]
    const c = queHaCambiado(f, 12100, AT)
    expect(c).toEqual({ frases: ['Se añadió el cobro de 121,00 € del 27/11: «Trámite contrato laboral»'], explica: true, quien: 'Persona de Prueba', at: '2026-11-30T12:00:00Z' })
    // Sin la fecha de revisión, o con lo cambiado antes de revisar, no se sabe decir: como antes.
    expect(queHaCambiado(f, 12100, undefined)).toBeNull()
    expect(queHaCambiado(f, 12100, '2026-12-01T00:00:00Z')).toBeNull()
    // Si lo dicho no explica toda la diferencia, lo dice.
    expect(queHaCambiado(f, 10000, AT)?.explica).toBe(false)
    const h = renderToStaticMarkup(<RevisarFacturas {...props({ revision: r2, paso4: { totalCent: 24200, facturas: 1 }, revisiones: new Map([bien(101, 12100)]) })} />)
    expect(h).toContain('data-prueba="cambio-explicado" data-explica="si"')
    expect(h).toContain('Ha cambiado después de revisarla</strong> (de 121,00 € a 242,00 €): se añadió el cobro de 121,00 € del 27/11: «Trámite contrato laboral».')
    expect(h).toContain('mira solo esto y pulsa «Está bien»')
    expect(h).not.toContain('Vuelve a mirarla')
  })
  it('«Todo correcto: QBO da el visto bueno» solo con todas bien, sin errores y con lo del paso 4', () => {
    const todas = new Map([bien(101, 12100), bien(102, 18150)])
    const h = pinta({ revisiones: todas })
    expect(h).toContain('data-prueba="avance" data-estado="bien"')
    expect(h).toContain('Las 2 facturas están bien.')
    expect(h).toMatch(/data-prueba="dar-visto-bueno"[^>]*>Todo correcto: QBO da el visto bueno</)
    // Si lo revisado no es lo del paso 4, no.
    expect(pinta({ revisiones: todas, paso4: { totalCent: 30251, facturas: 2 } })).not.toContain('data-prueba="dar-visto-bueno"')
    // Con el visto bueno ya dado, lo dice (y se puede volver a dar: el nuevo sustituye al de antes).
    expect(pinta({ revisiones: todas, vistoBueno: { quien: 'Persona de Prueba', at: AT } })).toContain('El visto bueno ya está dado: Persona de Prueba, el 28/11, 11:15.')
  })
  it('desde Pendientes, abre en la factura con error; y el logo de la empresa (sin él, ningún logo)', () => {
    expect(pinta({ inicial: '1|102' })).toContain('Factura 2 de 2')
    expect(pinta({ inicial: '1|999' })).toContain('Factura 1 de 2')
    const sin = pinta()
    expect(sin).not.toContain('data-prueba="logo"')
    const con = pinta({ emisor: { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: [], contacto: null, logo: { base64: 'AAAA', formato: 'JPEG' } } })
    expect(con).toContain('src="data:image/jpeg;base64,AAAA"')
    expect(con).toContain('alt="Logo de Gestoría de Prueba, S.L."')
  })
})

describe('R22b · las facturas con error, en Pendientes de «Facturar el mes»', () => {
  const paso4 = pasoCuatro([{ cliente: 101, nombre: 'Construcciones Ficticias, S.A.', serie: '1', totalCent: 12100, estado: 'mandada' }])
  const cuadre = cuadreDelMes(MES, { cobradoCent: 12100, noEsCobroCent: 0, mandadoCent: 12100, pagaFacturasCent: 0 }, [])
  const p: PropsFacturarMes = {
    empresa: 'Gestoría de Prueba, S.L.', mes: MES, meses: [{ valor: MES, texto: 'Noviembre 2026' }], alCambiarMes: nada,
    pasos: pasosDelMes({ preparado: { cobradoCent: 12100, listos: 1, casos: 0 }, casos: [], cuadre, porMandar: 0, mandados: 1, paso4, vistoBueno: null, paso5: null }),
    preparar: { frase: null, alPulsar: nada }, casos: [], ocupado: null, frases: {}, conceptos: [], alAccion: nada, alDeshacer: nada, alDejarTodos: nada,
    cuadre, mandar: { cobros: 0, frase: null, alPulsar: nada }, serie1: paso4.serie1, vistoBueno: null, alCoincide: nada, serie3: paso4.serie3,
    contasimple: { cuotas: 0, cent: 0, frase: null, alPulsar: nada }, comprobar: { frase: null, faltan: null, alPulsar: nada }, pendientes: [], alResolverPendiente: nada,
  }
  it('el botón «Pendientes» las cuenta aparte, sin sumarlas a los euros de lo pendiente', () => {
    expect(renderToStaticMarkup(<FacturarMes {...p} />)).toContain('>Pendientes: 0</button>')
    const h = renderToStaticMarkup(<FacturarMes {...p} conError={[{ clave: '1|101', cliente: 'Construcciones Ficticias, S.A. (101)', importeCent: 12100, frase: 'Otro mes.', quien: null }]} alVerFactura={nada} />)
    expect(h).toContain('>Pendientes: 0 · 1 factura con error</button>')
  })
})

// R23r (30/11) · Lo único pendiente es lo que falta por revisar. Una factura con «Está bien» sobre su importe actual no
// vuelve a pedir que se mire: sus avisos no cuentan en «Con avisos», ni en los filtros, ni en la lista; en su panel, en gris.
describe('R23r · «Sin revisar (N)» y los avisos ya vistos', () => {
  // La 102 tiene avisos («sin facturas anteriores»); la 101, también (no hay anteriores): las dos.
  const conAvisos = revision.facturas.filter((f) => f.avisos.length)
  it('sin revisar: las dos; con avisos: las que faltan por revisar y tienen avisos', () => {
    expect(conAvisos).toHaveLength(2)
    expect(sinRevisar(revision.facturas, new Map()).map((f) => f.cliente.codigo)).toEqual([101, 102])
    expect(conAvisosSinRevisar(revision.facturas, new Map()).map((f) => f.cliente.codigo)).toEqual([101, 102])
  })
  it('revisar una factura con avisos: los contadores bajan y no vuelve a salir', () => {
    const revs = new Map([bien(102, 18150)])
    expect(sinRevisar(revision.facturas, revs).map((f) => f.cliente.codigo)).toEqual([101])
    expect(conAvisosSinRevisar(revision.facturas, revs).map((f) => f.cliente.codigo)).toEqual([101])
    expect(filtrarFacturas(revision.facturas, revs, 'sin_revisar', '').map((f) => f.cliente.codigo)).toEqual([101])
    expect(filtrarFacturas(revision.facturas, revs, 'con_avisos', '').map((f) => f.cliente.codigo)).toEqual([101])
    expect(filtrarFacturas(revision.facturas, revs, 'todas', '').map((f) => f.cliente.codigo)).toEqual([101, 102])
    const h = pinta({ revisiones: revs })
    expect(h).toMatch(/data-prueba="sin-revisar"[^>]*>Sin revisar \(1\)</)
    expect(h).toContain('>Con avisos (1)<')
  })
  it('la que cambió de importe después de revisarla vuelve a «Sin revisar»', () => {
    const revs = new Map([bien(101, 12100), bien(102, 18000)])
    expect(sinRevisar(revision.facturas, revs).map((f) => f.cliente.codigo)).toEqual([102])
  })
  it('todas revisadas: «No queda ninguna sin revisar», sin la píldora de avisos; y con el filtro, la lista vacía lo dice', () => {
    const revs = new Map([bien(101, 12100), bien(102, 18150)])
    const h = pinta({ revisiones: revs })
    expect(h).toMatch(/data-prueba="sin-revisar"[^>]*>No queda ninguna sin revisar</)
    expect(h).not.toContain('data-prueba="con-avisos"')
    expect(filtrarFacturas(revision.facturas, revs, 'sin_revisar', '')).toEqual([])
  })
  it('después de «Está bien», la siguiente que falta por revisar (detrás y, si no, delante); ninguna, null', () => {
    expect(siguienteSinRevisar(revision.facturas, new Map(), '1|101')).toBe('1|102')
    expect(siguienteSinRevisar(revision.facturas, new Map(), '1|102')).toBe('1|101')
    expect(siguienteSinRevisar(revision.facturas, new Map([bien(101, 12100)]), '1|102')).toBeNull()
  })
  it('en el panel de una factura bien, los avisos en gris: «Visto por … el …», sin la marca ámbar en sus líneas', () => {
    const h = pinta({ revisiones: new Map([bien(101, 12100)]) })
    expect(h).toContain('data-prueba="avisos-factura" data-visto="si"')
    expect(h).toContain('Avisos ya vistos')
    expect(h).toContain('Visto por Persona de Prueba el 28/11. No hace falta volver a mirarlos.')
    expect(h).not.toContain('data-marca="si"')
  })
  it('revisada al decidir: «Revisada al decidir: …» con quién lo decidió y cuándo (la fecha de la decisión)', () => {
    const r: RevisionGuardada = { ...bien(101, 12100)[1], quien: 'Persona de Prueba (decisión del 30/11)', at: '2026-11-30T18:24:00Z',
      porDecision: 'Revisada al decidir: un cobro del banco', decisionAt: '2026-11-30T12:10:00Z' }
    const revs = new Map([[101, r]])
    expect(estadoDe(revision.facturas[0], revs)).toEqual({ que: 'bien', quien: r.quien, at: '2026-11-30T12:10:00Z', porDecision: r.porDecision })
    expect(sinRevisar(revision.facturas, revs).map((f) => f.cliente.codigo)).toEqual([102])
    const h = pinta({ revisiones: revs })
    expect(h).toContain('<strong>Revisada al decidir:</strong> un cobro del banco. Lo decidió Persona de Prueba (decisión del 30/11).')
    expect(h).toContain('Visto por Persona de Prueba (decisión del 30/11).')
  })
})
