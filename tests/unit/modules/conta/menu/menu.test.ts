// tests/unit/modules/conta/menu/menu.test.ts
//
// Sumied (26/12) · El menú nuevo se va a retocar mucho (nombres, sitios, iconos): aquí se vigila que al mover una pantalla
// en datosMenu.ts no se pierda ninguna, que cada dirección exista y que no haya dos ids iguales.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTA, rutaConta } from '@/config/navegacion'
import { rutasDelMenuDeAntes } from '@/modules/conta/cinta360/queSale'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { loQueSeVe } from '@/modules/conta/crm/contrato/contrato'
import { AREAS, FAVORITAS_DE_SERIE, HOY, INICIO, MEDIDAS, REVISAR, ZONAS } from '@/modules/conta/menu/datosMenu'
import {
  apartadosDe, areasQueSalen, llevaClientes, buscarEnElMenu, cifraCorta, claveAbierta, cuentaDe, cuentaDelArea, dondeEstas, faltanEn, leerAbiertas, letrasDeEmpresa, ponerEnAbierta, repartirAbiertas, rutaDeVecina, sueltasQueSalen, todasLasQueSalen, visitar, type Abierta,
} from '@/modules/conta/menu/modeloMenu'
import { funcionQueLlega, MENU_LABORAL, rutaDeFuncion } from '@/modules/conta/menu/menuLaboral'
import { sumarPorRevisar } from '@/modules/conta/menu/usePorRevisar'
import { delPerfil, leerFavoritas, TOPE_FAVORITAS } from '@/modules/conta/menu/preferencias'

const sinConsulta = (ruta: string): string => ruta.split('?')[0]
const TODOS = new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos'])
const base: Contexto = { hosteleria: false, diez: false, interruptores: TODOS }
const EMPRESAS: Record<string, Contexto> = {
  'una sociedad': base,
  'sin Laboral ni Impuestos': { ...base, interruptores: new Set() },
  'un autónomo en estimación': { ...base, estimacion: true },
  'un autónomo sin interruptores': { ...base, estimacion: true, interruptores: new Set() },
  'un restaurante con Diez': { ...base, hosteleria: true, diez: true },
  'un restaurante en estimación con Diez': { ...base, hosteleria: true, diez: true, estimacion: true },
  'la gestoría, con todo': { ...base, gestoria: true, asesoria: true, crm: true, renta: true, erp10: true, demo: true, ventasPorDia: true },
  'la asesoría con un cliente autónomo': { ...base, asesoria: true, crm: true, renta: true, erp10: true, estimacion: true },
}
const SUELTAS = [HOY, REVISAR, INICIO]
const pantallas = AREAS.flatMap((a) => a.tarjetas.flatMap((t) => t.pantallas))
const rutasDe = (ps: typeof pantallas) => ps.flatMap((p) => [p.ruta, ...(p.formas ?? []).map((f) => f.ruta)])

describe('Menú nuevo · los datos', () => {
  const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const R = CONTA.rutas as Record<string, string>
  const montadas = [...txt.matchAll(/path:\s*(?:CONTA\.rutas\.(\w+)|'([^']*)'|`\$\{CONTA\.rutas\.(\w+)\}([^`]*)`)/g)]
    .map((m) => (m[1] ? R[m[1]] : m[2] !== undefined ? m[2] : `${R[m[3]]}${m[4]}`))
    .filter((r) => r !== '*')
    .map((r) => new RegExp(`^${r.replace(/:\w+/g, '[^/]+')}$`))

  it('cada dirección existe en module.tsx', () => {
    expect(rutasDe([...SUELTAS, ...pantallas]).filter((r) => !montadas.some((m) => m.test(sinConsulta(r))))).toEqual([])
  })
  it('ningún id repetido, tampoco los de las áreas', () => {
    const ids = [...SUELTAS, ...pantallas].map((x) => x.id)
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([])
    expect(new Set(AREAS.map((a) => a.id)).size).toBe(AREAS.length)
  })
  it('cada pantalla con su icono o su número, y ninguna tarjeta vacía', () => {
    expect(pantallas.filter((p) => !p.icono === !p.numero).map((p) => p.id)).toEqual([])
    for (const a of AREAS) for (const t of a.tarjetas) expect(t.pantallas.length + (t.sinHacer?.length ?? 0), `${a.nombre} › ${t.titulo}`).toBeGreaterThan(0)
  })
  it('ninguna dirección en dos sitios, salvo los modelos que se hacen en la misma pantalla', () => {
    const rutas = pantallas.filter((p) => !p.numero).map((p) => p.ruta)
    expect(rutas.filter((x, i) => rutas.indexOf(x) !== i)).toEqual([])
  })
  it('las zonas y las favoritas de serie apuntan a algo que existe', () => {
    for (const z of Object.values(ZONAS)) expect(AREAS.some((a) => a.id === z), z).toBe(true)
    for (const f of FAVORITAS_DE_SERIE) expect(pantallas.some((p) => p.id === f), f).toBe(true)
  })
})

describe.each(Object.entries(EMPRESAS))('Menú nuevo · nada se pierde · %s', (_, ctx) => {
  const areas = areasQueSalen(ctx)
  const salen = todasLasQueSalen(areas).map((x) => x.pantalla)
  it('cada pantalla del menú de siempre tiene su sitio, y «Buscar todo» la encuentra por su nombre nuevo', () => {
    // ASP1 · Las cuatro «llega» de antes son hoy funciones en gris del menú de Laboral.
    const sinHacer = ctx.interruptores.has('conta_laboral') ? MENU_LABORAL.flatMap((a) => a.grupos.flatMap((g) => g.funciones.filter((f) => !f.pantalla).map(rutaDeFuncion))) : []
    const hay = new Set([...rutasDe([...SUELTAS, ...salen]), ...sinHacer])
    expect([...rutasDelMenuDeAntes(ctx)].filter((r) => !hay.has(r))).toEqual([])
    expect(salen.filter((p) => !buscarEnElMenu(p.nombre, areas, rutaConta).some((o) => o.ruta === rutaConta(p.ruta))).map((p) => p.id)).toEqual([])
  })
  it('dos pantallas de la misma área no se llaman igual', () => {
    for (const a of areas) {
      const nombres = a.tarjetas.flatMap((t) => t.pantallas.map((p) => p.nombre))
      expect(nombres.filter((x, i) => nombres.indexOf(x) !== i), a.nombre).toEqual([])
    }
  })
})

describe('Menú nuevo · dónde estás', () => {
  const areas = areasQueSalen({ ...base, asesoria: true, crm: true })
  const en = (camino: string, search = '', pulsada: string | null = null) => {
    const s = dondeEstas(areas, camino, search, pulsada)
    return [s.area?.id ?? null, s.pantalla?.id ?? null, s.exacta]
  }
  it('la pantalla abierta, una de sus formas o una ficha de más adentro', () => {
    expect(en('libros/mayor/libro-mayor')).toEqual(['contabilidad', 'mayor', true])
    expect(en('libros/mayor/mayor-nuevo')).toEqual(['contabilidad', 'mayorNuevo', true])
    expect(en('libros/balances/balance', '?ver=detallado')).toEqual(['contabilidad', 'balance', true])
    expect(en('ventas/facturas/123')).toEqual(['facturas', 'emitidas', false])
  })
  it('Hoy, Revisar e Inicio no son de ningún área; los asientos por aprobar, de Contabilidad', () => {
    expect(en('crm/hoy')).toEqual([null, 'hoy', true])
    expect(en('bandeja')).toEqual([null, 'revisar', true])
    expect(en('bandeja', '?ver=recibidas')).toEqual([null, 'revisar', true])
    expect(en('bandeja', '?ver=libros')).toEqual([null, 'revisar', true])
    expect(en('bandeja', '?ver=libros&cliente=esta')).toEqual(['contabilidad', 'asientosPorAprobar', true])
  })
  it('con tres modelos en la misma pantalla, el que se pulsó; sin saberlo, ninguno se marca', () => {
    expect(en('impuestos/trimestre', '?de=modelos', 'm111')).toEqual(['impuestos', 'm111', true])
    expect(en('impuestos/trimestre', '?de=modelos')[2]).toBe(false)
  })
  it('lo que no está en el menú cae en su zona', () => {
    expect(en('plan/572')).toEqual(['contabilidad', null, false])
    expect(en('no/existe')).toEqual([null, null, false])
  })
})

describe('Menú nuevo · las pantallas abiertas', () => {
  const a = (pantalla: string, empresa: string | null = 'e1', url = `/${pantalla}`): Abierta => ({ pantalla, nombre: pantalla, empresa, nombreEmpresa: null, url })
  const ids = (l: readonly Abierta[]) => l.map((x) => x.pantalla)
  const trabajada = (l: readonly Abierta[], p: string) => ponerEnAbierta(l, claveAbierta(a(p)), { trabajada: true })
  const con = (...ps: string[]) => ps.reduce<readonly Abierta[]>((l, p) => trabajada(visitar(l, a(p)), p), [])
  it('la misma pantalla de la misma empresa no se repite y recuerda por dónde ibas; la de otra empresa, aparte', () => {
    let l = visitar([a('mayor')], a('mayor', 'e1', '/mayor?cuenta=572'))
    expect(l.map((x) => x.url)).toEqual(['/mayor?cuenta=572'])
    l = visitar(l, a('mayor', 'e2'))
    expect(l).toHaveLength(2)
  })
  it('pasar por una pantalla no la deja abierta; trabajar en ella, sí', () => {
    const l = trabajada(visitar(visitar(visitar([], a('x')), a('y')), a('z')), 'y')
    expect(ids(repartirAbiertas(l).abiertas)).toEqual(['y'])
    expect(ids(repartirAbiertas(l).recientes)).toEqual(['z', 'x'])
  })
  it('la sexta echa a la que lleva más tiempo sin usarse, y nunca a una fijada; cada una sigue en su sitio', () => {
    let l = con('a', 'b', 'c', 'd', 'e')
    l = ponerEnAbierta(l, claveAbierta(a('a')), { fijada: true })
    l = visitar(l, a('b'))
    l = trabajada(visitar(l, a('f')), 'f')
    const r = repartirAbiertas(l)
    expect(ids(r.abiertas)).toEqual(['a', 'b', 'd', 'e', 'f'])
    expect(ids(r.recientes)).toEqual(['c'])
  })
  it('cerrada, queda en Recientes; y lo fijado no se olvida aunque se pase por muchas', () => {
    let l = ponerEnAbierta(con('a', 'b'), claveAbierta(a('b')), { trabajada: false, fijada: false })
    expect(ids(repartirAbiertas(l).recientes)).toEqual(['b'])
    l = ponerEnAbierta(l, claveAbierta(a('a')), { fijada: true })
    for (let i = 0; i < 40; i++) l = visitar(l, a(`p${i}`))
    expect(l).toHaveLength(MEDIDAS.recordadas)
    expect(ids(repartirAbiertas(l).abiertas)).toEqual(['a'])
  })
  it('lo guardado que no se entiende no rompe nada', () => {
    expect(leerAbiertas('{roto')).toEqual([])
    expect(leerAbiertas('[{"pantalla":1}]')).toEqual([])
  })
})

describe('Menú nuevo · lo de cada persona', () => {
  const aqui = { color: 'granate', favoritas: ['mayor'], menu: null, plegado: false }
  it('el color del perfil, si se entiende; si no, el de este ordenador', () => {
    expect(delPerfil({ sumied_color: 'marino' }, aqui).color).toBe('marino')
    expect(delPerfil({ sumied_color: 'nada' }, aqui).color).toBe('granate')
  })
  it('el menú: el que eligió; sin elegir o con algo raro, ninguno (sale el de fábrica)', () => {
    expect(delPerfil({ sumied_menu_2027: 'ordenado', sumied_menu_plegado: 'si' }, aqui)).toMatchObject({ menu: 'ordenado', plegado: true })
    expect(delPerfil({ sumied_menu_2027: 'otro', sumied_menu: 'nuevo' }, aqui)).toMatchObject({ menu: null, plegado: false })
  })
  it('las favoritas: las de serie hasta que elige; vacío es ninguna; con tope', () => {
    expect(leerFavoritas(undefined)).toEqual(FAVORITAS_DE_SERIE)
    expect(leerFavoritas('')).toEqual([])
    expect(leerFavoritas(Array.from({ length: 60 }, (_, i) => `x${i}`).join(','))).toHaveLength(TOPE_FAVORITAS)
  })
})

describe('Menú nuevo · una empresa que no es un despacho', () => {
  const ids = (ctx: Contexto) => areasQueSalen(ctx).map((a) => a.id)
  it('no ve la cartera, el CRM ni las cuotas; lo de su cuenta, con su nombre', () => {
    const areas = areasQueSalen(base)
    expect(ids(base)).not.toContain('clientes')
    expect(ids(base)).not.toContain('crm')
    expect(areas.find((a) => a.id === 'despacho')?.nombre).toBe('Administración')
    expect(areas.find((a) => a.id === 'despacho')?.tarjetas.map((t) => t.titulo)).toEqual(['Equipo y permisos', 'El programa'])
    expect(sueltasQueSalen(base).map((p) => p.id)).toEqual(['revisar'])
  })
  it('sin Laboral ni Impuestos en la cuenta, no salen', () => {
    const sin = ids({ ...base, interruptores: new Set() })
    expect(sin).not.toContain('personal')
    expect(sin).not.toContain('impuestos')
    expect(ids({ ...base, interruptores: new Set(), estimacion: true })).toContain('impuestos')
  })
  it('una empresa con el CRM sigue siendo una empresa: sus clientes, mensajes, tareas y embudos, y nada de despacho', () => {
    const ctx = { ...base, crm: true }
    const areas = areasQueSalen(ctx)
    const de = (id: string) => areas.find((a) => a.id === id)?.tarjetas.flatMap((t) => t.pantallas.map((p) => p.id)) ?? []
    expect(llevaClientes(ctx)).toBe(false)
    expect(areas.find((a) => a.id === 'clientes')?.nombre).toBe('Clientes')
    expect(de('clientes')).toEqual(['clientes', 'importar', 'duplicados', 'campos'])
    expect(de('crm')).toEqual(expect.arrayContaining(['bandeja', 'whatsapp', 'chatEquipo', 'tareas', 'embudos']))
    for (const x of ['constituciones', 'cobros', 'papelesPedidos', 'agentes', 'copiaBitrix', 'repartoBitrix']) expect(de('crm')).not.toContain(x)
    expect(areas.map((a) => a.id)).toContain('contabilidad')
  })
  it('con solo el CRM contratado, nada de contabilidad, y todo lo que sale se abre', () => {
    const ctx = { ...base, interruptores: new Set<string>(), crm: true, renta: true, soloCrm: true }
    const areas = areasQueSalen(ctx)
    expect(areas.map((a) => a.id)).toEqual(['clientes', 'crm', 'ajustes'])
    expect(sueltasQueSalen(ctx).map((p) => p.id)).toEqual(['hoy'])
    for (const a of areas) for (const t of a.tarjetas) for (const p of t.pantallas) {
      expect(loQueSeVe(p.ruta.startsWith('crm') ? 'crm' : 'conta', `/conta/${p.ruta.split('?')[0]}`, { contratado: true, soloCrm: true }), p.id).toBe('pantalla')
    }
  })
  it('un despacho lo ve todo', () => {
    expect(ids({ ...base, asesoria: true, crm: true })).toEqual(AREAS.map((a) => a.id))
    expect(sueltasQueSalen({ ...base, crm: true }).map((p) => p.id)).toEqual(['hoy', 'revisar'])
  })
})

describe('Menú nuevo · los detalles', () => {
  it('al pasar a una vecina se lleva la campaña elegida, y nada más', () => {
    expect(rutaDeVecina('renta/tarifas', ['ano'], '?ano=2025&q=x')).toBe('renta/tarifas?ano=2025')
    expect(rutaDeVecina('renta/tarifas', ['ano'], '')).toBe('renta/tarifas')
    expect(rutaDeVecina('a?b=1', undefined, '?ano=2025')).toBe('a?b=1')
  })
  it('lo que falta, según el tipo de empresa', () => {
    const conta = AREAS.find((a) => a.id === 'contabilidad')!
    expect(faltanEn(conta, base)).toContain('Amortizar')
    expect(faltanEn(conta, { ...base, estimacion: true })).not.toContain('Amortizar')
  })
  it('AUT2 · una sola «Facturas recibidas»: la del libro si lleva libros, la de los asientos si lleva plan general', () => {
    const recibidas = (ctx: Contexto) => todasLasQueSalen(areasQueSalen(ctx)).map((x) => x.pantalla).filter((x) => /recibidas/i.test(x.nombre) && !/importar|pedir/i.test(x.nombre)).map((x) => x.id)
    expect(recibidas({ ...base, estimacion: true })).toEqual(['estRecibidas'])
    expect(recibidas(base)).toContain('recibidas')
    expect(recibidas(base)).not.toContain('estRecibidas')
    const una = todasLasQueSalen(areasQueSalen({ ...base, estimacion: true })).map((x) => x.pantalla).find((x) => x.id === 'estRecibidas')
    expect(una?.nombre).toBe('Facturas recibidas')
    expect(una?.cuenta).toEqual(['recibidas', 'aclarar'])
  })
  it('las letras de la empresa', () => {
    expect(['Talleres Ficticio, S.L.', 'Ñandú', '', null].map(letrasDeEmpresa)).toEqual(['TF', 'Ñ', '·', '·'])
  })
  it('un solo marco para todas las pantallas; el menú ordenado o el de antes lo elige cada persona (Julio, 01/01/2027)', () => {
    const modulo = readFileSync('src/modules/conta/module.tsx', 'utf8')
    expect(modulo).toContain('<EmpresasProveedor><MarcoMenu><SegunContrato de="conta">{pagina}</SegunContrato></MarcoMenu></EmpresasProveedor>')
    const marco = readFileSync('src/modules/conta/menu/MarcoMenu.tsx', 'utf8')
    expect(marco).toContain('Volver al menú de antes')
    expect(marco).toContain('Probar el menú nuevo')
  })
})

describe('Menú nuevo · los números de lo que espera', () => {
  const conta = AREAS.find((a) => a.id === 'contabilidad')!
  const diario = pantallas.find((p) => p.id === 'diario')!
  it('lo que sale en dos pantallas se suma una vez en su área', () => {
    expect(cuentaDe(diario, { libros: 7 })).toBe(7)
    expect(cuentaDe(pantallas.find((p) => p.id === 'asientosPorAprobar')!, { libros: 7 })).toBe(7)
    expect(cuentaDelArea(conta, { libros: 7 })).toBe(7)
  })
  it('lo que no se sabe no sale', () => {
    expect(cuentaDe(diario, {})).toBe(0)
    expect(cuentaDelArea(conta, { libros: null })).toBe(0)
  })
  it('Revisar suma lo que se ha podido contar de todos los clientes', () => {
    const p = (f: number | null, a: number | null, b: number | null) => ({ facturasParaMirar: f, asientosPorValidar: a, bancosConfirmar: b }) as Parameters<typeof sumarPorRevisar>[0][number]
    expect(sumarPorRevisar([p(1, 2, 3), p(4, null, 0), null])).toBe(10)
    expect(sumarPorRevisar([null, p(null, null, null)])).toBeNull()
  })
  it('más de 999 no cabe', () => { expect([cifraCorta(999), cifraCorta(1000)]).toEqual(['999', '999+']) })
})

describe('ASP1 · el menú de Laboral', () => {
  const funciones = MENU_LABORAL.flatMap((a) => a.grupos.flatMap((g) => g.funciones.map((f) => ({ a: a.nombre, g: g.titulo, f }))))
  it('las 133 funciones de la maqueta están, en su apartado y su grupo', () => {
    const pedidas = JSON.parse(readFileSync('tests/unit/modules/conta/menu/funcionesLaboral.json', 'utf8')) as [string, string, string][]
    expect(pedidas).toHaveLength(133)
    const hay = new Set(funciones.map((x) => `${x.a}|${x.g}|${x.f.nombre}`))
    expect(pedidas.map((x) => x.join('|')).filter((x) => !hay.has(x))).toEqual([])
  })
  it('las pantallas de antes del cambio siguen teniendo sitio, y las hechas después', () => {
    const deAntes = ['laboralTodas', 'laboralVencimientos', 'laboralEquipo', 'laboralAlta', 'ausencias', 'nominas', 'formacion', 'centros', 'portal', 'laboralImportar', 'laboralEmpresa',
      // A1
      'laboralEnvios',
      // ASP6b
      'nominasVa', 'nominasResumen',
      // ASP7b
      'laboralConvenios',
      // ASP6c
      'nominasTrabajador', 'nominasTotal', 'nominasTotalDetalle', 'nominasTotalMedida',
      // 28/12 · La portada de Laboral, que solo estaba en el menú de antes.
      'resumenLaboral',
      'ahora', 'fichajesPorRevisar', 'control', 'registro', 'bolsa', 'recordatorios', 'kiosko', 'cuadrante', 'cambios', 'turnosTipo', 'disponibilidad', 'abiertos', 'horasContrato']
    const hay = funciones.flatMap((x) => (x.f.pantalla ? [x.f.pantalla.id] : []))
    expect([...hay].sort()).toEqual([...deAntes].sort())
    for (const que of ['contrato', 'nominasSumied', 'seguros', 'sepe']) expect(funcionQueLlega(que), que).toBeDefined()
  })
  it('lo que falta lleva a su «Todavía no», sin direcciones repetidas', () => {
    const rutas = funciones.map((x) => rutaDeFuncion(x.f))
    expect(rutas.filter((x, i) => rutas.indexOf(x) !== i)).toEqual([])
  })
  it('sale en el panel de todos: los nueve apartados en orden, un grupo por tarjeta y lo que falta en la suya', () => {
    const laboral = areasQueSalen({ ...base, asesoria: true, crm: true }).find((a) => a.id === 'personal')!
    expect(apartadosDe(laboral)).toEqual(['Plantilla', 'Nóminas', 'Variables y ausencias', 'Jornada', 'Seguros sociales', 'Trámites', 'IRPF', 'Informes', 'Herramientas'])
    for (const x of apartadosDe(laboral)) {
      const titulos = laboral.tarjetas.filter((t) => t.apartado === x).map((t) => t.titulo)
      expect(new Set(titulos).size, x).toBe(titulos.length)
    }
    const enElPanel = laboral.tarjetas.flatMap((t) => [...t.pantallas.map((p) => p.ruta), ...(t.sinHacer ?? []).map((f) => f.ruta)])
    expect(enElPanel.sort()).toEqual(funciones.map((x) => rutaDeFuncion(x.f)).sort())
    for (const a of AREAS) if (a.id !== 'personal') expect(apartadosDe(a), a.nombre).toEqual([])
  })
  it('dónde estás: el grupo de lo que se mira, también en lo que falta y en lo de más adentro', () => {
    const areas = areasQueSalen({ ...base, asesoria: true, crm: true })
    const en = (camino: string) => { const s = dondeEstas(areas, camino, ''); return [s.tarjeta?.apartado, s.tarjeta?.titulo, s.pantalla?.id ?? null, s.exacta] }
    expect(en('laboral/vencimientos')).toEqual(['Plantilla', 'Personas', 'laboralVencimientos', true])
    expect(en('laboral/persona/1')).toEqual(['Plantilla', 'Personas', 'laboralEquipo', false])
    expect(en('laboral/llega/sepe')).toEqual(['Trámites', 'Contratos', null, false])
    expect(en('laboral/nominas-pdf')).toEqual(['Nóminas', 'Nómina del mes', 'nominas', false])
  })
})

describe('La pantalla no se monta dos veces', () => {
  it('lo de la empresa inactiva va siempre puesto: al saber de quién es la pantalla no se pierde lo elegido (e2e 52333417774)', () => {
    expect(readFileSync('src/modules/conta/cinta360/CuerpoCinta.tsx', 'utf8')).toContain('<SiEstaInactiva aplica={deLaEmpresa}>{children}</SiEstaInactiva>')
  })
})
