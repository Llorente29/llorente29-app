// tests/unit/modules/conta/menu/menu.test.ts
//
// Sumied (26/12) · El menú nuevo se va a retocar mucho (nombres, sitios, iconos): aquí se vigila que al mover una pantalla
// en datosMenu.ts no se pierda ninguna, que cada dirección exista y que no haya dos ids iguales.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTA, rutaConta } from '@/config/navegacion'
import { rutasDelMenuDeAntes } from '@/modules/conta/cinta360/queSale'
import { sinConsulta, todosLosBotones } from '@/modules/conta/cinta360/mapaCinta'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { AREAS, FAVORITAS_DE_SERIE, HOY, INICIO, REVISAR, ZONAS } from '@/modules/conta/menu/datosMenu'
import {
  abrirPestana, areasQueSalen, buscarEnElMenu, cambiarPestana, cifraCorta, claveAbierta, cuentaDe, cuentaDelArea, dondeEstas, faltanEn, leerAbiertas, letrasDeEmpresa, rutaDeVecina, sueltasQueSalen, todasLasQueSalen, type Abierta,
} from '@/modules/conta/menu/modeloMenu'
import { sumarPorRevisar } from '@/modules/conta/menu/usePorRevisar'
import { delPerfil, leerFavoritas, menuDeLaDireccion, TOPE_FAVORITAS } from '@/modules/conta/menu/preferencias'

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
    for (const a of AREAS) for (const t of a.tarjetas) expect(t.pantallas.length, `${a.nombre} › ${t.titulo}`).toBeGreaterThan(0)
  })
  it('ninguna dirección en dos sitios, salvo los modelos que se hacen en la misma pantalla', () => {
    const rutas = pantallas.filter((p) => !p.numero).map((p) => p.ruta)
    expect(rutas.filter((x, i) => rutas.indexOf(x) !== i)).toEqual([])
  })
  it('las zonas y las favoritas de serie apuntan a algo que existe', () => {
    for (const z of Object.values(ZONAS)) expect(AREAS.some((a) => a.id === z), z).toBe(true)
    for (const f of FAVORITAS_DE_SERIE) expect(pantallas.some((p) => p.id === f), f).toBe(true)
  })
  it('lo que tiene la cinta verde está en el menú nuevo', () => {
    const hay = new Set(rutasDe([...SUELTAS, ...pantallas]))
    expect(todosLosBotones().flatMap(({ boton }) => (boton.ruta && !hay.has(boton.ruta) ? [boton.ruta] : []))).toEqual([])
  })
})

describe.each(Object.entries(EMPRESAS))('Menú nuevo · nada se pierde · %s', (_, ctx) => {
  const areas = areasQueSalen(ctx)
  const salen = todasLasQueSalen(areas).map((x) => x.pantalla)
  it('cada pantalla del menú de siempre tiene su sitio, y «Buscar todo» la encuentra por su nombre nuevo', () => {
    const hay = new Set(rutasDe([...SUELTAS, ...salen]))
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
  it('la misma pantalla de la misma empresa no se repite y recuerda por dónde ibas; la de otra empresa, aparte', () => {
    let l = abrirPestana([a('mayor')], a('mayor', 'e1', '/mayor?cuenta=572'))
    expect(l).toEqual([a('mayor', 'e1', '/mayor?cuenta=572')])
    l = abrirPestana(l, a('mayor', 'e2'))
    expect(l).toHaveLength(2)
  })
  it('si no caben más, sale la más vieja', () => {
    expect(abrirPestana([a('x'), a('y')], a('z'), 2).map((x) => x.pantalla)).toEqual(['y', 'z'])
  })
  it('saltar a una vecina ocupa la pestaña de la que se deja, sin repetir', () => {
    expect(cambiarPestana([a('x'), a('y')], claveAbierta(a('x')), a('z')).map((x) => x.pantalla)).toEqual(['z', 'y'])
    expect(cambiarPestana([a('x'), a('y')], claveAbierta(a('x')), a('y')).map((x) => x.pantalla)).toEqual(['y'])
  })
  it('lo guardado que no se entiende no rompe nada', () => {
    expect(leerAbiertas('{roto')).toEqual([])
    expect(leerAbiertas('[{"pantalla":1}]')).toEqual([])
  })
})

describe('Menú nuevo · lo de cada persona', () => {
  const aqui = { menu: 'nuevo' as const, color: 'granate', favoritas: ['mayor'] }
  it('es el de todos; quien eligió el de antes sigue con él; el perfil manda sobre lo de este ordenador', () => {
    expect(delPerfil({}, { ...aqui, menu: 'antes' }, null).menu).toBe('nuevo')
    expect(delPerfil({ sumied_menu: 'antes' }, aqui, null).menu).toBe('antes')
    expect(delPerfil({ sumied_menu: 'nuevo' }, { ...aqui, menu: 'antes' }, null).menu).toBe('nuevo')
    expect(delPerfil({ sumied_menu: 'nuevo' }, aqui, 'antes').menu).toBe('antes')
  })
  it('el color del perfil, si se entiende; si no, el de este ordenador', () => {
    expect(delPerfil({ sumied_color: 'marino' }, aqui, null).color).toBe('marino')
    expect(delPerfil({ sumied_color: 'nada' }, aqui, null).color).toBe('granate')
  })
  it('las favoritas: las de serie hasta que elige; vacío es ninguna; con tope', () => {
    expect(leerFavoritas(undefined)).toEqual(FAVORITAS_DE_SERIE)
    expect(leerFavoritas('')).toEqual([])
    expect(leerFavoritas(Array.from({ length: 60 }, (_, i) => `x${i}`).join(','))).toHaveLength(TOPE_FAVORITAS)
  })
  it('la dirección: ?menu=nuevo, ?menu=antes o nada', () => {
    expect(['?menu=nuevo', '?menu=antes', '?menu=otro', ''].map(menuDeLaDireccion)).toEqual(['nuevo', 'antes', null, null])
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
  it('las letras de la empresa', () => {
    expect(['Talleres Ficticio, S.L.', 'Ñandú', '', null].map(letrasDeEmpresa)).toEqual(['TF', 'Ñ', '·', '·'])
  })
  it('los marcos: el menú nuevo va antes que la cinta y el núcleo', () => {
    const txt = readFileSync('src/modules/conta/nucleo/MarcoSegun.tsx', 'utf8')
    const menu = txt.indexOf('if (menuNuevo) return <MarcoMenu>')
    expect(menu).toBeGreaterThan(txt.indexOf('if (enPestana) return'))
    expect(menu).toBeLessThan(txt.indexOf("if (piel === 'cinta')"))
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
