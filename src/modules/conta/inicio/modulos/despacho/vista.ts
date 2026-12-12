// src/modules/conta/inicio/modulos/despacho/vista.ts
//
// D5 · El Inicio de Despacho (asesoría o gestoría), sin React ni base. NO calcula ninguna cifra nueva: ordena lo que ya
// calculan sus pantallas, con sus mismas funciones y sus mismas reglas (las de las cifras de Sumied: fuente clara, nada
// inventado; un «Te deben» que no esté cruzado con el banco no sale).
//   · Gestoría: «El mes de un vistazo» (X35: los pasos del mes, Cobrado, Por facturar, Te deben del mes y los recibos de
//     más de 90 días) y «Lo que tienes que hacer» de «Clientes y cuotas» (G04: devueltos, sin mandato, sin cuota…).
//   · Asesoría: «Impuestos de tus clientes» (P01, conta_despacho_trimestre): su resumen y sus filtros.
// Lo prueba tests/unit/modules/conta/d5inicio.

import { euros, type FilaDeLista } from '../../../../../../supabase/functions/_shared/tarifa/cifras'
import type { MesDeUnVistazo, Paso } from '@/modules/conta/gestoria/x35/modelo'
import type { Tarea } from '@/modules/conta/gestoria/g04/modelo'
import type { ResumenDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import type { Catalogo, DefTarjeta } from '../../marco/configInicio'

export type IdTarjetaDespacho = 'mes' | 'cobros' | 'teDeben' | 'revisar' | 'impuestos'

export const TARJETAS_DESPACHO: readonly DefTarjeta<IdTarjetaDespacho>[] = [
  { id: 'mes', titulo: 'El mes de tus clientes', dice: 'Cobrar, facturar, reclamar y comprobar: qué está hecho y qué falta', fuente: 'Los pasos de «El mes de un vistazo»', solo: 'gestoria' },
  { id: 'cobros', titulo: 'Cobros del mes', dice: 'Lo cobrado por cada vía y lo que queda por facturar', fuente: 'El «Cobrado» de «Facturas del mes» (GoCardless, el banco y la tarjeta) y su plan de facturar', solo: 'gestoria' },
  { id: 'teDeben', titulo: 'Te deben', dice: 'Los recibos del mes sin cobrar y los de más de 90 días', fuente: 'Lo que GoCardless no cobró y el banco tampoco (cruzado con el banco)', solo: 'gestoria' },
  { id: 'revisar', titulo: 'Clientes por revisar', dice: 'Lo que espera algo de ti en tus clientes, con su botón', fuente: '«Lo que tienes que hacer» de «Clientes y cuotas» y los avisos de «Clientes del despacho»', soloAlguna: ['gestoria', 'asesoria'] },
  { id: 'impuestos', titulo: 'Impuestos de tus clientes', dice: 'El trimestre de tus clientes: presentados, listos, por revisar y atrasados', fuente: '«Clientes del despacho»: los modelos de cada cliente en el trimestre', solo: 'asesoria' },
]

/** Lo de serie: el mes entero arriba; debajo, el dinero (cobros y te deben); luego lo que hay que revisar y los impuestos. */
export const CATALOGO_DESPACHO: Catalogo<IdTarjetaDespacho> = {
  tarjetas: TARJETAS_DESPACHO,
  estandar: {
    version: 1,
    tarjetas: [
      { id: 'mes', tamano: 'entero' },
      { id: 'cobros', tamano: 'medio' }, { id: 'teDeben', tamano: 'medio' },
      { id: 'revisar', tamano: 'medio' }, { id: 'impuestos', tamano: 'medio' },
    ],
  },
}

// ── Gestoría ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CifraConLista { totalCent: number; filas: FilaDeLista[]; fuente: string }

export interface VistaGestoria {
  mes: { titulo: string; frase: string; pct: number; pasos: Paso[] }
  /** Cobrado en el mes, por vía (null: no se ha podido leer; el porqué, en `faltan`). */
  cobrado: CifraConLista | null
  /** Facturas listas para mandar a Cegid y aún sin mandar (null: no aplica o no se ha podido leer). */
  porFacturar: { n: number; totalCent: number } | null
  /** Te deben del mes: SOLO si está cruzado con el banco (si no, null y el porqué en `faltan`). */
  teDeben: (CifraConLista & { recibos: number; clientes: number; mesTexto: string }) | null
  /** Los recibos sin cobrar de más de 90 días (de todos los meses, aparte del mes: nunca sumados a él). */
  viejos: { clientes: number; totalCent: number } | null
  /** Lo demás que hay que resolver del mes (recibos sin ficha, cobros del banco por decidir). */
  asuntos: { id: string; n: number; titulo: string; texto: string; importe: string; ir: 'facturar' | 'facturasDelMes' | 'clientes' }[]
  /** Lo que no sale y por qué (en palabras). */
  faltan: string[]
  tareas: Tarea[]
}

/** De «El mes de un vistazo» y de «Lo que tienes que hacer», lo que enseña el Inicio de Despacho. */
export function vistaGestoria(m: MesDeUnVistazo, tareas: readonly Tarea[]): VistaGestoria {
  const cifra = (id: string) => m.cifras.find((c) => c.id === id) ?? null
  const cobrado = cifra('cobrado')
  const porFacturar = cifra('porFacturar')
  const teDeben = cifra('teDeben')
  const viejos = m.asuntos.find((a) => a.id === 'viejos') ?? null
  const mesTexto = (teDeben?.titulo ?? '').replace(/^Te deben de /, '')
  return {
    mes: { titulo: m.titulo, frase: m.frase, pct: m.pct, pasos: m.pasos },
    cobrado: cobrado ? { totalCent: cobrado.lista.totalCent, filas: cobrado.lista.filas, fuente: cobrado.fuente } : null,
    porFacturar: porFacturar ? { n: porFacturar.lista.filas.length, totalCent: porFacturar.lista.totalCent } : null,
    teDeben: teDeben ? {
      totalCent: teDeben.lista.totalCent, filas: teDeben.lista.filas, fuente: teDeben.fuente, recibos: teDeben.lista.filas.length,
      clientes: new Set(teDeben.lista.filas.map((f) => f.fichaId ?? f.texto)).size, mesTexto,
    } : null,
    viejos: viejos ? { clientes: new Set(viejos.lista.filas.map((f) => f.fichaId ?? f.id)).size, totalCent: viejos.lista.totalCent } : null,
    asuntos: m.asuntos.filter((a) => a.id === 'sinFacturar' || a.id === 'decidir').map((a) => ({ id: a.id, n: a.lista.filas.length, titulo: a.titulo, texto: a.texto, importe: a.importe, ir: a.ir })),
    faltan: m.faltan,
    tareas: [...tareas],
  }
}

/** «1.234,56 €» con su céntimo exacto (la cifra ES la suma de su lista). */
export const importe = (cent: number) => euros(cent)

// ── Asesoría ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface LineaResumen { id: string; n: number; titulo: string; apoyo: string; tono?: 'ambar' | 'rojo' }

/** «Clientes por revisar» de una asesoría: los filtros de «Clientes del despacho» que piden algo (sin ceros). */
export function revisarDeAsesoria(r: ResumenDespacho): LineaResumen[] {
  const xs: LineaResumen[] = [
    { id: 'avisos', n: r.filtros.con_avisos, titulo: veces(r.filtros.con_avisos, 'cliente con avisos', 'clientes con avisos'), apoyo: 'Algún modelo con errores o avisos', tono: 'ambar' },
    { id: 'certificado', n: r.filtros.sin_certificado, titulo: veces(r.filtros.sin_certificado, 'cliente sin certificado válido', 'clientes sin certificado válido'), apoyo: 'Sin certificado, caducado o sin permiso para presentar', tono: 'rojo' },
    { id: 'revisar', n: r.para_revisar, titulo: veces(r.para_revisar, 'modelo por revisar', 'modelos por revisar'), apoyo: 'Calculados por Sumied: los revisas tú' },
  ]
  return xs.filter((x) => x.n > 0)
}

/** «Impuestos de tus clientes»: el trimestre en cuatro cifras (de los modelos que tocan, sin los que no hacen falta). */
export function impuestosDeAsesoria(r: ResumenDespacho): LineaResumen[] {
  return [
    { id: 'presentados', n: r.presentados, titulo: veces(r.presentados, 'modelo presentado', 'modelos presentados'), apoyo: `De ${veces(r.modelos, 'modelo', 'modelos')} de ${veces(r.clientes, 'cliente', 'clientes')}` },
    { id: 'listos', n: r.listos, titulo: veces(r.listos, 'modelo listo para presentar', 'modelos listos para presentar'), apoyo: 'Revisados: se presentan en lote' },
    { id: 'vencen', n: r.vencen, titulo: veces(r.vencen, 'modelo vence en 2 días', 'modelos vencen en 2 días'), apoyo: 'Sin presentar, con el plazo encima', tono: r.vencen ? 'ambar' : undefined },
    { id: 'atrasados', n: r.atrasados, titulo: veces(r.atrasados, 'modelo ya venció', 'modelos ya vencieron'), apoyo: 'Sin presentar y con el plazo pasado', tono: r.atrasados ? 'rojo' : undefined },
  ]
}

const veces = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`
