// tests/unit/modules/conta/g03/mismoMenu.test.ts
//
// G03 · Tarea 2 · La prueba que manda: Foodint (y el resto de empresas de
// producción) ve el MISMO menú, las mismas páginas, las mismas órdenes del
// buscador y Favoritos y las mismas tarjetas antes y después (regla 31: la
// misma vara a los dos lados).
//   · Antes: foto-antes.json, sacada sobre `main` (45585d8) con medirMenu.ts
//     N07 (18/11): a mano, solo lo suyo —la pestaña «Importar» para todas y «Traer de ERP10»—; la foto
//     regenerada hoy cambiaría además Facturación (otro contexto de entonces), y eso no se toca.
//     (generarAntes.test.ts dice cómo).
//   · Después: la misma vara, con el contexto que arma ahora la app
//     (loQueEnciendeLaEmpresa) y la tarjeta de Cobros con `gestoria`.
// Se mide sin la columna `sector` (el front publicado antes que la base) y con
// ella, rellena como dirá la tanda.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loQueEnciendeLaEmpresa } from '@/modules/conta/sectores/sectores'
import { foto, medir, type Empresa } from './medirMenu'
import { HOY } from './poblacion'

const ANTES = JSON.parse(readFileSync(join(__dirname, 'foto-antes.json'), 'utf8')) as ReturnType<typeof foto>
/** Las asesorías de la población: las únicas a las que LAB3a les cambia el menú. */
const ASESORIAS = new Set(HOY.filter((e) => e.asesoria).map((e) => e.quien))
const vistaAntes = (quien: string) => Object.fromEntries(Object.entries(ANTES.empresas[quien]).map(([c, i]) => {
  const v = conNav1(conFp1(conR09(conG04(ANTES.vistas[i]))))
  return [c, conAutomatizacion(conConvenios(conCno(conVencimientos(conAlta(ASESORIAS.has(quien) ? conLab3a(v) : v)))))]
}))

/**
 * G04 (maqueta del 08/11) · El único cambio que se quiere en el menú: «Clientes
 * y cuotas» deja de ser una pestaña de Ventas y pasa a ser un apartado propio,
 * con Clientes y Tarifa y paquetes (solo donde salía: con el sector Gestoría).
 * Q10 (25/11): y «Facturas del mes» entre las dos (Julio no encontraba «Leer de
 * Cegid»). R21 (27/11): y «Facturar el mes» delante de «Facturas del mes». X35 (27/11): y su Inicio («El mes de un
 * vistazo»), el primero. A19 (03/12) puso «Cobros del mes» detrás del Inicio; A19c la quitó. E9b (10/12): «Recibos y cobros»
 * detrás de «Facturar el mes». PCO1 (31/12): «Próximo cobro»
 * delante de «Lo previsto del mes». Lo demás, igual que en la foto de antes.
 */
function conG04(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('facturacion:') && l.split(' ').includes('clientesCuotas'))) return v
  const menu = x.menu.flatMap((l) => (l.startsWith('facturacion:')
    ? ['clientesCuotas: inicioGestoria clientesGestoria facturarMes recibosCobros cobrosDespacho cuotasDelMes facturasCuotas bandejaGc tarifasGestoria', l.split(' ').filter((t) => t !== 'clientesCuotas').join(' ')] : [l]))
  // En el buscador, sus dos entradas van donde va el apartado: antes de las de Ventas.
  const ordenes = x.ordenes.filter((o) => o !== 'ir.facturacion.clientesCuotas')
  const i = ordenes.findIndex((o) => o.startsWith('ir.facturacion.'))
  ordenes.splice(i < 0 ? ordenes.length : i, 0, 'ir.clientesCuotas.inicioGestoria', 'ir.clientesCuotas.clientesGestoria', 'ir.clientesCuotas.facturarMes', 'ir.clientesCuotas.recibosCobros', 'ir.clientesCuotas.cobrosDespacho', 'ir.clientesCuotas.cuotasDelMes', 'ir.clientesCuotas.facturasCuotas', 'ir.clientesCuotas.bandejaGc', 'ir.clientesCuotas.tarifasGestoria')
  return { ...x, menu, ordenes }
}

/**
 * R09 (20/11) · El otro cambio que se quiere: una empresa de hostelería (la que ve Cierres del día)
 * tiene «Ajustes › Ventas por día» sin interruptor, en el menú y en el buscador, detrás de Cobros.
 */
function conR09(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  const hosteleria = x.menu.some((l) => l.split(/[: ]+/).includes('cierres'))
  if (!hosteleria || x.menu.some((l) => l.startsWith('ajustes:') && l.split(' ').includes('ventas-por-dia'))) return v
  const menu = x.menu.map((l) => (l.startsWith('ajustes:') ? l.replace(/ cobros( |$)/, ' cobros ventas-por-dia$1') : l))
  const ordenes = [...x.ordenes]
  const i = ordenes.indexOf('ir.ajustes.cobros')
  ordenes.splice(i < 0 ? ordenes.length : i + 1, 0, 'ir.ajustes.ventas-por-dia')
  return { ...x, menu, ordenes }
}

/**
 * NAV1 (18/12, navegabilidad) · Y otro: la orden «Remesas de pagos» en el buscador, detrás de «Subir factura»
 * (solo la tenía el botón «Remesas» de Pagos). El menú no cambia.
 */
function conNav1(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (x.ordenes.includes('compras.remesas')) return v
  const ordenes = [...x.ordenes]
  const i = ordenes.indexOf('compras.subir')
  if (i >= 0) ordenes.splice(i + 1, 0, 'compras.remesas')
  return { ...x, ordenes }
}

/**
 * FP1 (13/12) · Y otro: «Ajustes › Formas de pago y TPV», un grupo propio detrás de Cobros, para todas las empresas,
 * en el menú y en el buscador.
 */
function conFp1(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (x.menu.some((l) => l.startsWith('ajustes:') && l.split(' ').includes('pagos'))) return v
  const menu = x.menu.map((l) => (l.startsWith('ajustes:') ? l.replace(/ cobros( |$)/, ' cobros pagos$1') : l))
  const ordenes = [...x.ordenes]
  const i = ordenes.indexOf('ir.ajustes.cobros')
  if (i >= 0) ordenes.splice(i + 1, 0, 'ir.ajustes.pagos')
  return { ...x, menu, ordenes }
}

/**
 * LAB3a (27/12) · Y otro: en una asesoría, Laboral empieza por «Todas las empresas» (la gente de todos sus clientes), en el
 * menú y en el buscador. Solo en la asesoría: a las demás empresas no les cambia nada.
 */
/**
 * LAB9a (27/12) · Y «Vencimientos», para quien tiene Laboral: justo delante de «Equipo», en el menú y en el buscador.
 */
function conVencimientos(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('laboral: '))) return v
  const menu = x.menu.map((l) => l.replace(/^(laboral: (?:empresas )?)equipo /, '$1vencimientos equipo '))
  const ordenes = x.ordenes.flatMap((o) => (o === 'ir.laboral.equipo' ? ['ir.laboral.vencimientos', o] : [o]))
  return { ...x, menu, ordenes }
}

/**
 * CNO1 (02/01) · Y «CNO de la plantilla», para quien tiene Laboral: justo detrás de «Vencimientos».
 */
function conCno(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('laboral: '))) return v
  const menu = x.menu.map((l) => l.replace(/^(laboral: (?:empresas )?vencimientos) /, '$1 cno '))
  const ordenes = x.ordenes.flatMap((o) => (o === 'ir.laboral.vencimientos' ? [o, 'ir.laboral.cno'] : [o]))
  return { ...x, menu, ordenes }
}

/**
 * ALT1b (27/12) · Y otro más, para quien tiene Laboral: «Dar de alta» justo detrás de «Equipo», en el menú y en el buscador.
 */
function conAlta(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('laboral: '))) return v
  const menu = x.menu.map((l) => l.replace(/^(laboral: (?:empresas )?equipo) /, '$1 alta '))
  const ordenes = x.ordenes.flatMap((o) => (o === 'ir.laboral.equipo' ? [o, 'ir.laboral.alta'] : [o]))
  return { ...x, menu, ordenes }
}
function conLab3a(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('laboral: '))) return v
  const menu = x.menu.map((l) => l.replace(/^laboral: /, 'laboral: empresas '))
  const ordenes = [...x.ordenes]
  const i = ordenes.findIndex((o) => o.startsWith('ir.laboral.'))
  if (i >= 0) ordenes.splice(i, 0, 'ir.laboral.empresas')
  return { ...x, menu, ordenes }
}

/** AUT1 (01/01) · «Ajustes › Automatización», para todas las empresas: delante de «Apuntar solo lo seguro», en el menú y en el buscador. */
function conAutomatizacion(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  const menu = x.menu.map((l) => (l.startsWith('ajustes:') ? l.replace(/ apuntar-solo( |$)/, ' automatizacion apuntar-solo$1') : l))
  const ordenes = x.ordenes.flatMap((o) => (o === 'ir.ajustes.apuntar-solo' ? ['ir.ajustes.automatizacion', o] : [o]))
  return { ...x, menu, ordenes }
}

/** ASP7 (28/12) · «Convenios», para quien tiene Laboral: detrás de «Portal del empleado», en el menú y en el buscador. */
function conConvenios(v: unknown): unknown {
  const x = v as { menu: string[]; ordenes: string[] }
  if (!x.menu.some((l) => l.startsWith('laboral: '))) return v
  const menu = x.menu.map((l) => (l.startsWith('laboral: ') ? l.replace(/ portal /, ' portal convenios ') : l))
  const ordenes = x.ordenes.flatMap((o) => (o === 'ir.laboral.portal' ? [o, 'ir.laboral.convenios'] : [o]))
  return { ...x, menu, ordenes }
}

const despues = (e: Empresa) => medir(e,
  (fila, asesoria) => ({ ...loQueEnciendeLaEmpresa(fila, asesoria), asesoria }),
  (ctx) => ctx.gestoria === true)

/** Después de la tanda: la misma empresa con su `sector` (is_hospitality se mantiene igual). */
const CON_COLUMNA: Empresa[] = [
  { quien: 'Foodint', fila: { is_hospitality: true, sector: 'hosteleria' }, asesoria: false },
  { quien: 'Piri Piri (sus 3 empresas)', fila: { is_hospitality: true, sector: 'hosteleria' }, asesoria: false },
  { quien: 'Asesoría QBO (sus 2 empresas)', fila: { is_hospitality: false, sector: 'gestoria' }, asesoria: true },
]

describe('G03 · lo que ve cada empresa, antes y después', () => {
  it('la foto de antes tiene las cuatro empresas y sus 32 combinaciones', () => {
    expect(Object.keys(ANTES.empresas)).toEqual(HOY.map((e) => e.quien))
    for (const e of HOY) expect(Object.keys(ANTES.empresas[e.quien])).toHaveLength(32)
  })

  it('Foodint ve exactamente lo mismo, sin la columna y con ella', () => {
    const antes = vistaAntes('Foodint')
    expect(despues(HOY[0])).toEqual(antes)
    expect(despues(CON_COLUMNA[0])).toEqual(antes)
  })

  it.each(HOY.map((e) => [e.quien, e] as const))('%s: sin la columna, lo mismo que hoy', (quien, e) => {
    expect(despues(e)).toEqual(vistaAntes(quien))
  })

  it.each(CON_COLUMNA.map((e) => [e.quien, e] as const))('%s: con su sector, lo mismo que hoy', (quien, e) => {
    expect(despues(e)).toEqual(vistaAntes(quien))
  })

  it('la vara no es un espejo: una empresa de hostelería que pasara a general dejaría de ver Cierres del día', () => {
    const otra = despues({ quien: 'Foodint', fila: { is_hospitality: true, sector: 'general' }, asesoria: false })
    expect(otra).not.toEqual(vistaAntes('Foodint'))
  })
})
