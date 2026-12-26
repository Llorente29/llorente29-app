// tests/conta/drv3/reintentosYFreno.test.ts
//
// DRV3 · Que ningún fichero de Drive se quede sin leer: quién decide que ya no se reintenta (la base), en qué orden y
// cuándo se deja la carpeta para la siguiente vuelta. Los nombres son inventados. El tope de gasto se prueba en SQL.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { CAIDAS_SEGUIDAS, pasarCarpeta, repartir, type PuertoDrive, type Visto } from '../../../supabase/functions/conta-drive-gastos/pasada'
import type { FicheroDrive } from '../../../supabase/functions/_shared/drive/lector'
import { PRECIOS } from '../../../supabase/functions/_shared/lecturaEscalado'

const F = (id: string, creado = '2026-11-20T10:00:00Z'): FicheroDrive => ({ id, nombre: `${id}.pdf`, tipo: 'application/pdf', md5: `md5-${id}`, bytes: 1000, creado, ruta: '' })
const CARPETA = { id: 'carpeta-1', accountId: 'cuenta-1', folderId: 'carpetaDriveInventada01', desde: '2026-11-01' }

function puerto(lista: FicheroDrive[], caida: (id: string) => boolean) {
  const leidos: string[] = []
  const p: PuertoDrive = {
    listar: async () => lista, vistos: async () => [],
    bajar: async (id) => new TextEncoder().encode(id), sha256: async (b) => new TextDecoder().decode(b), subir: async () => {},
    llegada: async (_c, x) => ({ id: x.driveId, yaEstaba: false }),
    leer: async (_c, id) => { leidos.push(id); return caida(id) ? { estado: 'error', texto: 'caída', caida: true } : { estado: 'factura', texto: 'leída' } },
    apuntar: async () => {}, ahora: () => 0,
  }
  return { p, leidos }
}

describe('DRV3 · reintentar', () => {
  it('lo que dice la base manda sobre el número de intentos', () => {
    const vistos: Visto[] = [
      { clave: 'a:md5-a', estado: 'error', intentos: 40, agotado: false },
      { clave: 'b:md5-b', estado: 'error', intentos: 1, agotado: true },
    ]
    expect(repartir([F('a'), F('b')], vistos, '2026-11-01').leer.map((f) => f.id)).toEqual(['a'])
  })

  it('primero lo nuevo y después lo que ya falló, aunque sea más antiguo', () => {
    const vistos: Visto[] = [{ clave: 'viejo:md5-viejo', estado: 'error', intentos: 5, agotado: false }]
    expect(repartir([F('viejo', '2026-11-02T00:00:00Z'), F('nuevo', '2026-12-02T00:00:00Z')], vistos, '2026-11-01').leer.map((f) => f.id)).toEqual(['nuevo', 'viejo'])
  })

  it('con la lectura caída se para a las pocas y lo demás queda para la siguiente vuelta', async () => {
    const d = puerto(['a', 'b', 'c', 'd', 'e'].map((x) => F(x)), () => true)
    const r = await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })
    expect(d.leidos).toHaveLength(CAIDAS_SEGUIDAS)
    expect(r.quedan).toBe(5 - CAIDAS_SEGUIDAS)
  })

  it('caídas sueltas no paran la carpeta', async () => {
    const d = puerto(['a', 'b', 'c', 'd', 'e', 'f'].map((x) => F(x)), (id) => ['a', 'b', 'd', 'e'].includes(id))
    expect((await pasarCarpeta(CARPETA, d.p, { limite: 10, hastaMs: 1 })).quedan).toBe(0)
    expect(d.leidos).toHaveLength(6)
  })
})

describe('DRV3 · el tope de gasto', () => {
  it('los precios de la base son los de la lectura', () => {
    const sql = readFileSync('supabase/migrations/20261225T1820_clyhw4_drv3_reintentos_y_freno.sql', 'utf8')
    const casos = [...sql.matchAll(/case (when m like .*?) end/g)].map((c) => [...c[1].matchAll(/like '([^%]+)%' then ([\d.]+)/g)].map((x) => [x[1], Number(x[2])] as const))
    expect(casos).toHaveLength(2)
    for (const [modelo, p] of Object.entries(PRECIOS)) {
      expect(casos[0].find(([m]) => modelo.startsWith(m))?.[1]).toBe(p.entrada)
      expect(casos[1].find(([m]) => modelo.startsWith(m))?.[1]).toBe(p.salida)
    }
  })
})
