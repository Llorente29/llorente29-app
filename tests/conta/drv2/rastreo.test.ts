// tests/conta/drv2/rastreo.test.ts
//
// DRV2 · Dónde pueden estar las carpetas de los clientes que no están sueltas en CLIENTES. Nombres y NIF inventados.
import { describe, expect, it } from 'vitest'
import { ficherosDesde, porQueEsSuya, rastrear, todasLasCarpetas, type CarpetaVista, type SinCarpeta } from '../../../supabase/functions/_shared/drive/rastreo'

const C = (x: Partial<SinCarpeta> = {}): SinCarpeta => ({ company_id: 'e', nombres: ['Inventada Prueba, Ana'], comercial: 'Bar Ficticio', nif: '00000001R', codigo: '00711', ...x })
const H = (id: string, nombre: string, padre: string | null = null): CarpetaVista => ({ id, nombre, padre, unidad: null })
const R = (carpetas: CarpetaVista[], x: Partial<Parameters<typeof rastrear>[0]> = {}) =>
  rastrear({ carpetas, ficheros: { filas: [], completa: true }, madre: 'M', ocupadas: new Set(), clientes: [C()], ...x })

describe('DRV2 · de quién puede ser una carpeta', () => {
  it('cada porqué, del más seguro al menos', () => {
    expect(porQueEsSuya('Lo que sea 00000001-R', C())).toBe('nif')
    expect(porQueEsSuya('ANA INVENTADA PRUEBA', C())).toBe('nombre')
    expect(porQueEsSuya('BAR FICTICIO', C())).toBe('comercial')
    expect(porQueEsSuya('2026 Ana Inventada Prueba autónoma', C())).toBe('contiene')
    expect(porQueEsSuya('711 - ANA', C())).toBe('codigo')
    expect(porQueEsSuya('Ana Inventada', C())).toBe('parte')
  })
  it('ni con el NIF de otro, ni solo por el código, ni por una palabra', () => {
    expect(porQueEsSuya('Ana Inventada Prueba (00000002W)', C())).toBeNull()
    expect(porQueEsSuya('711', C())).toBeNull()
    expect(porQueEsSuya('ANA', C())).toBeNull()
  })
})

describe('DRV2 · el rastreo', () => {
  it('encuentra la que está dentro de otra o fuera de CLIENTES, y dice dónde', () => {
    expect(R([H('M', 'CLIENTES', 'raiz'), H('i', 'I', 'M'), H('1', 'INVENTADA PRUEBA ANA', 'i')])).toMatchObject([{ folder_id: '1', por: 'nombre', en_clientes: true, ruta: '… / CLIENTES / I' }])
    expect(R([H('z', 'Fiscal'), H('1', 'Inventada Prueba Ana', 'z')])).toMatchObject([{ folder_id: '1', en_clientes: false, ruta: 'Fiscal' }])
  })
  it('una dentro de otra cuenta una vez, y con una segura no se enseñan las dudosas', () => {
    expect(R([H('1', 'Inventada Prueba Ana'), H('2', '2026 Ana Inventada Prueba', '1'), H('3', 'Ana Inventada')]).map((x) => x.folder_id)).toEqual(['1'])
  })
  it('la que ya es de otro cliente no sale, ni lo de dentro', () => {
    expect(R([H('1', 'Otro'), H('2', 'Ana Inventada Prueba', '1')], { ocupadas: new Set(['1']) })).toEqual([])
  })
  it('la que vale para dos clientes queda marcada', () => {
    expect(R([H('1', 'Ana Inventada Prueba')], { clientes: [C(), C({ company_id: 'e2', nif: null })] }).map((x) => x.de_varios)).toEqual([true, true])
  })
  it('cuenta los papeles de dentro que se leerían', () => {
    const ficheros = { completa: true, filas: [{ nombre: 'luz.pdf', padre: '2', bytes: 10 }, { nombre: 'Modelo 303.pdf', padre: '1', bytes: 10 }, { nombre: 'x.pdf', padre: '1', bytes: 11 * 1024 * 1024 }, { nombre: 'y.pdf', padre: 'otra', bytes: 1 }] }
    expect(R([H('1', 'Ana Inventada Prueba'), H('2', 'GASTOS', '1')], { ficheros })[0].ficheros).toBe(1)
  })
  it('un bucle de carpetas no lo cuelga', () => {
    expect(R([H('1', 'Ana Inventada Prueba', '2'), H('2', 'x', '1')])).toHaveLength(1)
  })
})

describe('DRV2 · Drive', () => {
  const doble = (pags: unknown[]) => { const urls: string[] = []; let i = 0; return { urls, f: async (u: string, init?: RequestInit) => { urls.push(`${init?.method ?? 'GET'} ${u}`); return new Response(JSON.stringify(pags[i++]), { status: 200 }) } } }
  it('todas las páginas, en todas las unidades, solo leyendo; un acceso directo cuenta como su carpeta', async () => {
    const d = doble([{ nextPageToken: 'p2', files: [{ id: 'a', name: 'A', parents: ['r'] }] }, { files: [{ id: 's', name: 'B', parents: ['a'], shortcutDetails: { targetId: 'b' } }] }])
    const r = await todasLasCarpetas(d.f, 't', () => 0, 1)
    expect(r).toEqual({ completa: true, filas: [{ id: 'a', nombre: 'A', padre: 'r', unidad: null }, { id: 'b', nombre: 'B', padre: 'a', unidad: null }] })
    expect(d.urls).toHaveLength(2)
    expect(d.urls.every((u) => u.startsWith('GET ') && u.includes('corpora=allDrives'))).toBe(true)
  })
  it('si se acaba el tiempo o Google avisa de que falta algo, lo dice', async () => {
    expect((await todasLasCarpetas(doble([]).f, 't', () => 2, 1)).completa).toBe(false)
    expect((await ficherosDesde(doble([{ incompleteSearch: true, files: [] }]).f, 't', '2026-10-01', () => 0, 1)).completa).toBe(false)
  })
})
