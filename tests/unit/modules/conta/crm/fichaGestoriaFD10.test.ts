// FD10 · «Quién lo lleva»: frases, fuentes y píldoras de la cabecera; y que cada nombre entre comillas de la API exista en la
// migración que lo crea (regla 40). Datos inventados (T11).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  AREAS, fraseCambio, frasePropuesta, fraseRehacer, nombreArea, pildorasCabecera, propuestasPendientes, textoFuente,
  type FilaResponsable,
} from '@/modules/conta/crm/clientes/ficha/modeloResponsables'

const fila = (area: FilaResponsable['area'], o: Partial<FilaResponsable> = {}): FilaResponsable => ({
  area, user_id: null, origen: null, desde_at: null, cambiado_por: null, propuesta_user_id: null, propuesta_bitrix: null,
  propuesta_campo: null, lleva_user_id: null, lleva_fuente: 'nadie', aviso: null, puede_cambiar: true, puede_mapa: false, ...o,
})

describe('FD10 · áreas y frases', () => {
  it('cinco áreas, la general primero, y las mismas que admite la base', () => {
    expect(AREAS.map((a) => a.clave)).toEqual(['general', 'fiscal', 'contable', 'laboral', 'renta'])
    const sql = readFileSync('supabase/migrations/20261217T1530_fd10_responsables.sql', 'utf8')
    expect(sql).toContain("area in ('general', 'fiscal', 'contable', 'laboral', 'renta')")
    expect(nombreArea('laboral')).toBe('Laboral')
  })
  it('confirma con contenido (regla 8)', () => {
    expect(fraseCambio('laboral', 'Ana Prueba', 'Luis Ejemplo')).toBe('Laboral: ahora lo lleva Luis Ejemplo (antes Ana Prueba).')
    expect(fraseCambio('fiscal', null, 'Luis Ejemplo')).toBe('Fiscal: ahora lo lleva Luis Ejemplo.')
    expect(fraseCambio('renta', 'Ana Prueba', null, 'Luis Ejemplo')).toBe('Renta: sin responsable propio (antes Ana Prueba); lo lleva Luis Ejemplo por el general.')
    expect(fraseCambio('renta', 'Ana Prueba', null, null)).toContain('nadie lo lleva')
    expect(fraseCambio('general', 'Ana Prueba', null)).toBe('General: sin responsable (antes Ana Prueba).')
  })
  it('dice de dónde sale quien lo lleva cuando el área no tiene uno propio', () => {
    expect(textoFuente('area')).toBeNull()
    expect(textoFuente('area', 'bitrix')).toContain('Bitrix24')
    expect(textoFuente('general')).toBe('Por el responsable general')
    expect(textoFuente('fichas')).toBe('Por sus fichas de Nexo')
    expect(textoFuente('nadie')).toBeNull()
  })
  it('propuestas de Bitrix24 y su recuento', () => {
    expect(frasePropuesta('Luis Ejemplo', true)).toBe('Bitrix24 propone a Luis Ejemplo')
    expect(frasePropuesta('Luis Ejemplo', false)).toContain('(sin usuario en Sumied)')
    expect(propuestasPendientes([fila('general', { propuesta_user_id: 'u1' }), fila('laboral', { propuesta_bitrix: '9102' }), fila('renta')])).toBe(2)
    expect(fraseRehacer({ propuestas: 1, sin_usuario: 0, varios: 0 })).toBe('1 propuesta de Bitrix24 por revisar.')
    expect(fraseRehacer({ propuestas: 12, sin_usuario: 3, varios: 1 })).toBe('12 propuestas de Bitrix24 por revisar · 3 sin usuario en Sumied · 1 sin proponer porque sus empresas dicen personas distintas.')
  })
})

describe('FD10 · píldoras de la cabecera', () => {
  it('una por persona, juntando sus áreas, como mucho 4', () => {
    const filas = [
      fila('renta', { lleva_user_id: 'u3', lleva_fuente: 'area' }),
      fila('general', { lleva_user_id: 'u1', lleva_fuente: 'area' }),
      fila('fiscal', { lleva_user_id: 'u1', lleva_fuente: 'general' }),
      fila('laboral', { lleva_user_id: 'u2', lleva_fuente: 'area' }),
      fila('contable'),
    ]
    expect(pildorasCabecera(filas)).toEqual([
      { userId: 'u1', areas: ['General', 'Fiscal'] }, { userId: 'u2', areas: ['Laboral'] }, { userId: 'u3', areas: ['Renta'] },
    ])
    expect(pildorasCabecera(filas, 2)).toHaveLength(2)
    expect(pildorasCabecera([fila('general')])).toEqual([])
  })
})

describe('FD10 · regla 40: los nombres de la API existen en la migración', () => {
  const api = readFileSync('src/modules/conta/crm/clientes/ficha/api.ts', 'utf8')
  const sql = readFileSync('supabase/migrations/20261217T1530_fd10_responsables.sql', 'utf8')
  const tramo = api.slice(api.indexOf('// FD10'))
  const rpcs = [...tramo.matchAll(/rpc<[^>]*>\('([a-z0-9_]+)'/g)].map((m) => m[1])
  it('cada rpc del FD10 se crea en la 1530', () => {
    expect(rpcs.length).toBeGreaterThanOrEqual(6)
    for (const r of rpcs) expect(sql, r).toContain(`create or replace function public.${r}(`)
  })
  it('las columnas que se leen del mapa existen', () => {
    expect(tramo).toContain("select('campo, area, etiqueta, estado')")
    for (const c of ['campo text', 'area text', 'etiqueta text', 'estado text']) expect(sql).toContain(c)
  })
  it('los parámetros que manda la API son los de la función', () => {
    expect(sql).toContain('conta_crm_cliente_responsable_poner(p_cuenta uuid, p_party uuid, p_area text, p_user uuid)')
    expect(tramo).toContain('{ p_cuenta: cuenta, p_party: partyId, p_area: area, p_user: userId }')
  })
})
