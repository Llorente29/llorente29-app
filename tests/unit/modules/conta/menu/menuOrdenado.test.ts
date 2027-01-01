// tests/unit/modules/conta/menu/menuOrdenado.test.ts
//
// «Ordenar Sumied», paso 1 (Julio, 01/01/2027) · El menú ordenado enseña las mismas pantallas que el de antes, en otro sitio:
// ninguna se queda sin él, ninguna sale dos veces y los permisos siguen valiendo. Y las pestañas de los clientes abiertos.

import { describe, expect, it } from 'vitest'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { AREAS, HOY, INICIO, REVISAR } from '@/modules/conta/menu/datosMenu'
import { areasQueSalen, cuentaDelArea, dondeEstas, sueltasQueSalen, todasLasQueSalen } from '@/modules/conta/menu/modeloMenu'
import { conMisPermisos } from '@/modules/conta/menu/permisosDelMenu'
import { abrirCliente, cerrarCliente, colorDe, coloresDe, leerAbiertos, TOPE_CLIENTES, type Abiertos } from '@/modules/conta/menu/ordenado/clientesAbiertos'
import { esUnDespacho, fichaDeLaDireccion, ordenarMenu, SIN_SITIO } from '@/modules/conta/menu/ordenado/ordenar'
import { CLIENTE, DESPACHO, DE_UNA_EMPRESA, PERSONA, SOLO_DE_UN_DESPACHO, VISTAS, ZONAS_CLIENTE, ZONAS_DESPACHO, ZONAS_EMPRESA } from '@/modules/conta/menu/ordenado/reparto'

const base: Contexto = { hosteleria: false, diez: false, interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']) }
const todo = { crm: true, renta: true, erp10: true, demo: true, ventasPorDia: true } as const
const DESPACHOS: Record<string, Contexto> = {
  'un despacho con una sociedad': { ...base, ...todo, gestoria: true, asesoria: true },
  'un despacho con un autónomo': { ...base, ...todo, asesoria: true, estimacion: true },
  'un despacho con un restaurante': { ...base, ...todo, asesoria: true, hosteleria: true, diez: true },
  'un despacho sin CRM, Laboral ni Impuestos': { ...base, asesoria: true, interruptores: new Set() },
}
const EMPRESAS: Record<string, Contexto> = { 'una empresa': base, 'una empresa con CRM': { ...base, crm: true }, 'un autónomo con todo': { ...base, ...todo, estimacion: true } }

const ordenar = (ctx: Contexto, de: { ficha: string | null; hayEmpresa: boolean } = { ficha: 'c1', hayEmpresa: true }) => ordenarMenu(areasQueSalen(ctx), sueltasQueSalen(ctx), ctx, de)
const areasDe = (m: ReturnType<typeof ordenar>) => [...m.despacho, ...m.cliente, ...m.persona]
const idsDe = (m: ReturnType<typeof ordenar>) => todasLasQueSalen(areasDe(m)).map((x) => x.pantalla.id)
const salen = (ctx: Contexto) => [...sueltasQueSalen(ctx), INICIO, ...todasLasQueSalen(areasQueSalen(ctx)).map((x) => x.pantalla)].map((p) => p.id)
const deMas = (id: string) => id.startsWith('ficha-') || VISTAS.some((v) => v.id === id)
const repetidos = (xs: readonly string[]) => xs.filter((x, i) => xs.indexOf(x) !== i)

describe('Menú ordenado · el reparto', () => {
  it('cada id del reparto existe, y ninguno está en dos sitios del mismo menú', () => {
    const hay = new Set([HOY, REVISAR, INICIO, ...AREAS.flatMap((a) => a.tarjetas.flatMap((t) => t.pantallas))].map((p) => p.id).concat(VISTAS.map((v) => v.id)))
    const deTodos = (xs: typeof DESPACHO) => xs.flatMap((a) => a.apartados.flatMap((t) => t.ids))
    expect([...deTodos([...DESPACHO, ...CLIENTE, ...PERSONA, ...DE_UNA_EMPRESA]), ...SOLO_DE_UN_DESPACHO].filter((id) => !hay.has(id))).toEqual([])
    expect(repetidos(deTodos([...DESPACHO, ...CLIENTE, ...PERSONA]))).toEqual([])
    expect(repetidos(deTodos([...DE_UNA_EMPRESA, ...CLIENTE, ...PERSONA]))).toEqual([])
  })
  it('las zonas apuntan a áreas que existen', () => {
    const ids = (xs: typeof DESPACHO) => new Set([...xs, ...CLIENTE].map((a) => a.id))
    expect(Object.values({ ...ZONAS_CLIENTE, ...ZONAS_DESPACHO }).filter((z) => !ids(DESPACHO).has(z))).toEqual([])
    expect(Object.values({ ...ZONAS_CLIENTE, ...ZONAS_EMPRESA }).filter((z) => !ids(DE_UNA_EMPRESA).has(z))).toEqual([])
  })
})

describe.each(Object.entries(DESPACHOS))('Menú ordenado · %s', (_, ctx) => {
  it('salen las mismas pantallas que en el de antes, una vez cada una y todas colocadas', () => {
    const m = ordenar(ctx)
    expect(repetidos(idsDe(m))).toEqual([])
    expect(idsDe(m).filter((id) => !deMas(id)).sort()).toEqual([...salen(ctx)].sort())
    expect(areasDe(m).flatMap((a) => a.tarjetas).filter((t) => t.titulo === SIN_SITIO)).toEqual([])
    expect(repetidos(areasDe(m).map((a) => a.id))).toEqual([])
  })
})
describe.each(Object.entries(EMPRESAS))('Menú ordenado · %s que no es un despacho', (_, ctx) => {
  it('todo lo suyo, en un solo menú, sin lo que es solo de un despacho', () => {
    const m = ordenar(ctx, { ficha: null, hayEmpresa: true })
    expect(m.despacho).toEqual([])
    expect(idsDe(m).filter((id) => !deMas(id)).sort()).toEqual(salen(ctx).filter((id) => !SOLO_DE_UN_DESPACHO.has(id)).sort())
    expect(idsDe(m).filter((id) => SOLO_DE_UN_DESPACHO.has(id) || deMas(id))).toEqual([])
    expect(areasDe(m).flatMap((a) => a.tarjetas).filter((t) => t.titulo === SIN_SITIO)).toEqual([])
    expect(m.cliente[0].nombre).toBe('Inicio')
  })
})

describe('Menú ordenado · una cuenta con solo el CRM contratado', () => {
  const ctx: Contexto = { ...base, interruptores: new Set(), crm: true, soloCrm: true }
  const m = ordenar(ctx, { ficha: null, hayEmpresa: true })
  it('lleva lo mismo que el menú de antes: sin Inicio ni pantallas de contabilidad', () => {
    expect(idsDe(m).sort()).toEqual(salen(ctx).filter((id) => id !== INICIO.id).sort())
    expect(areasDe(m).flatMap((a) => a.tarjetas).filter((t) => t.titulo === SIN_SITIO)).toEqual([])
  })
  it('empieza por sus contactos y acaba en Ajustes', () => {
    expect(m.cliente.map((a) => a.nombre)).toEqual(['Contactos', 'Mensajes', 'Tareas', 'Ajustes'])
    expect(m.cliente.some((a) => a.grupo)).toBe(false)
  })
})

describe('Menú ordenado · lo del cliente', () => {
  const ctx = DESPACHOS['un despacho con una sociedad']
  it('con ficha y empresa: Ficha y su trabajo; sin empresa, solo la ficha; la propia, Inicio', () => {
    expect(ordenar(ctx).cliente.map((a) => a.nombre)).toEqual(['Ficha', 'Facturas', 'Bancos', 'Contabilidad', 'Impuestos', 'Laboral', 'Documentos', 'Ajustes'])
    expect(ordenar(ctx, { ficha: 'c1', hayEmpresa: false }).cliente.map((a) => a.nombre)).toEqual(['Ficha'])
    expect(ordenar(ctx, { ficha: null, hayEmpresa: true }).cliente[0].nombre).toBe('Inicio')
  })
  it('tener el CRM no hace un despacho', () => {
    expect(esUnDespacho({ ...base, crm: true })).toBe(false)
    expect(esUnDespacho({ ...base, asesoria: true })).toBe(true)
  })
  it('sabe dónde se está', () => {
    const m = ordenar(ctx)
    const en = (camino: string, search = '') => { const s = dondeEstas(areasDe(m), camino, search, null, { zonas: m.zonas, sueltas: [] }); return [s.area?.id ?? null, s.pantalla?.id ?? null] }
    expect(en('crm/hoy')).toEqual(['hoy', 'hoy'])
    expect(en('bandeja')).toEqual(['contabilidadClientes', 'revisar'])
    expect(en('bandeja', '?ver=libros&cliente=esta')).toEqual(['contabilidad', 'asientosPorAprobar'])
    expect(en('crm/clientes/c1')).toEqual(['ficha', 'ficha-actividad'])
    expect(en('crm/clientes/c1', '?p=cobros')).toEqual(['ficha', 'ficha-cobros'])
    expect(en('despacho/simulacro', '?ver=aplazamientos')).toEqual(['notificaciones', 'simulacroAplazamientos'])
    expect(en('ventas/clientes-y-cuotas/cuotas-del-mes')).toEqual(['cobros', 'cuotasMes'])
    expect(en('plan/572')).toEqual(['contabilidad', null])
  })
  it('la ficha de la dirección, y lo que no lo es', () => {
    expect(fichaDeLaDireccion('crm/clientes/abc')).toBe('abc')
    for (const x of ['crm/clientes', 'crm/clientes/importar', 'crm/clientes/duplicados', 'crm/clientes/campos', 'crm/hoy']) expect(fichaDeLaDireccion(x), x).toBeNull()
  })
  it('lo que una persona no puede ver tampoco sale aquí, ni sus vistas', () => {
    const solo = conMisPermisos(areasQueSalen(ctx), { libre: false, modulos: {}, apartados: { 'contabilidad.asientos': 2 } } as unknown as Parameters<typeof conMisPermisos>[1])
    const ids = idsDe(ordenarMenu(solo, sueltasQueSalen(ctx), ctx, { ficha: 'c1', hayEmpresa: true }))
    expect(ids).toContain('diario')
    for (const x of ['cobroMes', 'cuotasMes', 'notificaciones', 'notificacionesCartas', 'certificados', 'usuarios', 'balance', 'casar']) expect(ids, x).not.toContain(x)
  })
  it('los números de Hoy y de lo que hay por revisar van con su área', () => {
    const m = ordenar(ctx)
    const de = (id: string) => cuentaDelArea(m.despacho.find((a) => a.id === id)!, { hoy: 3, porRevisar: 41, crm: 5 })
    expect([de('hoy'), de('contabilidadClientes'), de('mensajes')]).toEqual([3, 41, 5])
  })
})

describe('Menú ordenado · los clientes abiertos', () => {
  const c = (n: number, url = `/c${n}`, nombre = `Cliente inventado ${n}`) => ({ ficha: `f${n}`, empresa: n % 2 ? `e${n}` : null, nombre, nif: null, url })
  const abrir = (...ns: number[]) => ns.reduce<Abiertos>((a, n) => abrirCliente(a, c(n)), { clientes: [], despacho: null })
  it('cada uno una vez, recuerda por dónde iba y no cambia de color ni de sitio', () => {
    const a = abrir(1, 2)
    const b = abrirCliente(a, { ...c(1, '/mayor'), ficha: null, nombre: 'Otro nombre' })
    expect(b.clientes.map((x) => [x.ficha, x.url, x.nombre])).toEqual([['f1', '/mayor', 'Cliente inventado 1'], ['f2', '/c2', 'Cliente inventado 2']])
    expect(b.clientes.map((x) => x.color)).toEqual(a.clientes.map((x) => x.color))
  })
  it('ocho clientes con la misma inicial, ocho colores', () => {
    expect(new Set(abrir(1, 2, 3, 4, 5, 6, 7, 8).clientes.map((x) => x.color)).size).toBe(8)
  })
  it('se cierran de uno en uno, y hay un tope', () => {
    expect(cerrarCliente(abrir(1, 2, 3), { ficha: 'f2', empresa: null }).clientes.map((x) => x.ficha)).toEqual(['f1', 'f3'])
    expect(abrir(...Array.from({ length: 20 }, (_, i) => i + 1)).clientes).toHaveLength(TOPE_CLIENTES)
  })
  it('lo guardado que no se entiende no rompe nada', () => {
    for (const x of [null, '{roto', '[]', '{"clientes":3}', '{"clientes":[{"nombre":1}]}']) expect(leerAbiertos(x).clientes).toEqual([])
  })
})

describe('Menú ordenado · el color de cada cliente', () => {
  const c = (empresa: string, color: number) => ({ ficha: null, empresa, nombre: empresa, nif: null, color, url: '/conta' })
  it('manda el que su empresa ha elegido, y nadie más abierto lo lleva', () => {
    const elegidos = new Map([['b', { color: '#1E63C9', serie: 2 }]])
    expect(coloresDe([c('a', 2), c('b', 5), c('d', 3)], elegidos)).toEqual([colorDe(4), '#1E63C9', colorDe(3)])
  })
  it('sin elegir, cada uno el suyo de serie', () => {
    expect(coloresDe([c('a', 2), c('b', 5)], new Map())).toEqual([colorDe(2), colorDe(5)])
  })
  it('dos que han elegido el mismo lo llevan los dos', () => {
    const suyo = { color: '#1E63C9', serie: 2 }
    expect(coloresDe([c('a', 1), c('b', 5)], new Map([['a', suyo], ['b', suyo]]))).toEqual(['#1E63C9', '#1E63C9'])
  })
})
