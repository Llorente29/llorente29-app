// tests/unit/modules/conta/navegabilidad.test.ts
//
// NAV1 (navegabilidad, 18/12) · Norma de Julio: ninguna pantalla de Sumied sin camino visible.
// Cada ruta que monta src/modules/conta/module.tsx tiene que salir en un menú (la barra, la cinta del núcleo, el menú de
// la persona o el del CRM), en Ctrl K (el de Sumied o el del CRM) o en EXCEPCIONES, con su motivo. Y ningún camino lleva
// a una ruta que no existe. Detalle y auditoría: docs/conta/navegabilidad.md.
//
// Las rutas se leen del texto de module.tsx (importarlo arrastraría todas las pantallas): `path: CONTA.rutas.x`,
// `path: 'literal'` y `path: \`${CONTA.rutas.x}/resto\``.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTA, rutaLibros } from '@/config/navegacion'
import { INDICE_AJUSTES } from '@/modules/conta/mapa/vistas'
import { PRODUCTOS } from '@/modules/conta/esqueleto/productos'
import { ORDENES } from '@/modules/conta/esqueleto/ordenes'
import { MODULOS, MENU_PERSONA, botonVisible, cintaVisible, modulosVisibles } from '@/modules/conta/nucleo/mapa'
import { SECCIONES_BARRA } from '@/modules/conta/barra/mapaBarra'
import { AREAS } from '@/modules/conta/menu/datosMenu'
import { todosLosBotones } from '@/modules/conta/cinta360/mapaCinta'
import { PAGINAS_CRM, PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'
import { PAGINAS_DE_CLIENTES } from '@/modules/conta/crm/buscar/modelo'
import { AREAS_LIBROS } from '@/modules/conta/libros/navegacion'
import { opciones } from '@/modules/conta/marco/nuevo/buscar'
import type { Contexto } from '@/modules/conta/esqueleto/productos'

const R = CONTA.rutas as Record<string, string>

/** Las rutas sin camino propio, cada una con su porqué. La clave es el patrón tal como lo monta module.tsx. */
const EXCEPCIONES: Record<string, string> = {
  // Fichas y detalles: se abren desde la fila de su lista.
  'despacho/cliente/:empresa': 'paso a la ficha del cliente (crm/clientes/:cliente): desde Hoy › Clientes que necesitan algo de ti',
  'clientes-y-proveedores/proveedor/:supplierId': 'ficha: desde Contactos › Proveedores y desde cada factura recibida',
  'clientes-y-proveedores/proveedor/:supplierId/:apartado': 'apartado de la ficha del proveedor',
  'clientes-y-proveedores/proveedor/:supplierId/como-te-factura': 'apartado de la ficha del proveedor',
  'clientes-y-proveedores/:partyId': 'ficha: desde Contactos',
  'clientes-y-proveedores/:partyId/:apartado': 'apartado de la ficha del tercero',
  'plan/:codigo': 'mayor de una cuenta: desde el plan, los libros y Ctrl K («mayor 572»)',
  'laboral/persona/:id': 'ficha: desde Laboral › Equipo',
  'impuestos/iva/:ejercicio/:periodo': 'detalle: desde Impuestos',
  'impuestos/trimestre/:ejercicio/:trimestre': 'detalle: desde Impuestos › Trimestre',
  'impuestos/empresa/:empresa/trimestre/:ejercicio/:trimestre': 'detalle: desde Clientes del despacho',
  'impuestos/clientes/:empresa': 'detalle: desde Clientes del despacho',
  'documentos/recibidas/:invoiceId': 'ficha: desde Facturas recibidas',
  'documentos/catcher/:loteId': 'detalle: desde Compras › Repartidores',
  'compras/pagos/remesas/:remesaId': 'detalle: desde Pagos › Remesas',
  'ventas/cobros/remesas/:remesaId': 'detalle: desde Ventas › Cobros',
  'ventas/clientes-y-cuotas/cliente/:cliente': 'ficha: desde Clientes y cuotas › Clientes',
  'compras/liquidacion/nueva': 'acción de un proveedor y un mes: «Subir sus documentos» en Compras, Liquidaciones y Socios de marca',
  'compras/liquidacion/:liqId': 'detalle: desde Liquidaciones',
  'ventas/cierres/:cierreId': 'detalle: desde Cierres del día',
  'ventas/cierres/tpv/:diaId': 'detalle: desde Cierres del día',
  'ventas/liquidaciones/plataforma/:clave': 'detalle: desde Ventas › Liquidaciones',
  'ventas/liquidaciones/liquidacion/:id': 'detalle: desde Ventas › Liquidaciones',
  'libros/diario/libro-diario': 'el asiento abierto desde el libro diario',
  'libros/diario/:entryId': 'un asiento, desde el libro diario, los listados y la ficha de cada factura',
  'libros/diario/diario-resumido': 'el asiento abierto desde el diario resumido',
  'crm/clientes/:cliente': 'ficha: desde CRM › Clientes',
  'crm/equipo/persona/:id': 'ficha: desde CRM › Equipo › Organigrama (árbol y lista)',
  'crm/equipo/empezar': 'acción del organigrama: el botón «Montar el organigrama» de CRM › Equipo › Organigrama (y Ctrl K del CRM)',
  'ventas/facturas/:facturaId': 'ficha de una factura emitida: desde Ventas › Facturas',
  'libros/:area': 'un área de Libros: abre su primer libro; se entra por cada libro (libros/:area/:accion)',
  // Redirecciones de direcciones viejas.
  'ajustes/plan/cuenta/:codigo': 'redirección al mayor',
  'compras/liquidaciones': 'redirección a Compras › Repartidores',
  'ventas/clientes-y-cuotas/el-mes': 'redirección al Inicio de Clientes y cuotas (A19c)',
  'libros/diario/recibidas': 'redirección a Compras',
  'libros/diario/recibidas/:invoiceId': 'redirección a la factura recibida',
  'ventas/facturas/asiento/:entryId': 'redirección al asiento',
  'facturacion/emitidas': 'redirección a Ventas › Facturas',
  'facturacion/emitidas/nueva': 'redirección a Nueva factura',
  'crm/cobros': 'redirección a CRM › Embudos, pestaña Cobros',
  'crm/constituciones': 'redirección a CRM › Embudos, pestaña Constituciones',
  'ajustes/muestra-piezas': 'redirección al sistema de diseño',
  'ajustes/empresa/:apartado': 'dirección vieja del móvil: lleva a su entrada de Ajustes',
  // Pantallas que se abren a propósito por otro camino.
  libros: 'raíz de Libros: se entra por cada libro (libros/:area/:accion)',
  ventas: 'pantalla vieja de cierres; prefijo de «Cierres del día»',
  asesoria: 'la abre el correo de invitación de la asesoría, también sin sesión',
  'ajustes/sistema-diseno': 'muestra para el equipo; no se monta en producción',
  // Cuenta A (Facturación y Cobros): no se tocan aquí; encargo en docs/conta/navegabilidad.md.
  'ventas/facturas/revisar': 'cuenta A: Emitidas por revisar, sin camino (encargo pendiente)',
  'ventas/clientes-y-cuotas/cobro': 'cuenta A: Cuadre del cobro, solo por enlaces (encargo pendiente)',
  'ventas/clientes-y-cuotas/datos-de-los-clientes': 'cuenta A: Datos de los clientes, desde Clientes (encargo pendiente)',
}

/**
 * NAV0 · Las rutas que NO tienen un botón en ningún menú y solo se alcanzan por Ctrl K, por una orden o por un enlace
 * dentro de otra pantalla. Medido del código el 18/12 (b5d38f66). SOLO PUEDE ENCOGER: NAV4 las lleva a un botón.
 */
const SOLO_POR_BUSCADOR: Record<string, string> = {
  'ajustes/analitica': 'solo Ctrl K (el índice de Ajustes no la lista); NAV4',
  'compras/pagos/remesas': 'solo Ctrl K y la orden «Remesas de pagos»; NAV4',
  'ventas/facturas/nueva': 'solo la orden «Nueva factura» (Ctrl K) y el botón + de Facturas de estimación; NAV4',
  'crm/clientes/duplicados': 'solo un enlace dentro de CRM › Clientes (y su ficha); el CRM está en obras, NAV3',
  'crm/clientes/campos': 'solo un enlace dentro de CRM › Clientes; el CRM está en obras, NAV3',
  'crm/clientes/importar': 'solo un enlace dentro de CRM › Clientes y Ctrl K del CRM; el CRM está en obras, NAV3',
}
/** NAV0 · Su tamaño de hoy. Subirlo se ve en la revisión; la lista solo encoge. */
const TOPE_SOLO_POR_BUSCADOR = 6

const sinConsulta = (r: string): string => r.split('?')[0].replace(/^\/?conta\//, '').replace(/\/+$/, '')
const casa = (patron: string, ruta: string): boolean => {
  const a = patron.split('/')
  const b = sinConsulta(ruta).split('/')
  return a.length === b.length && a.every((s, i) => s.startsWith(':') || s === b[i])
}

function rutasMontadas(): string[] {
  const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const fuera: string[] = []
  for (const m of txt.matchAll(/path:\s*(?:CONTA\.rutas\.(\w+)|'([^']*)'|`\$\{CONTA\.rutas\.(\w+)\}([^`]*)`)/g)) {
    const p = m[1] ? R[m[1]] : m[2] !== undefined ? m[2] : `${R[m[3]]}${m[4]}`
    if (p === undefined) throw new Error(`module.tsx usa una ruta que no está en CONTA.rutas: ${m[0]}`)
    if (p !== '' && p !== '*') fuera.push(p)
  }
  return [...new Set(fuera)]
}

/** Todo camino visible: menús y Ctrl K, con dónde está (para el mensaje). */
function caminos(): { ruta: string; donde: string }[] {
  const c: { ruta: string; donde: string }[] = []
  for (const p of PRODUCTOS) {
    if (p.ruta) c.push({ ruta: p.ruta, donde: `barra › ${p.etiqueta}` })
    for (const t of p.pestanas) if (t.ruta) c.push({ ruta: t.ruta, donde: `barra › ${p.etiqueta} › ${t.etiqueta}` })
  }
  for (const m of MODULOS) for (const pe of m.pestanas) for (const g of pe.grupos) for (const x of g.botones) {
    if (x.ruta && !x.pruebas) c.push({ ruta: x.ruta, donde: `cinta › ${m.etiqueta} › ${x.etiqueta}` })
  }
  for (const e of MENU_PERSONA) c.push({ ruta: e.ruta, donde: `menú de la persona › ${e.etiqueta}` })
  // Paso 3 de Sumied (20/12) · La barra clara (sumied_barra) es un menú: sus secciones son botones (barra/mapaBarra.ts).
  for (const x of SECCIONES_BARRA) if (x.ruta) c.push({ ruta: x.ruta, donde: `barra clara › ${x.nombre}` })
  // Sumied (21/12) · La cinta verde (sumied_cinta) también es un menú de botones (cinta360/mapaCinta.ts): su Inicio
  // (Hoy, Resumen, Vencimientos, Bandeja) y su Clientes (Empresas, Ficha 360, Alta, Semáforo) cuentan como entrada.
  for (const { modulo, boton } of todosLosBotones()) if ((modulo.id === 'inicio' || modulo.id === 'clientes') && boton.ruta) c.push({ ruta: boton.ruta, donde: `cinta › ${modulo.nombre} › ${boton.nombre}` })
  // Sumied (26/12) · El menú nuevo (menu/datosMenu.ts) lo lleva por ahora solo quien lo enciende: de él cuenta lo que nace
  // con él y no se ve en ningún otro aspecto (Ajustes › Color del programa). Cuando sea el de todos, contará entero.
  for (const t of AREAS.find((a) => a.id === 'ajustes')!.tarjetas) for (const p of t.pantallas) if (p.id === 'color') c.push({ ruta: p.ruta, donde: `menú nuevo › Ajustes › ${p.nombre}` })
  for (const p of PAGINAS_CRM) if (p.enMenu !== false) c.push({ ruta: p.ruta, donde: `CRM › ${p.etiqueta}` })
  for (const p of PAGINAS_DE_CLIENTES) c.push({ ruta: p.ruta, donde: `Ctrl K del CRM › ${p.titulo}` })
  for (const o of ORDENES) if ('ruta' in o.a) c.push({ ruta: o.a.ruta, donde: `Ctrl K › ${o.etiqueta}` })
  for (const g of INDICE_AJUSTES) for (const e of g.entradas) c.push({ ruta: e.ruta, donde: `Ajustes › ${e.etiqueta}` })
  for (const a of AREAS_LIBROS) for (const g of a.grupos) for (const x of g.acciones) c.push({ ruta: rutaLibros(a.id, x.id), donde: `Libros › ${x.nombre}` })
  return c
}

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? ficheros(p) : /\.tsx?$/.test(f) ? [p] : []
  })
}

describe('NAV1 · ninguna pantalla de Sumied sin camino', () => {
  const rutas = rutasMontadas()
  const todos = caminos()

  it('lee las rutas de module.tsx', () => {
    expect(rutas.length).toBeGreaterThan(100)
  })

  // Un camino es de la ruta más concreta que lo recoge (la de menos parámetros): `crm/clientes/duplicados` no cuenta
  // como camino de la ficha `crm/clientes/:cliente`.
  const params = (r: string): number => r.split('/').filter((s) => s.startsWith(':')).length
  const duena = (ruta: string): string | undefined => rutas.filter((r) => casa(r, ruta)).sort((a, b) => params(a) - params(b))[0]
  const conCamino = new Set(todos.map((c) => duena(c.ruta)))

  it('cada ruta sale en un menú, en Ctrl K o en EXCEPCIONES con su motivo', () => {
    const sinCamino = rutas.filter((r) => !conCamino.has(r) && !EXCEPCIONES[r])
    expect(sinCamino, 'Ruta sin camino: ponla en un menú (productos.ts, mapa/pantallas.ts o crm/menu.ts) o en EXCEPCIONES con su motivo').toEqual([])
  })

  it('ninguna excepción sobra: existe y de verdad no tiene camino', () => {
    const sobran = Object.keys(EXCEPCIONES).filter((r) => !rutas.includes(r) || conCamino.has(r))
    expect(sobran, 'Quita de EXCEPCIONES lo que ya no existe o ya tiene camino').toEqual([])
    for (const motivo of Object.values(EXCEPCIONES)) expect(motivo.length).toBeGreaterThan(10)
  })

  it('ningún menú ni orden lleva a una ruta que no existe', () => {
    const rotos = todos.filter((c) => !rutas.some((r) => casa(r, c.ruta))).map((c) => `${c.donde} → ${c.ruta}`)
    expect(rotos).toEqual([])
  })

  it('ningún enlace escrito a mano (`/conta/…`) lleva a una ruta que no existe', () => {
    const rotos: string[] = []
    for (const f of ficheros('src')) {
      readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
        for (const m of l.matchAll(/['"`]\/conta\/([^'"`?#$]*)/g)) {
          const r = m[1].replace(/\/$/, '')
          if (r && !rutas.some((p) => casa(p, r))) rotos.push(`${f}:${i + 1} → /conta/${m[1]}`)
        }
      })
    }
    expect(rotos).toEqual([])
  })
})

describe('NAV1 · Ctrl K encuentra lo que solo estaba en la cinta', () => {
  const ctx = { hosteleria: false, diez: false, gestoria: true, interruptores: new Set<string>() }
  const rutasDe = (q: string): string[] => opciones(q, false, ctx).map((r) => r.ruta ?? '')

  it('Parámetros, Series, Novedades y Administración', () => {
    expect(rutasDe('parametros')).toContain('/conta/ajustes/parametros')
    expect(rutasDe('series')).toContain('/conta/ajustes/series')
    expect(rutasDe('novedades')).toContain('/conta/ayuda/novedades')
    expect(rutasDe('informe de accesos')).toContain('/conta/administracion/informe-accesos')
  })

  it('las remesas de pagos y los certificados del despacho', () => {
    expect(rutasDe('remesa')).toContain('/conta/compras/pagos/remesas')
    expect(rutasDe('certificados y notificaciones')).toContain('/conta/despacho/certificados')
  })
})

/** NAV0 · Las entradas con BOTÓN: barra, barra clara, cinta, menú de la persona, menú del CRM e índice de Ajustes. Ctrl K, las órdenes y los enlaces no cuentan. */
function entradas(): { ruta: string; donde: string }[] {
  const c: { ruta: string; donde: string }[] = []
  for (const p of PRODUCTOS) {
    if (p.ruta) c.push({ ruta: p.ruta, donde: `barra › ${p.etiqueta}` })
    for (const t of p.pestanas) if (t.ruta) c.push({ ruta: t.ruta, donde: `barra › ${p.etiqueta} › ${t.etiqueta}` })
  }
  for (const m of MODULOS) for (const pe of m.pestanas) for (const g of pe.grupos) for (const x of g.botones) {
    if (x.ruta && !x.pruebas) c.push({ ruta: x.ruta, donde: `cinta › ${m.etiqueta} › ${x.etiqueta}` })
  }
  for (const e of MENU_PERSONA) c.push({ ruta: e.ruta, donde: `menú de la persona › ${e.etiqueta}` })
  for (const p of PAGINAS_CRM_EN_MENU) c.push({ ruta: p.ruta, donde: `CRM › ${p.etiqueta}` })
  // Paso 3 de Sumied (20/12) · Las secciones de la barra clara son botones (barra/mapaBarra.ts).
  for (const x of SECCIONES_BARRA) if (x.ruta) c.push({ ruta: x.ruta, donde: `barra clara › ${x.nombre}` })
  // Sumied (21/12) · La cinta verde (sumied_cinta) también es un menú de botones (cinta360/mapaCinta.ts): su Inicio
  // (Hoy, Resumen, Vencimientos, Bandeja) y su Clientes (Empresas, Ficha 360, Alta, Semáforo) cuentan como entrada.
  for (const { modulo, boton } of todosLosBotones()) if ((modulo.id === 'inicio' || modulo.id === 'clientes') && boton.ruta) c.push({ ruta: boton.ruta, donde: `cinta › ${modulo.nombre} › ${boton.nombre}` })
  for (const g of INDICE_AJUSTES) for (const e of g.entradas) c.push({ ruta: e.ruta, donde: `Ajustes › ${e.etiqueta}` })
  // Sumied (26/12) · Del menú nuevo, lo que nace con él (como en caminos).
  for (const t of AREAS.find((a) => a.id === 'ajustes')!.tarjetas) for (const p of t.pantallas) if (p.id === 'color') c.push({ ruta: p.ruta, donde: `menú nuevo › Ajustes › ${p.nombre}` })
  return c
}

describe('NAV0 · cada pantalla tiene un BOTÓN, no solo un camino', () => {
  const rutas = rutasMontadas()
  const params = (r: string): number => r.split('/').filter((s) => s.startsWith(':')).length
  const duena = (ruta: string): string | undefined => rutas.filter((r) => casa(r, ruta)).sort((a, b) => params(a) - params(b))[0]
  const conBoton = new Set(entradas().map((c) => duena(c.ruta)))
  const exigidas = rutas.filter((r) => params(r) === 0 && !EXCEPCIONES[r])

  it('cada ruta sin parámetros que no es excepción tiene un botón o está en SOLO_POR_BUSCADOR con su motivo', () => {
    const sinBoton = exigidas.filter((r) => !conBoton.has(r) && !SOLO_POR_BUSCADOR[r])
    expect(sinBoton, 'Ruta sin botón: ponle un botón en un menú (productos.ts, mapa/pantallas.ts, crm/menu.ts o INDICE_AJUSTES). Ctrl K, una orden o un enlace no son entrada. Si no puede ser, EXCEPCIONES (ficha, redirección) y su motivo').toEqual([])
  })

  it('ninguna de SOLO_POR_BUSCADOR sobra: existe y de verdad no tiene botón', () => {
    const sobran = Object.keys(SOLO_POR_BUSCADOR).filter((r) => !exigidas.includes(r) || conBoton.has(r))
    expect(sobran, 'Quita de SOLO_POR_BUSCADOR lo que ya no existe o ya tiene botón').toEqual([])
    for (const motivo of Object.values(SOLO_POR_BUSCADOR)) expect(motivo.length).toBeGreaterThan(10)
  })

  it('la lista solo encoge: su tamaño no pasa del tope', () => {
    expect(Object.keys(SOLO_POR_BUSCADOR).length).toBeLessThanOrEqual(TOPE_SOLO_POR_BUSCADOR)
  })
})

/** NAV0 · Ctrl K encuentra cada botón visible de la cinta por su nombre, entre las 3 primeras opciones, con su ruta. */
const CONTEXTOS: { nombre: string; ctx: Contexto }[] = [
  { nombre: 'sociedad', ctx: { hosteleria: false, diez: false, estimacion: false, interruptores: new Set<string>() } },
  { nombre: 'autónomo', ctx: { hosteleria: false, diez: false, estimacion: true, interruptores: new Set<string>() } },
  { nombre: 'gestoría', ctx: { hosteleria: false, diez: false, gestoria: true, interruptores: new Set<string>() } },
  { nombre: 'CRM', ctx: { hosteleria: false, diez: false, crm: true, interruptores: new Set<string>() } },
]
/** Botones que Ctrl K no pone entre las 3 primeras con su nombre. Congelada: solo puede encoger (NAV3). */
const FUERA_DE_LAS_TRES: string[] = [
  'contabilidad › Recibidas → documentos/nueva (sociedad)',
  'contabilidad › Gastos → estimacion/grupos-gastos (autónomo)',
  'contabilidad › Facturas recibidas → estimacion/facturas-recibidas (autónomo)',
  'contabilidad › Gastos → estimacion/libro-gastos (autónomo)',
  'contabilidad › Recibidas → documentos/nueva (gestoría)',
  'contabilidad › Recibidas → documentos/nueva (CRM)',
]
const TOPE_FUERA_DE_LAS_TRES = 6

describe('NAV0 · Ctrl K encuentra cada botón por su nombre', () => {
  const sinSalir = new Set<string>()
  let revisados = 0
  for (const { nombre, ctx } of CONTEXTOS) {
    for (const m of modulosVisibles(ctx)) for (const p of cintaVisible(m, ctx, { produccion: true })) for (const g of p.grupos) for (const x of g.botones) {
      if (!x.ruta || x.apagado || x.atajo || !botonVisible(x, ctx, { produccion: true })) continue
      revisados++
      const q = x.etiqueta
      const rutas3 = opciones(q, false, ctx).slice(0, 3).map((r) => (r.ruta ?? '').split('?')[0])
      if (!rutas3.includes(`/conta/${x.ruta.split('?')[0]}`)) sinSalir.add(`${m.id} › ${x.etiqueta} → ${x.ruta} (${nombre})`)
    }
  }
  it('mide algo', () => { expect(revisados).toBeGreaterThan(100) })
  it('cada botón sale en las 3 primeras opciones o está en FUERA_DE_LAS_TRES', () => {
    expect([...sinSalir].filter((x) => !FUERA_DE_LAS_TRES.includes(x))).toEqual([])
  })
  it('FUERA_DE_LAS_TRES solo encoge', () => {
    expect(FUERA_DE_LAS_TRES.filter((x) => !sinSalir.has(x))).toEqual([])
    expect(FUERA_DE_LAS_TRES.length).toBeLessThanOrEqual(TOPE_FUERA_DE_LAS_TRES)
  })
})
