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
import { CONTA, INDICE_AJUSTES, rutaLibros } from '@/config/navegacion'
import { PRODUCTOS } from '@/modules/conta/esqueleto/productos'
import { ORDENES } from '@/modules/conta/esqueleto/ordenes'
import { MODULOS, MENU_PERSONA } from '@/modules/conta/nucleo/mapa'
import { PAGINAS_CRM } from '@/modules/conta/crm/menu'
import { PAGINAS_DE_CLIENTES } from '@/modules/conta/crm/buscar/modelo'
import { AREAS_LIBROS } from '@/modules/conta/libros/navegacion'
import { opciones } from '@/modules/conta/marco/nuevo/buscar'

const R = CONTA.rutas as Record<string, string>

/** Las rutas sin camino propio, cada una con su porqué. La clave es el patrón tal como lo monta module.tsx. */
const EXCEPCIONES: Record<string, string> = {
  // Fichas y detalles: se abren desde la fila de su lista.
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
  'impuestos/anual/:ejercicio/:modelo': 'detalle: desde Impuestos',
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
  'libros/diario/diario-resumido': 'el asiento abierto desde el diario resumido',
  'crm/clientes/:cliente': 'ficha: desde CRM › Clientes',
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
  'ajustes/muestra-piezas': 'redirección al sistema de diseño',
  'ajustes/empresa/:apartado': 'dirección vieja del móvil: lleva a su entrada de Ajustes',
  // Pantallas que se abren a propósito por otro camino.
  libros: 'raíz de Libros: se entra por cada libro (libros/:area/:accion)',
  ventas: 'pantalla vieja de cierres; prefijo de «Cierres del día»',
  asesoria: 'la abre el correo de invitación de la asesoría, también sin sesión',
  alta: 'alta de empresa, a pantalla completa: Cabecera, Selección de empresa e Inicio',
  'ajustes/sistema-diseno': 'muestra para el equipo; no se monta en producción',
  // Cuenta A (Facturación y Cobros): no se tocan aquí; encargo en docs/conta/navegabilidad.md.
  'ventas/facturas/revisar': 'cuenta A: Emitidas por revisar, sin camino (encargo pendiente)',
  'ventas/clientes-y-cuotas/cobro': 'cuenta A: Cuadre del cobro, solo por enlaces (encargo pendiente)',
  'ventas/clientes-y-cuotas/datos-de-los-clientes': 'cuenta A: Datos de los clientes, desde Clientes (encargo pendiente)',
}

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
    expect(sinCamino, 'Ruta sin camino: ponla en un menú (productos.ts, mapa.ts o crm/menu.ts) o en EXCEPCIONES con su motivo').toEqual([])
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
