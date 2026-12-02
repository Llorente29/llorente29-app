// build/paginasLegales.ts
//
// X37 · LAS PÁGINAS LEGALES DE UNA MARCA, ESTÁTICAS Y SIN INICIAR SESIÓN.
//
// Para cada marca con titular (hoy solo Sumied) hay dos entradas del build,
// legal/<marca>/privacidad.html y legal/<marca>/condiciones.html, que salen en
// dist/legal/<marca>/. Esos ficheros son solo el hueco: este plugin les pone el
// contenido entero (src/marca/legal.ts, con el titular de la marca) antes de
// que Vite los procese, y con él la hoja src/marca/legal.css, que Vite empaqueta
// con la letra Inter de la marca. Sin la aplicación y sin JavaScript: las lee
// igual una persona, el revisor de Google y un buscador.
//
// Vercel las sirve en el dominio de la marca (vercel.json):
//   https://app.sumied.com/privacidad  → /legal/sumied/privacidad.html
//   https://app.sumied.com/condiciones → /legal/sumied/condiciones.html
//
// Si a una marca con titular le falta su entrada, o hay una entrada de una
// marca sin titular, el build FALLA con el nombre: una página legal que no
// sale es un enlace del pie que lleva a la aplicación.

import type { Plugin } from 'vite'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { MARCAS, esIdMarca, type IdMarca } from '../supabase/functions/_shared/marcas'
import { PAGINAS_LEGALES, htmlPaginaLegal, type IdPaginaLegal } from '../src/marca/legal'

/** La hoja de las páginas legales (la procesa Vite: letra y colores de la marca). */
export const HOJA_LEGAL = '/src/marca/legal.css'

/** La entrada del build de una página: legal/<marca>/<pagina>.html. */
export function ficheroLegal(marca: IdMarca, pagina: IdPaginaLegal): string {
  return `legal/${marca}/${pagina}.html`
}

/** Las marcas que tienen páginas legales: las que tienen titular. */
export function marcasConLegal(): IdMarca[] {
  return Object.values(MARCAS).filter((m) => m.titular).map((m) => m.id)
}

/**
 * Las entradas del build (rollupOptions.input) de todas las páginas legales,
 * con su nombre: legal-<marca>-<pagina>. Falla si falta el fichero.
 */
export function entradasLegales(raiz: string): Record<string, string> {
  const r: Record<string, string> = {}
  for (const id of marcasConLegal()) {
    for (const pg of PAGINAS_LEGALES) {
      const f = path.resolve(raiz, ficheroLegal(id, pg))
      if (!existsSync(f)) throw new Error(`paginasLegales: falta ${ficheroLegal(id, pg)}; la marca «${MARCAS[id].nombre}» tiene titular y su página «${pg}» no saldría.`)
      r[`legal-${id}-${pg}`] = f
    }
  }
  return r
}

/** ¿Es esta ruta (absoluta o relativa) la entrada de una página legal? Devuelve marca y página. */
export function leerFicheroLegal(fichero: string): { marca: IdMarca; pagina: IdPaginaLegal } | null {
  const m = fichero.replace(/\\/g, '/').match(/(?:^|\/)legal\/([a-z0-9-]+)\/(privacidad|condiciones)\.html$/)
  if (!m) return null
  if (!esIdMarca(m[1])) throw new Error(`paginasLegales: legal/${m[1]}/ no es de ninguna marca.`)
  return { marca: m[1], pagina: m[2] as IdPaginaLegal }
}

export function paginasLegales(): Plugin {
  return {
    name: 'paginas-legales',
    transformIndexHtml: {
      order: 'pre',
      handler(_html, ctx) {
        const f = leerFicheroLegal(ctx.filename)
        if (!f) return undefined
        const m = MARCAS[f.marca]
        if (!m.titular) throw new Error(`paginasLegales: ${ficheroLegal(f.marca, f.pagina)} existe, pero la marca «${m.nombre}» no tiene titular.`)
        return htmlPaginaLegal(m, f.pagina, `<link rel="stylesheet" href="${HOJA_LEGAL}" />`)
      },
    },
  }
}
