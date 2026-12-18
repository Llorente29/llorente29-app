// NAV1a · El mapa único de pantallas, por dentro: lo que tiene que cumplir para que las listas viejas se calculen de él.
import { describe, it, expect } from 'vitest'
import { PANTALLAS } from '@/modules/conta/mapa/pantallas'
import { PANTALLAS_LEIDAS } from '@/modules/conta/mapa/leidas'
import { TODAS_LAS_PANTALLAS } from '@/modules/conta/mapa/vistas'
import { ESTRUCTURA, GRUPOS_AJUSTES } from '@/modules/conta/mapa/estructura'
import type { Colocacion } from '@/modules/conta/mapa/tipos'

const colocadas = TODAS_LAS_PANTALLAS.flatMap((p) => p.en.map((c) => ({ p, c })))
const cinta = colocadas.filter((x): x is { p: (typeof x)['p']; c: Extract<Colocacion, { menu: 'cinta' }> } => x.c.menu === 'cinta')

describe('NAV1a · el mapa', () => {
  it('los ids son únicos en todo el mapa', () => {
    const ids = TODAS_LAS_PANTALLAS.map((p) => p.id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })

  it('toda colocación de la cinta apunta a un módulo, una pestaña y un grupo de estructura.ts', () => {
    const mal = cinta.filter(({ c }) => !ESTRUCTURA.find((m) => m.id === c.modulo)?.pestanas.find((t) => t.id === c.pestana)?.grupos.includes(c.grupo))
    expect(mal.map(({ p, c }) => `${p.id} → ${c.modulo} › ${c.pestana} › ${c.grupo}`)).toEqual([])
  })

  it('toda colocación de Ajustes apunta a un grupo de Ajustes', () => {
    const mal = colocadas.filter(({ c }) => c.menu === 'ajustes' && !GRUPOS_AJUSTES.includes(c.grupo))
    expect(mal.map(({ p }) => p.id)).toEqual([])
  })

  it('ningún grupo de la estructura queda vacío', () => {
    const vacios: string[] = []
    for (const m of ESTRUCTURA) for (const t of m.pestanas) for (const g of t.grupos) {
      if (!cinta.some(({ c }) => c.modulo === m.id && c.pestana === t.id && c.grupo === g)) vacios.push(`${m.id} › ${t.id} › ${g}`)
    }
    for (const g of GRUPOS_AJUSTES) if (!colocadas.some(({ c }) => c.menu === 'ajustes' && c.grupo === g)) vacios.push(`ajustes › ${g}`)
    expect(vacios).toEqual([])
  })

  it('no hay dos colocaciones con el mismo menú, sitio y orden', () => {
    const sitio = (c: Colocacion) => (c.menu === 'cinta' ? `cinta|${c.modulo}|${c.pestana}|${c.grupo}` : c.menu === 'ajustes' ? `ajustes|${c.grupo}` : c.menu)
    const vistos = new Map<string, string>()
    const repetidos: string[] = []
    for (const { p, c } of colocadas) {
      const k = `${sitio(c)}|${c.orden}`
      if (vistos.has(k)) repetidos.push(`${k}: ${vistos.get(k)} y ${p.id}`)
      vistos.set(k, p.id)
    }
    expect(repetidos).toEqual([])
  })

  it('apagado ⇔ ruta null (salvo la acción «buscar»)', () => {
    const mal = TODAS_LAS_PANTALLAS.filter((p) => (p.tipo === 'apagado') !== (p.ruta === null && p.hace !== 'buscar'))
    expect(mal.map((p) => p.id)).toEqual([])
    expect(TODAS_LAS_PANTALLAS.filter((p) => p.hace === 'buscar').map((p) => `${p.id}:${p.tipo}`)).toEqual(['buscar:accion'])
  })

  it('toda colocación de la persona o de Ajustes es de una pantalla con ruta', () => {
    const mal = colocadas.filter(({ p, c }) => (c.menu === 'persona' || c.menu === 'ajustes') && !p.ruta)
    expect(mal.map(({ p }) => p.id)).toEqual([])
  })

  it('toda colocación de la cinta tiene icono (el suyo o el de su pantalla)', () => {
    expect(cinta.filter(({ p, c }) => !(c.icono ?? p.icono)).map(({ p }) => p.id)).toEqual([])
  })

  it('lo leído sin poseer lleva su origen, y lo poseído no', () => {
    expect(PANTALLAS_LEIDAS.every((p) => !!p.origen)).toBe(true)
    expect(PANTALLAS.every((p) => !p.origen)).toBe(true)
    expect(new Set(PANTALLAS_LEIDAS.map((p) => p.origen))).toEqual(new Set(['crm/menu.ts', 'renta/menu.ts', 'esqueleto/laboral.ts']))
    // «Fichas y reglas» (enMenu: false) no entra, como no entraba en la cinta.
    expect(PANTALLAS_LEIDAS.some((p) => p.id === 'crm.motor')).toBe(false)
  })
})
