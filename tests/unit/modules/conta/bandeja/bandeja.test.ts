// Paso 3 de Sumied (20/12) · La Bandeja única, pura (src/modules/conta/bandeja/bandeja.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  filtrar, hayFiltro, leerFiltro, porCliente, SIN_FILTRO, tramo,
  itemDeAsiento, itemDeFactura, itemDeMovimiento, itemsDe, porQueNoAsiento, queCrm, quienCrm, quienFila, resumen, resumenCrm, siguiente, textoEnEspera,
  textoResultado, totalBandeja, type BandejaEmpresa,
} from '@/modules/conta/bandeja/bandeja'
import type { ExternoConv, FilaBandeja } from '@/modules/conta/crm/canal'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ParaValidar } from '@/modules/conta/documentos/paraValidarService'
import type { AsientoDiario } from '@/modules/conta/lib/diario'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'

const A = { id: 'e1', nombre: 'Carpintería Inventada S.L.' }
const B = { id: 'e2', nombre: 'Panadería de Prueba S.L.' }

const factura = (id: string, fecha: string, total: number): FilaDocumento => ({
  id, tipo: 'factura', estado: 'para_mirar', proveedor: { id: 'p1', nombre: 'Maderas Ficticias S.L.' }, numero: `F-${id}`, fecha, total,
  canal: 'correo', confianza: 'seguro', porque: 'Proveedor habitual', entendido: { cuenta: '601', nombre: 'Compras', origen: 'asiento' },
} as unknown as FilaDocumento)
const lista = (si: boolean): ParaValidar => ({ lista: si, tipo: si ? 'ok' : 'duda', motivo: si ? 'Todo cuadra' : 'Falta el NIF', comprobando: false, cuenta: null } as unknown as ParaValidar)

const asiento = (id: string, extra: Partial<AsientoDiario> = {}): AsientoDiario => ({
  id, estado: 'propuesto', origen: 'bank', confianza: 'seguro', concepto: `Asiento ${id}`, fecha: '2026-12-10', porque: 'Como siempre',
  apuntes: [{ posicion: 1, cuenta: '628', nombreCuenta: 'Suministros', debe: 100, haber: 0 }, { posicion: 2, cuenta: '572', nombreCuenta: 'Banco', debe: 0, haber: 100 }],
  ...extra,
} as unknown as AsientoDiario)

const movimiento = (id: string): MovimientoBanco => ({
  id, fecha: '2026-12-12', importeCent: -4500, conceptoBanco: 'RECIBO LUZ', conceptoLimpio: 'Recibo de la luz', contraparte: null,
  estado: 'propuesto', confianza: 'seguro', porque: 'Casa con la factura', propuesta: { que: 'la factura 77', destino: { tipo: 'factura' } },
} as unknown as MovimientoBanco)

const empresa = (e: { id: string; nombre: string }, items: Partial<BandejaEmpresa['items']>): BandejaEmpresa =>
  ({ ...e, items: { recibidas: [], libros: [], bancosConfirmar: [], ...items }, fallos: {} })

describe('Bandeja · qué entra en «Aprobar N»', () => {
  it('una factura entra si su ficha la da por lista; si no, dice por qué', () => {
    expect(itemDeFactura(A, factura('1', '2026-12-01', 121), lista(true)).deConfianza).toBe(true)
    const no = itemDeFactura(A, factura('2', '2026-12-01', 121), lista(false))
    expect(no.deConfianza).toBe(false)
    expect(no.porQueNo).toBe('Falta el NIF')
    expect(itemDeFactura(A, factura('3', '2026-12-01', 121), null).porQueNo).toBe('No he podido comprobarla')
  })

  it('un asiento solo entra si es propuesto, seguro y no es de ventas (que se valida con su PDF)', () => {
    expect(porQueNoAsiento(asiento('a'))).toBeNull()
    expect(porQueNoAsiento(asiento('b', { estado: 'borrador' }))).toMatch(/borrador/)
    expect(porQueNoAsiento(asiento('c', { origen: 'sales_day' }))).toMatch(/resumen de ventas/)
    expect(porQueNoAsiento(asiento('d', { confianza: 'probable' }))).toMatch(/míralo tú/)
    expect(itemDeAsiento(A, asiento('a')).importe).toBe(100)
  })

  it('un movimiento entra solo con el punto verde del motor', () => {
    expect(itemDeMovimiento(A, movimiento('m1'), { confirmable: true, preseleccionado: true }).deConfianza).toBe(true)
    expect(itemDeMovimiento(A, movimiento('m2'), { confirmable: true, preseleccionado: false }).deConfianza).toBe(false)
    expect(itemDeMovimiento(A, movimiento('m3'), { confirmable: true, preseleccionado: true }).importe).toBe(-45)
  })
})

describe('Bandeja · de todos los clientes', () => {
  const datos = [
    empresa(A, { recibidas: [itemDeFactura(A, factura('1', '2026-12-05', 10), lista(false)), itemDeFactura(A, factura('2', '2026-12-01', 20), lista(true))] }),
    empresa(B, { recibidas: [itemDeFactura(B, factura('3', '2026-11-30', 30), lista(true))], libros: null }),
  ]

  it('primero lo que se aprueba a ciegas y, dentro, lo más antiguo', () => {
    expect(itemsDe(datos, 'recibidas').map((x) => x.id)).toEqual(['3', '2', '1'])
  })

  it('cuenta, reparte por cliente y dice dónde no ha podido leer (regla 7: lo que no se lee no se esconde)', () => {
    const r = resumen(datos, 'recibidas')
    expect(r).toMatchObject({ total: 3, deConfianza: 2, sinLeer: 0 })
    expect(r.clientes.map((c) => c.n)).toEqual([2, 1])
    expect(resumen(datos, 'libros').sinLeer).toBe(1)
    expect(quienFila(r)).toBe('2 listas para aprobar; 1 factura para mirar tú · en 2 clientes')
  })

  it('lo que espera a hacerse ya no cuenta', () => {
    expect(totalBandeja(datos)).toBe(3)
    expect(totalBandeja(datos, new Set(['recibidas:3']))).toBe(2)
  })

  it('la siguiente al aprobar una es la de después; si era la última, la primera que quede', () => {
    const xs = itemsDe(datos, 'recibidas')
    expect(siguiente(xs, 'recibidas:2')).toBe('recibidas:1')
    expect(siguiente(xs, 'recibidas:1')).toBe('recibidas:3')
    expect(siguiente(xs.slice(0, 1), 'recibidas:3')).toBeNull()
  })
})

describe('Bandeja · lo que dice (regla 8: con contenido)', () => {
  const xs = [itemDeFactura(A, factura('1', '2026-12-01', 10), lista(true)), itemDeFactura(B, factura('2', '2026-12-01', 20), lista(true))]

  it('mientras espera, cuántas y de quién', () => {
    expect(textoEnEspera('recibidas', xs)).toBe('Aprobadas 2 facturas de 2 clientes. Lo apunto en unos segundos.')
    expect(textoEnEspera('recibidas', xs.slice(0, 1))).toMatch(/^Aprobada la factura «Maderas Ficticias S.L.» de Carpintería Inventada S.L./)
  })

  it('al acabar, lo hecho y lo que no, con su porqué', () => {
    expect(textoResultado('recibidas', xs, { bien: xs.map((x) => ({ clave: x.clave, texto: 'ok' })), mal: [] }))
      .toEqual({ texto: 'Aprobadas 2 facturas de 2 clientes.', tono: 'ok' })
    const r = textoResultado('recibidas', xs, { bien: [{ clave: xs[0].clave, texto: 'ok' }], mal: [{ clave: xs[1].clave, nombre: 'F-2', porque: 'Está repetida' }] })
    expect(r.tono).toBe('falta')
    expect(r.texto).toBe('Aprobadas 1 de 2 facturas. No he podido: F-2: Está repetida. Siguen en la bandeja.')
  })
})

// 21/12 · Lo del CRM: las conversaciones sin contestar, con la vara de la vista «Sin contestar» del CRM.

describe('resumenCrm', () => {
  const ahora = new Date('2026-12-21T12:00:00Z')
  const conv = (id: string, canal: 'correo' | 'whatsapp', estado: FilaBandeja['estado'], entrada: string | null): FilaBandeja => ({
    id, canal, estado, ultima_entrada_at: entrada, contacto: `${id}@ejemplo.invalid`, nombre: null,
  } as unknown as FilaBandeja)
  const lista = [
    conv('c1', 'correo', 'sin_contestar', '2026-12-18T12:00:00Z'),
    conv('c2', 'correo', 'sin_contestar', '2026-12-21T11:30:00Z'),
    conv('w1', 'whatsapp', 'sin_contestar', '2026-12-21T11:00:00Z'),
    conv('w2', 'whatsapp', 'sin_contestar', '2026-12-01T09:00:00Z'),
    conv('c3', 'correo', 'contestada', '2026-12-20T10:00:00Z'),
    conv('c4', 'correo', 'cerrada', '2026-12-10T10:00:00Z'),
  ]
  // w2 se lleva en Bitrix24 y no ha vuelto a escribir por Sumied: allí se contesta.
  const externas: ExternoConv[] = [{ id: 'w2', externo_crm: 'bitrix24', externo_responsable: null, externo_hasta: '2026-12-02T00:00:00Z' }]

  it('cuenta como la vista «Sin contestar»: sin las contestadas, las cerradas ni lo que se lleva en Bitrix24', () => {
    const r = resumenCrm(lista, externas, ahora)
    expect(r).toEqual({ total: 3, correo: 2, whatsapp: 1, laQueMas: { texto: '3 días', urgente: true } })
    expect(quienCrm(r)).toBe('2 por correo y 1 por WhatsApp · la que más lleva, 3 días')
    expect(queCrm(r.total)).toBe('Conversaciones sin contestar')
  })

  it('sin saber lo de Bitrix24, cuenta todas; y si vuelve a escribir por Sumied, vuelve a contar', () => {
    expect(resumenCrm(lista, [], ahora).total).toBe(4)
    const otraVez: ExternoConv[] = [{ ...externas[0], externo_hasta: '2026-11-30T00:00:00Z' }]
    expect(resumenCrm(lista, otraVez, ahora).total).toBe(4)
  })

  it('un solo canal y una sola', () => {
    const r = resumenCrm([conv('c2', 'correo', 'sin_contestar', '2026-12-21T11:30:00Z')], [], ahora)
    expect(quienCrm(r)).toBe('Por correo · la que más lleva, 30 min')
    expect(r.laQueMas?.urgente).toBe(false)
    expect(queCrm(r.total)).toBe('Conversación sin contestar')
    expect(resumenCrm([], [], ahora)).toEqual({ total: 0, correo: 0, whatsapp: 0, laQueMas: null })
  })
})

describe('Bandeja · los filtros (26/12)', () => {
  const datos = [
    empresa(A, { recibidas: [itemDeFactura(A, factura('1', '2026-12-01', 1234.5), lista(true)), itemDeFactura(A, factura('2', '2026-12-02', 50), lista(false))] }),
    empresa(B, { libros: [itemDeAsiento(B, asiento('9'))], recibidas: null }),
  ]
  it('por cliente, por estado y por palabras o importe; lo que no se ha podido leer sigue sin leer', () => {
    expect(totalBandeja(filtrar(datos, SIN_FILTRO))).toBe(3)
    expect(totalBandeja(filtrar(datos, { ...SIN_FILTRO, cliente: 'e2' }))).toBe(1)
    expect(totalBandeja(filtrar(datos, { ...SIN_FILTRO, estado: 'mirar' }))).toBe(1)
    for (const texto of ['1234,5', '1.234,50', 'maderas f-1', 'carpinteria f-1']) expect(totalBandeja(filtrar(datos, { ...SIN_FILTRO, texto })), texto).toBe(1)
    expect(filtrar(datos, SIN_FILTRO)[1].items.recibidas).toBeNull()
  })
  it('van en la dirección, y «esta» es la empresa elegida', () => {
    expect(leerFiltro(new URLSearchParams('cliente=esta&estado=listas&q=luz'), 'e1')).toEqual({ cliente: 'e1', estado: 'listas', texto: 'luz' })
    expect(hayFiltro(leerFiltro(new URLSearchParams('ver=libros&estado=raro'), 'e1'))).toBe(false)
  })
  it('por cliente, de más a menos, sin lo ya aprobado', () => {
    expect(porCliente(datos).map((c) => [c.id, c.total, c.listas])).toEqual([['e1', 2, 1], ['e2', 1, 1]])
    expect(porCliente(datos, new Set(['recibidas:1', 'recibidas:2'])).map((c) => c.id)).toEqual(['e2'])
  })
  it('con Mayúsculas, del último marcado a este, en los dos sentidos y solo lo que se puede aprobar', () => {
    const xs = [...(datos[0].items.recibidas ?? []), ...(datos[1].items.libros ?? [])]
    expect(tramo(xs, 'recibidas:1', 'libros:9')).toEqual(['recibidas:1', 'libros:9'])
    expect(tramo(xs, 'libros:9', 'recibidas:1')).toEqual(['recibidas:1', 'libros:9'])
    expect(tramo(xs, null, 'libros:9')).toEqual(['libros:9'])
  })
})
