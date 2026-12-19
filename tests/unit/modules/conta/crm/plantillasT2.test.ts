// T2 · Plantillas del CRM: lo que dice el diálogo «Publicar» (regla 8 y J5). Datos inventados.
import { describe, it, expect } from 'vitest'
import { fraseBotonPasar, frasePrevia, type EstadoVersion } from '@/modules/conta/crm/plantillas/modelo'

const e = (x: Partial<EstadoVersion>): EstadoVersion => ({
  numero: 3, version_id: 'v3', publicada_at: '2026-12-18T10:00:00Z', sin_publicar: true, en_curso: 9, no_empezadas: 6, por_version: { v3: 9 }, ...x,
})

describe('T2 · frasePrevia', () => {
  it('dice la versión que sale y dónde sigue lo que está en curso', () => {
    expect(frasePrevia(e({}))).toBe('Vas a publicar v4. Lo que está en curso sigue en v3: 9 tareas.')
  })
  it('con tareas de varias versiones, «en su versión»', () => {
    expect(frasePrevia(e({ por_version: { v2: 4, v3: 5 } }))).toBe('Vas a publicar v4. Lo que está en curso sigue en su versión: 9 tareas.')
  })
  it('la primera vez, lo de antes de las versiones sigue como estaba', () => {
    expect(frasePrevia(e({ numero: null, en_curso: 1, por_version: { sin_version: 1 } }))).toBe('Vas a publicar v1. Lo que está en curso sigue como estaba: 1 tarea.')
  })
  it('sin nada en curso lo dice', () => {
    expect(frasePrevia(e({ en_curso: 0, por_version: {} }))).toBe('Vas a publicar v4. No hay nada en curso con esta plantilla.')
  })
  it('sin cambios, no hay nada que publicar', () => {
    expect(frasePrevia(e({ sin_publicar: false }))).toBe('Sin cambios desde v3: no hay nada que publicar.')
  })
})

describe('T2 · fraseBotonPasar (J5, opcional)', () => {
  it('solo sale si hay tareas sin empezar', () => {
    expect(fraseBotonPasar(0, 4)).toBeNull()
    expect(fraseBotonPasar(1, 4)).toBe('Pasar la tarea sin empezar a v4')
    expect(fraseBotonPasar(6, 4)).toBe('Pasar las 6 tareas sin empezar a v4')
  })
})
