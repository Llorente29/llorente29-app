// NAV1 · Las fotos: la misma vara antes y después de la mudanza al mapa único (regla 31).
// Con NAV_FOTO=escribir se escribe la foto; sin la variable, se compara. Ninguna foto se regenera
// dentro de un PR de NAV1: si falla, se arregla la vista, no la foto.
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MODULOS, LETRAS, MENU_PERSONA, TODOS_LOS_BOTONES } from '@/modules/conta/nucleo/mapa'
import { INDICE_AJUSTES } from '@/modules/conta/mapa/vistas'
import { PRODUCTOS } from '@/modules/conta/esqueleto/productos'

const DIR = join(__dirname, 'fotos')
const escribir = process.env.NAV_FOTO === 'escribir'

function foto(nombre: string, valor: unknown) {
  const f = join(DIR, `${nombre}.json`)
  const actual = JSON.parse(JSON.stringify(valor))
  if (escribir) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(f, JSON.stringify(valor, null, 1) + '\n')
    return
  }
  expect(actual).toStrictEqual(JSON.parse(readFileSync(f, 'utf8')))
}

describe('NAV1 · fotos de las listas viejas', () => {
  it('MODULOS', () => foto('MODULOS', MODULOS))
  it('LETRAS', () => foto('LETRAS', LETRAS))
  it('MENU_PERSONA', () => foto('MENU_PERSONA', MENU_PERSONA))
  it('TODOS_LOS_BOTONES', () => foto('TODOS_LOS_BOTONES', TODOS_LOS_BOTONES))
  it('INDICE_AJUSTES', () => foto('INDICE_AJUSTES', INDICE_AJUSTES))
  it('PRODUCTOS', () => foto('PRODUCTOS', PRODUCTOS))
})
