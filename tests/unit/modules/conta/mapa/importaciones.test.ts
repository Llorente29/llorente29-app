// NAV1a · Sin ciclos: mapa/*.ts solo importa de lo que su especificación permite (NAV1, punto 6). Lee el texto de cada fichero.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(__dirname, '../../../../../src/modules/conta/mapa')

const PERMITIDOS: RegExp[] = [
  /^\.\/[\w]+$/, // los hermanos de mapa/
  /^@\/config\/navegacion$/,
  /^@\/modules\/conta\/crm\/menu$/,
  /^@\/modules\/conta\/renta\/menu$/,
  /^@\/modules\/conta\/esqueleto\/laboral$/,
  /^@\/modules\/conta\/bancos\/marca$/,
  /^@\/marca\/marca$/, // el nombre de la marca (los textos «Lo que ha hecho …» y «Qué te avisa …» de Ajustes)
  /^@\/modules\/conta\/nucleo\/iconos$/, // solo tipos de iconos
  /^@\/modules\/conta\/nucleo\/iconosMacizos$/, // solo tipos de iconos
  /^@\/modules\/conta\/sectores\/sectores$/, // solo el tipo Sector, de Contexto (condiciones.ts)
]

const SOLO_TIPOS = new Set(['@/modules/conta/nucleo/iconos', '@/modules/conta/nucleo/iconosMacizos', '@/modules/conta/sectores/sectores'])

describe('NAV1a · importaciones de mapa/', () => {
  const ficheros = readdirSync(DIR).filter((f) => f.endsWith('.ts'))
  it('hay ficheros que mirar', () => expect(ficheros.length).toBeGreaterThanOrEqual(6))
  for (const f of ficheros) {
    it(`${f} no importa nada prohibido`, () => {
      const texto = readFileSync(join(DIR, f), 'utf8')
      const importaciones = [...texto.matchAll(/^\s*(import|export)\s+(type\s+)?[^;]*?from\s+'([^']+)'/gm)].map((m) => ({ tipo: !!m[2], de: m[3] }))
      const prohibidas = importaciones.filter((i) => !PERMITIDOS.some((p) => p.test(i.de))).map((i) => i.de)
      expect(prohibidas, `${f} importa de un sitio que crearía un ciclo`).toEqual([])
      // Lo de los iconos y el sector, solo como tipo (se borra al compilar).
      const enValor = importaciones.filter((i) => SOLO_TIPOS.has(i.de) && !i.tipo).map((i) => i.de)
      expect(enValor, `${f} importa en valor lo que solo puede ser un tipo`).toEqual([])
    })
  }
})
