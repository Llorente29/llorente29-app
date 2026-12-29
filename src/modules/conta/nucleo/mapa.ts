// src/modules/conta/nucleo/mapa.ts
//
// K02 · El mapa del núcleo, como DATO (encargo K02; inventario K01 y
// decisiones 4 a 7 de Julio, 17/11). De aquí salen los módulos de la
// izquierda, las pestañas de la cinta y sus botones en grupos, el nombre de la
// pestaña de trabajo y dónde está cada dirección. Núcleo puro: se prueba sin
// React, y una prueba (tests/unit/modules/conta/k02/mapa.test.ts) comprueba que
// TODA pantalla de CONTA.rutas tiene sitio (regla 7).
//
//   · A la izquierda, los módulos: Contabilidad, Facturación, Impuestos,
//     Personal y Despacho (la maqueta, con su orden).
//   · Contabilidad lleva la cinta de la maqueta: Definiciones, Asientos,
//     Importaciones, Listados, Utilidades, Impuestos. Los demás módulos, su
//     propia cinta con sus páginas de hoy como grupos (decisión 6).
//   · Inicio es la primera pestaña de trabajo, fija (decisión 4): no va en la
//     cinta.
//   · Ajustes, Novedades y Favoritos, en el menú de la persona; «Tu empresa» y
//     «Ejercicio», además, en Definiciones › Empresa (decisión 5).
//   · Un botón sin pantalla detrás no sale (decisión 7): Amortización,
//     Duplicadas y Borrado no están; «Apertura» lleva a donde está hoy.
//
// Un botón puede salir en más de un sitio (`atajo`): Recibidas está en
// Contabilidad › Asientos (donde la pone la maqueta) y en Facturación ›
// Compras. Su sitio de verdad —el que se marca al entrar por la dirección— es
// el que no es atajo; un atajo se marca solo si la persona está en ese módulo.

import { CONTA } from '@/config/navegacion'
import { cumple, type Contexto } from '@/modules/conta/mapa/condiciones'
import { modulosDelMapa, menuPersonaDelMapa } from '@/modules/conta/mapa/vistas'
import type { Boton, EntradaPersona, IdModulo, Modulo, PestanaCinta } from '@/modules/conta/mapa/tipos'

// NAV1 · Los tipos viven en mapa/tipos.ts, y los botones ya no se escriben aquí: están en mapa/pantallas.ts (el mapa único) y
// mapa/vistas.ts los calcula. Este fichero queda como fachada: la API pública no cambia.
export type { Boton, EntradaPersona, Grupo, IdModulo, Modulo, PestanaCinta } from '@/modules/conta/mapa/tipos'

const R = CONTA.rutas

/** Los módulos de la izquierda con su cinta: calculados de mapa/pantallas.ts (NAV1). */
export const MODULOS: Modulo[] = modulosDelMapa()

// ── El menú de la persona (decisión 5) ─────────────────────────────────

/** Ajustes (las entradas de su índice, menos las que son de Definiciones) y Novedades: calculado del mapa (NAV1). */
export const MENU_PERSONA: EntradaPersona[] = menuPersonaDelMapa()

// ── Qué sale ─────────────────────────────────────────────────────────────

export interface Opciones { produccion?: boolean }

export function moduloVisible(m: Modulo, ctx: Contexto): boolean {
  if (m.interruptor && !ctx.interruptores.has(m.interruptor) && !(m.oSi && cumple(m.oSi, ctx))) return false
  return !m.soloAlguna || m.soloAlguna.some((c) => cumple(c, ctx))
}

export function botonVisible(x: Boton, ctx: Contexto, o: Opciones = {}): boolean {
  if (x.pruebas && o.produccion) return false
  if (x.interruptor && !ctx.interruptores.has(x.interruptor)) return false
  if (x.soloAlguna && !x.soloAlguna.some((c) => cumple(c, ctx))) return false
  return cumple(x.solo, ctx)
}

/** Las pestañas de la cinta de un módulo que salen, con sus grupos y botones ya filtrados; lo vacío, fuera. */
export function cintaVisible(m: Modulo, ctx: Contexto, o: Opciones = {}): PestanaCinta[] {
  return m.pestanas
    .filter((p) => (!p.interruptor || ctx.interruptores.has(p.interruptor)) && cumple(p.solo, ctx))
    .map((p) => ({ ...p, grupos: p.grupos.map((g) => ({ ...g, botones: g.botones.filter((x) => botonVisible(x, ctx, o)) })).filter((g) => g.botones.length > 0) }))
    .filter((p) => p.grupos.length > 0)
}

export const modulosVisibles = (ctx: Contexto): Modulo[] => MODULOS.filter((m) => moduloVisible(m, ctx))

export const menuPersonaVisible = (ctx: Contexto): EntradaPersona[] => MENU_PERSONA.filter((e) => cumple(e.solo, ctx) && !(e.hueco && ctx.solo))

// ── Dónde está una dirección ────────────────────────────────────────────

export type Sitio =
  | { tipo: 'inicio' }
  | { tipo: 'cinta'; modulo: Modulo; pestana: PestanaCinta; boton: Boton }
  | { tipo: 'persona'; entrada: EntradaPersona }

const casa = (rel: string, prefijo: string) => rel === prefijo || rel.startsWith(`${prefijo}/`)

/**
 * El sitio de una dirección relativa al módulo («documentos/recibidas/x»): el
 * del prefijo más largo, mirando TODOS los botones (también los que no salen:
 * una dirección es de su sitio aunque esta empresa no lo vea). Sin `modulo`,
 * los atajos no cuentan; con él, un atajo de ese módulo gana a su sitio de
 * verdad si es igual de largo (la persona se queda donde estaba).
 */
export function sitioDe(rel: string, search = '', modulo: IdModulo | null = null): Sitio | null {
  const limpia = rel.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '')
  // Paso 3 de Sumied (20/12) · La Bandeja única va con Hoy (el Inicio): las dos puertas de «lo que toca».
  if (limpia === '' || casa(limpia, R.bandeja) || casa(limpia, R.inicio) && !casa(limpia, R.puerta)) return { tipo: 'inicio' }
  const ver = new URLSearchParams(search).get('ver')
  let mejor: { sitio: Sitio; largo: number } | null = null
  for (const m of MODULOS) {
    for (const p of m.pestanas) {
      for (const g of p.grupos) {
        for (const x of g.botones) {
          if (x.atajo && m.id !== modulo) continue
          for (const pre of x.prefijos) {
            if (!casa(limpia, pre)) continue
            if (x.ver && (x.ver !== ver || limpia !== pre)) continue
            if (x.exacto && limpia !== pre) continue
            const largo = pre.length + (x.ver || x.exacto ? 0.5 : 0) + (x.atajo ? 0.25 : 0)
            if (!mejor || largo > mejor.largo) mejor = { sitio: { tipo: 'cinta', modulo: m, pestana: p, boton: x }, largo }
          }
        }
      }
    }
  }
  for (const e of MENU_PERSONA) {
    for (const pre of e.prefijos) {
      if (casa(limpia, pre) && (!mejor || pre.length > mejor.largo)) mejor = { sitio: { tipo: 'persona', entrada: e }, largo: pre.length }
    }
  }
  return mejor?.sitio ?? null
}

/** El nombre de la pantalla de una dirección. */
export function nombreDePestana(s: Sitio | null): string {
  if (!s) return 'Sumied'
  if (s.tipo === 'inicio') return 'Inicio'
  if (s.tipo === 'persona') return s.entrada.etiqueta
  return s.boton.pestana ?? s.boton.etiqueta
}

/** Todos los botones del mapa, una vez cada uno (sin atajos). */
export const TODOS_LOS_BOTONES: Boton[] = MODULOS.flatMap((m) => m.pestanas.flatMap((p) => p.grupos.flatMap((g) => g.botones.filter((x) => !x.atajo))))
