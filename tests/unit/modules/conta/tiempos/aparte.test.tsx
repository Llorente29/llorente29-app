// tests/unit/modules/conta/tiempos/aparte.test.tsx
//
// TIEMPOS (26/12) · Las pantallas de contabilidad se bajan al abrirlas; si el fichero ya no está (versión nueva), se dice, con su botón.
import { readFileSync } from 'node:fs'
import { renderToReadableStream } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { aparte, noSeHaBajado } from '@/modules/conta/marco/aparte'

describe('aparte', () => {
  it('enseña la pantalla con sus props cuando ha llegado', async () => {
    const P = aparte(async () => ({ default: ({ que }: { que: string }) => <p>{que}</p> }))
    const s = await renderToReadableStream(<P que="El mayor" />)
    await s.allReady
    expect(await new Response(s).text()).toContain('<p>El mayor</p>')
  })
  it('reconoce el fallo de Chrome, Firefox y Safari, y no otros', () => {
    for (const m of ['Failed to fetch dynamically imported module: x', 'error loading dynamically imported module: x', 'Importing a module script failed.', 'Unable to preload CSS for /assets/x.css']) expect(noSeHaBajado(new Error(m))).toBe(true)
    expect(noSeHaBajado(new Error('Cannot read properties of undefined'))).toBe(false)
  })
})

describe('module.tsx', () => {
  const s = readFileSync('src/modules/conta/module.tsx', 'utf8')
  it('ninguna pantalla vuelve a ir en el fichero del arranque', () => {
    expect(s.match(/^import .*Page.* from '@\/modules\/conta\/.*$/gm) ?? []).toEqual([])
    expect((s.match(/ = aparte\(/g) ?? []).length).toBeGreaterThan(120)
  })
})
