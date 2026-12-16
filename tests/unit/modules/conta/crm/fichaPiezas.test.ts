// FD1 · Las reglas de la piel común de la ficha: aviso flotante (2,6 s / 8 s con Deshacer, uno a la vez), «Ver las N» de la tabla,
// chip de módulo, y que los colores viven solo en las variables (ninguno escrito a mano en los .tsx de la ficha).
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { duracionAviso, MS_DESHACER, MS_INFORMA, siguienteAviso, type AvisoVivo } from '@/modules/conta/crm/clientes/ficha/piezas/avisos'
import { LIMITE_FILAS, recortar, textoVerTodas } from '@/modules/conta/crm/clientes/ficha/piezas/tablaFicha'
import { chipModulo } from '@/modules/conta/crm/clientes/ficha/piezas/modulos'

describe('aviso flotante', () => {
  it('informa 2,6 s; con Deshacer o si es un fallo, 8 s', () => {
    expect(MS_INFORMA).toBe(2600)
    expect(MS_DESHACER).toBe(8000)
    expect(duracionAviso({})).toBe(2600)
    expect(duracionAviso({ deshacer: () => undefined })).toBe(8000)
    expect(duracionAviso({ mal: true })).toBe(8000)
  })
  it('uno a la vez: el nuevo sustituye al anterior', () => {
    const a: AvisoVivo = { id: 1, texto: 'a', mal: false }
    const b: AvisoVivo = { id: 2, texto: 'b', mal: false }
    expect(siguienteAviso(a, b)).toBe(b)
  })
})

describe('TablaFicha', () => {
  const filas = Array.from({ length: 11 }, (_, i) => i)
  it('enseña 8 por defecto y dice cuántas hay', () => {
    expect(LIMITE_FILAS).toBe(8)
    const r = recortar(filas, LIMITE_FILAS, false)
    expect(r.visibles).toHaveLength(8)
    expect(r.ocultas).toBe(3)
    expect(textoVerTodas(filas.length)).toBe('Ver las 11')
  })
  it('con «ver todas», o con pocas filas, no recorta', () => {
    expect(recortar(filas, 8, true).ocultas).toBe(0)
    expect(recortar(filas.slice(0, 8), 8, false).ocultas).toBe(0)
  })
})

describe('MarcoSeccion', () => {
  it('el núcleo no lleva chip de módulo; los demás sí', () => {
    expect(chipModulo('nucleo')).toBeNull()
    expect(chipModulo('cobros')).toBe('Cobros')
    expect(chipModulo('subvenciones')).toBe('subvenciones')
  })
})

describe('colores solo en variables', () => {
  const raiz = 'src/modules/conta/crm/clientes'
  const ficheros = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? ficheros(p) : [p] })
  it('ningún .tsx de la ficha escribe un color a mano', () => {
    for (const f of ficheros(raiz).filter((x) => x.endsWith('.tsx'))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/)
    }
  })
  it('piezas.css define los --fc-* en claro, oscuro y compacto', () => {
    const css = readFileSync(`${raiz}/ficha/piezas/piezas.css`, 'utf8')
    for (const t of ['--fc-aviso-borde', '--fc-mal-borde', '--fc-sombra-flotante']) {
      expect(css.match(new RegExp(`${t}:`, 'g'))?.length, t).toBeGreaterThanOrEqual(2)
    }
    expect(css).toMatch(/data-densidad='compacto'\]\s*\{[^}]*--fc-pad-fila-tabla: 5px 12px/)
  })
})
