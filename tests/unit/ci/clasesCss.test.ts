// tests/unit/ci/clasesCss.test.ts — FIX-RL (14/12): una clase CSS de primer nivel de un
// módulo no se usa en otro módulo de la misma página (scripts/ci/clases-css.mjs).
//
// El 13/12 el CRM17 (#1161) escribió `.rl { display: grid; grid-template-columns: 340px … }`
// para la pestaña «Roles» del CRM, y como el CSS de la app se carga entero, la tabla de
// «Recibos y cobros» (`.e9 .rl`, Facturación) se partió en dos columnas en producción.
// Ahora la pestaña usa `eq-rl…` y esta prueba frena el siguiente.
//
// Se mide contra los .css reales de `src`, siguiendo los imports desde cada página de Vite.
// El 14/12, en origin/main (3471f7612), salían 246 clases; 245 son de las familias comunes
// de abajo, que se comparten a propósito, y la que quedaba era `.rl`.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { choques, choquesEntre, clasesDePrimerNivel, entradas, hojasDe, moduloDe, selectores } from '../../../scripts/ci/clases-css.mjs'

type Choque = { clase: string; define: string[]; usan: string[]; paginas: string[] }

/**
 * Familias que se comparten a propósito entre módulos: son piezas del marco o de un juego
 * de pantallas hermanas, con su prefijo, y otros módulos las usan o las ajustan dentro de su
 * contenedor. Una excepción nueva lleva su porqué; un nombre sin prefijo no entra aquí.
 */
const FAMILIAS_COMUNES: { prefijo: RegExp; porque: string }[] = [
  { prefijo: /^s-/, porque: 'El diseño de Sumied (conta/diseno, «s-»): botones, tarjetas, tablas, chips… para todas las pantallas.' },
  { prefijo: /^cx[a-z]*(-|$)/, porque: 'El sistema «cx» de conta/estilo (piezas, marco, diario, libros, documentos…): una hoja por pantalla que comparten las piezas comunes.' },
  { prefijo: /^k[fpr]?(-|$)/, porque: 'El marco «k» del núcleo (ventana, cinta, panel, lupa, recibida), que la piel nueva (conta/piel) viste.' },
  { prefijo: /^pl-/, porque: 'Las plantillas de la piel («pl-»), que comparten conta/piel, el núcleo y el inicio.' },
  { prefijo: /^g4-/, porque: 'Las piezas de «Clientes» (G04) que reutiliza el cobro (G05).' },
  { prefijo: /^r2[12](-|$)/, porque: '«Facturar el mes» (R21) y «Revisar facturas» (R22), que reutiliza la gestoría (F3).' },
]

const esComun = (clase: string) => FAMILIAS_COMUNES.some((f) => f.prefijo.test(clase))
const RAIZ = process.cwd()
const todos = choques(RAIZ) as Choque[]

describe('las clases CSS de un módulo no pintan en otro', () => {
  it('ninguna clase de primer nivel de un módulo se usa en otro módulo de la misma página (salvo las familias comunes)', () => {
    const nuevos = todos.filter((c) => !esComun(c.clase))
    const frase = nuevos.map((c) =>
      `.${c.clase} — la define de primer nivel ${c.define.join(', ')} y la usa ${c.usan.join(', ')} (${c.paginas.join(', ')}). ` +
      'Como el CSS se carga para toda la página, esa regla también pinta allí: ponle el prefijo de su módulo (p. ej. «eq-») o acótala bajo su contenedor.')
    expect(frase).toEqual([])
  })

  it('cada familia común sigue haciendo falta (si no, se quita de la lista)', () => {
    const sobran = FAMILIAS_COMUNES.filter((f) => !todos.some((c) => f.prefijo.test(c.clase))).map((f) => String(f.prefijo))
    expect(sobran).toEqual([])
  })

  it('la app carga sus hojas desde index.html (si el árbol no las encuentra, la prueba no mide nada)', () => {
    const app = entradas(RAIZ).find((e: { pagina: string }) => e.pagina === 'index.html')
    expect(app).toBeTruthy()
    const hojas = hojasDe(RAIZ, app!.script) as string[]
    expect(hojas).toContain('src/modules/conta/crm/equipo/equipo.css')
    expect(hojas).toContain('src/modules/conta/facturacion/recibos/recibos.css')
  })
})

describe('el analizador', () => {
  // Los selectores, copiados tal cual de equipo.css (antes del arreglo) y de recibos.css.
  const crm = `/* CRM17 */ .rl { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 16px; }
@media (max-width: 960px) { .rl { grid-template-columns: minmax(0, 1fr); } }
.crm-piel .rl-rol:hover { background: var(--s-neutro-fondo); }`
  const recibos = '.e9 .rl{width:100%;border-collapse:collapse;font-size:12px}\n.e9 .rl thead th{position:sticky;top:0}'

  it('lee los selectores también dentro de @media, y no los fotogramas de @keyframes', () => {
    expect(selectores(crm)).toEqual(['.rl', '.rl', '.crm-piel .rl-rol:hover'])
    expect(selectores('@keyframes x { from { opacity: 0 } to { opacity: 1 } } .a, .b:is(.c, .d) { color: red }')).toEqual(['.a', '.b:is(.c, .d)'])
  })

  it('de primer nivel es lo de la izquierda del todo: `.rl` sí; `.rl-rol` detrás de `.crm-piel`, no', () => {
    expect(clasesDePrimerNivel('.rl')).toEqual(['rl'])
    expect(clasesDePrimerNivel('.crm-piel .rl-rol:hover')).toEqual(['crm-piel'])
    expect(clasesDePrimerNivel('.e9 .rl thead th')).toEqual(['e9'])
    expect(clasesDePrimerNivel('button.x:not(.y) > span')).toEqual(['x'])
  })

  it('el módulo: conta/<área> entero, y en conta/estilo cada hoja', () => {
    expect(moduloDe('src/modules/conta/crm/equipo/equipo.css')).toBe('conta/crm')
    expect(moduloDe('src/modules/conta/facturacion/recibos/recibos.css')).toBe('conta/facturacion')
    expect(moduloDe('src/modules/conta/estilo/bancos.css')).toBe('src/modules/conta/estilo/bancos')
    expect(moduloDe('src/index.css')).toBe('src')
  })

  it('el caso del 13/12 sale: `.rl` del CRM contra `.e9 .rl` de Recibos; con `eq-rl`, ya no', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clases-css-'))
    const eq = 'src/modules/conta/crm/equipo/equipo.css'
    const rc = 'src/modules/conta/facturacion/recibos/recibos.css'
    for (const [f, css] of [[eq, crm], [rc, recibos]]) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), css) }
    expect(choquesEntre(dir, [eq, rc])).toEqual([{ clase: 'rl', define: [eq], usan: [rc] }])
    writeFileSync(join(dir, eq), crm.replace(/\.rl/g, '.eq-rl'))
    expect(choquesEntre(dir, [eq, rc])).toEqual([])
  })
})
