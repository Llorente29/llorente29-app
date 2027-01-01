// tests/conta/mig1/aPunto.test.ts
//
// MIG1 · La carpeta de Drive de cada cliente que entra desde ERP10 y qué se lee de ella. Nombres y NIF inventados.
import { describe, expect, it } from 'vitest'
import { repartirCarpetas, buscarParaLeer, porQueNoSeLee, type PorBuscar } from '../../../supabase/functions/_shared/drive/aPunto'
import { repartir } from '../../../supabase/functions/conta-drive-gastos/pasada'

const C = (x: Partial<PorBuscar> = {}): PorBuscar => ({ company_id: 'e', account_id: 'a', madre: 'm', party_id: 'p', nombre: 'Inventada Prueba, Ana', nif: '00000001R', apuntada: null, homonimo: false, ...x })
const H = (id: string, name: string) => ({ id, name })
const ids = (hijas: { id: string; name: string }[], c = C()) => buscarParaLeer(hijas, c).carpetas.map((x) => x.id)

describe('MIG1 · la carpeta del cliente', () => {
  it('por el NIF en el nombre, y si hay varias con su NIF, todas', () => {
    expect(ids([H('1', 'OTRA COSA (00000001R)'), H('2', 'Ana 00000001-R'), H('3', 'ANA PRUEBA INVENTADA')])).toEqual(['1', '2'])
  })
  it('por el nombre, con las palabras en cualquier orden y sin tildes', () => {
    expect(ids([H('1', 'ANA INVENTADA PRUEBA'), H('2', 'ANA INVENTADA')])).toEqual(['1'])
  })
  it('la apuntada vale siempre, también con un homónimo', () => {
    expect(ids([], C({ apuntada: 'x', homonimo: true }))).toEqual(['x'])
  })
  it('ante la duda, ninguna: homónimo, dos carpetas iguales o el NIF de otro', () => {
    const una = [H('1', 'Ana Prueba Inventada')]
    expect(buscarParaLeer(una, C({ homonimo: true }))).toMatchObject({ carpetas: [], dudosa: expect.stringContaining('se llama igual') })
    expect(buscarParaLeer([...una, H('2', 'Inventada Prueba Ana')], C())).toMatchObject({ carpetas: [], dudosa: 'Hay 2 carpetas con su nombre.' })
    expect(buscarParaLeer([H('1', 'Ana Prueba Inventada (00000002-W)')], C())).toEqual({ carpetas: [], dudosa: null })
  })
  it('una sola palabra no basta', () => {
    expect(ids([H('1', 'ANA')], C({ nombre: 'Ana', nif: null }))).toEqual([])
  })
})

describe('MIG1 · qué se lee de la carpeta', () => {
  it('ni nóminas, ni DNI, ni modelos, ni lo emitido; una factura o un tique, sí', () => {
    for (const [ruta, nombre] of [['LABORAL/NÓMINAS', 'enero.pdf'], ['', 'DNI Ana.jpg'], ['2026', 'Modelo_303.pdf'], ['FACTURAS EMITIDAS', '12.pdf'], ['VENTAS/4T', '12.pdf'], ['', 'Renta 2025.pdf']])
      expect(porQueNoSeLee({ ruta, nombre }), `${ruta}/${nombre}`).not.toBeNull()
    for (const [ruta, nombre] of [['RECIBIDO DEL CLIENTE/2026-12', '2026-12-01 correo - factura luz.pdf'], ['GASTOS', 'IMG_0001.jpg'], ['GASTOS', 'renta local diciembre.pdf'], ['GASTOS', 'Ventas y Suministros 33.pdf']])
      expect(porQueNoSeLee({ ruta, nombre }), `${ruta}/${nombre}`).toBeNull()
  })
  it('lo que se salta queda apuntado con su porqué y no se baja', () => {
    const f = { id: 'n', nombre: 'nomina.pdf', tipo: 'application/pdf', md5: 'x', bytes: 10, creado: '2026-12-01T10:00:00Z', ruta: '' }
    expect(repartir([f], [], '2026-10-01', porQueNoSeLee)).toMatchObject({ leer: [], apartar: [{ estado: 'no_se_lee' }] })
    expect(repartir([f], [], '2026-10-01').leer).toHaveLength(1)
  })
})

describe('DSP1 · la carpeta de todos los clientes, compartida', () => {
  const e = (id: string, nombre: string, nif: string | null = null) => ({ id, nombre, nif })
  const h = (id: string, name: string) => ({ id, name })
  const repartir = (hijas: { id: string; name: string }[], empresas: ReturnType<typeof e>[], ocupadas: string[] = [], todas = empresas.map((x) => x.nombre)) =>
    repartirCarpetas('c', 'm', hijas, empresas, new Set(ocupadas), todas)
  it('por el NIF o por el nombre; la que no está, con su porqué', () => {
    const r = repartir([h('1', 'TALLER (B00000000)'), h('2', 'PRUEBA GIL, ANA')], [e('a', 'Talleres Inventados, S.L.', 'B00000000'), e('b', 'Ana Prueba Gil'), e('c', 'Otra Inventada, S.L.')])
    expect(r.map((x) => x.carpeta?.id ?? null)).toEqual(['1', '2', null])
    expect(r[2].porque).toContain('No hay ninguna')
  })
  it('ante la duda, ninguna: dos carpetas, dos empresas iguales (también si una ya tiene la suya) o la de otra empresa', () => {
    expect(repartir([h('1', 'B00000000'), h('2', 'B00000000 VIEJA')], [e('a', 'Talleres', 'B00000000')])[0].porque).toContain('2 carpetas')
    expect(repartir([h('1', 'ANA PRUEBA GIL')], [e('a', 'Ana Prueba Gil')], [], ['Ana Prueba Gil', 'Prueba Gil, Ana'])[0].carpeta).toBeNull()
    expect(repartir([h('1', 'ANA PRUEBA GIL')], [e('a', 'Ana Prueba Gil')], ['1'])[0].carpeta).toBeNull()
  })
})
