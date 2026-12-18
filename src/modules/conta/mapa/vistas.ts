// src/modules/conta/mapa/vistas.ts
//
// NAV1 · Las listas viejas, CALCULADAS del mapa: la cinta (`modulosDelMapa`), el menú de la persona (`menuPersonaDelMapa`) y el
// índice de Ajustes (`indiceAjustesDelMapa`). Idénticas a como eran cuando se escribían a mano: lo prueban las fotos
// (tests/unit/modules/conta/mapa/fotos). Núcleo puro, sin React.

import { ESTRUCTURA, GRUPOS_AJUSTES } from './estructura'
import { PANTALLAS } from './pantallas'
import { PANTALLAS_LEIDAS } from './leidas'
import type { Boton, Colocacion, EntradaPersona, Modulo, Pantalla } from './tipos'

/** Todas las pantallas del mapa: las suyas y las que lee sin poseer. */
export const TODAS_LAS_PANTALLAS: readonly Pantalla[] = [...PANTALLAS, ...PANTALLAS_LEIDAS]

type Cinta = Extract<Colocacion, { menu: 'cinta' }>
const delMenu = <M extends Colocacion['menu']>(menu: M) =>
  TODAS_LAS_PANTALLAS.flatMap((p) => p.en.filter((c): c is Extract<Colocacion, { menu: M }> => c.menu === menu).map((c) => ({ p, c })))
    .sort((a, b) => a.c.orden - b.c.orden)

// ── La cinta ────────────────────────────────────────────────────────────

/** El botón de la cinta de una colocación: lo de la pantalla, con lo propio de ese sitio. */
export function botonDe(p: Pantalla, c: Cinta): Boton {
  const icono = c.icono ?? p.icono
  if (!icono) throw new Error(`La pantalla «${p.id}» no tiene icono (ni ella ni su colocación en ${c.modulo} › ${c.pestana} › ${c.grupo})`)
  return {
    id: c.id ?? p.id, etiqueta: c.etiqueta ?? p.nombre, icono, ruta: p.ruta, prefijos: [...p.prefijos],
    ...(p.hace ? { accion: p.hace } : {}),
    ...(p.ve?.solo ? { solo: p.ve.solo } : {}),
    ...(p.ve?.soloAlguna ? { soloAlguna: [...p.ve.soloAlguna] } : {}),
    ...(p.ve?.interruptor ? { interruptor: p.ve.interruptor } : {}),
    ...(p.contador ? { contador: p.contador } : {}),
    ...(p.pestanaTrabajo ? { pestana: p.pestanaTrabajo } : {}),
    ...(p.ve?.pruebas ? { pruebas: true } : {}),
    ...(c.atajo ? { atajo: true } : {}),
    ...(p.ver ? { ver: p.ver } : {}),
    ...(p.aunNo ? { llega: p.aunNo } : {}),
    ...(c.chico ? { chico: true } : {}),
    ...(p.tipo === 'apagado' ? { apagado: true } : {}),
    ...(c.macizo ? { macizo: c.macizo } : {}),
    ...(c.dosLineas ? { dosLineas: true } : {}),
    ...(p.exacto ? { exacto: true } : {}),
    ...(c.aMasAntes !== undefined ? { aMasAntes: c.aMasAntes } : {}),
    ...(c.siempreALaVista ? { siempreALaVista: true } : {}),
  }
}

/** Los módulos de la izquierda con su cinta (pestañas, grupos y botones), calculados de la estructura y del mapa. */
export function modulosDelMapa(): Modulo[] {
  const colocadas = delMenu('cinta')
  return ESTRUCTURA.map((m): Modulo => ({
    id: m.id, etiqueta: m.etiqueta, letra: m.letra, nombreErp10: m.nombreErp10, icono: m.icono,
    pestanas: m.pestanas.map((t) => ({
      id: t.id, etiqueta: t.etiqueta,
      grupos: t.grupos.map((titulo) => ({
        titulo,
        botones: colocadas.filter(({ c }) => c.modulo === m.id && c.pestana === t.id && c.grupo === titulo).map(({ p, c }) => botonDe(p, c)),
      })),
      ...(t.interruptor ? { interruptor: t.interruptor } : {}),
      ...(t.solo ? { solo: t.solo } : {}),
    })),
    ...(m.interruptor ? { interruptor: m.interruptor } : {}),
    ...(m.oSi ? { oSi: m.oSi } : {}),
    ...(m.soloAlguna ? { soloAlguna: [...m.soloAlguna] } : {}),
  }))
}

// ── El menú de la persona ───────────────────────────────────────────────

/** Ajustes y Novedades, en el orden de sus colocaciones `persona`. */
export function menuPersonaDelMapa(): EntradaPersona[] {
  return delMenu('persona').map(({ p, c }): EntradaPersona => {
    if (p.ruta === null) throw new Error(`La pantalla «${p.id}» está en el menú de la persona y no tiene ruta`)
    return {
      id: c.id ?? p.id, etiqueta: c.etiqueta ?? p.nombre, ruta: p.ruta, prefijos: [p.ruta],
      // Las de Ajustes siempre dicen si son un hueco (como hoy); Novedades no lo dice.
      ...(p.en.some((x) => x.menu === 'ajustes') ? { hueco: !!p.aunNo } : {}),
      ...(p.ve?.solo ? { solo: p.ve.solo } : {}),
    }
  })
}

// ── El índice de Ajustes ────────────────────────────────────────────────

/**
 * Ajustes como índice lateral agrupado (C02 §5a, maqueta N6Ajustes): solo contabilidad, nada de Cocina ni reparto. Cada entrada
 * abre su contenido a la derecha (en el móvil, su pantalla). Las que aún no tienen pantalla salen con su aviso «aún no»
 * (`hueco`, el `aunNo` de la pantalla): el índice dice lo que habrá, y la entrada dice que todavía no está.
 */
export interface EntradaAjustes { id: string; etiqueta: string; ruta: string; hueco?: string; /** FP1 · Otras palabras con las que el buscador la encuentra («Redsys», «Bizum»…). */ sinonimos?: readonly string[]; /** GD · Solo en una cuenta de demostración. */ soloDemo?: boolean; /** R06 · Solo en una empresa con «ventas por día» encendido. */ soloVentasPorDia?: boolean }

export function indiceAjustesDelMapa(): { grupo: string; entradas: EntradaAjustes[] }[] {
  const colocadas = delMenu('ajustes')
  return GRUPOS_AJUSTES.map((grupo) => ({
    grupo,
    entradas: colocadas.filter(({ c }) => c.grupo === grupo).map(({ p, c }): EntradaAjustes => {
      if (p.ruta === null) throw new Error(`La pantalla «${p.id}» está en Ajustes y no tiene ruta`)
      return {
        id: c.id ?? p.id, etiqueta: c.etiqueta ?? p.nombre, ruta: p.ruta,
        ...(p.aunNo ? { hueco: p.aunNo } : {}),
        ...(p.sinonimos ? { sinonimos: p.sinonimos } : {}),
        ...(p.ve?.solo === 'demo' ? { soloDemo: true } : {}),
        ...(p.ve?.solo === 'tpv' ? { soloVentasPorDia: true } : {}),
      }
    }),
  }))
}

export const INDICE_AJUSTES: { grupo: string; entradas: EntradaAjustes[] }[] = indiceAjustesDelMapa()

export const entradaAjustes = (id: string | undefined): EntradaAjustes | null =>
  INDICE_AJUSTES.flatMap((g) => g.entradas).find((e) => e.id === id) ?? null

/** Las entradas del índice de Ajustes que se pintan: en el producto vendido solo, sin las que dicen «aún no». */
export function indiceAjustes(solo = false, demo = false, ventasPorDia = false): typeof INDICE_AJUSTES {
  return INDICE_AJUSTES.map((g) => ({ ...g, entradas: g.entradas.filter((e) => !(solo && e.hueco) && (demo || !e.soloDemo) && (ventasPorDia || !e.soloVentasPorDia)) })).filter((g) => g.entradas.length > 0)
}

