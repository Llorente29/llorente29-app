// tests/unit/modules/conta/crm/colaBandeja.test.ts
//
// BCH · La cola de la bandeja en Tareas: es una vista más (con su cifra, como las demás), se abre desde la dirección
// (?vista=cola_bandeja) y el buscador (Ctrl+K) la ofrece. Regla 7: es una pantalla que se abre a propósito.
import { describe, expect, it } from 'vitest'
import { VISTAS, vistaDeDireccion } from '@/modules/conta/crm/tareas/modelo'
import { acciones, accionesQueEncajan } from '@/modules/conta/crm/buscar/modelo'
import { FORMA_DE_FABRICA } from '@/modules/conta/crm/piel/forma'

describe('BCH · Cola de la bandeja', () => {
  it('es una de las vistas de Tareas', () => {
    expect(VISTAS.map((v) => v.clave)).toContain('cola_bandeja')
    expect(VISTAS.find((v) => v.clave === 'cola_bandeja')?.nombre).toBe('Cola de la bandeja')
  })
  it('se abre desde la dirección; lo que no es una vista no cambia nada', () => {
    expect(vistaDeDireccion('?vista=cola_bandeja')).toBe('cola_bandeja')
    expect(vistaDeDireccion('?tarea=1&vista=sin_asignar')).toBe('sin_asignar')
    expect(vistaDeDireccion('?vista=otra')).toBeNull()
    expect(vistaDeDireccion('')).toBeNull()
  })
  it('el buscador la ofrece y lleva a Tareas con la vista puesta', () => {
    const todas = acciones('/conta', '/conta/inicio', FORMA_DE_FABRICA)
    for (const t of ['cola', 'bandeja tareas', 'sin responsable']) {
      expect(accionesQueEncajan(todas, t).map((a) => a.clave)).toContain('hacer:cola-bandeja')
    }
    const a = todas.find((x) => x.clave === 'hacer:cola-bandeja')
    expect(a?.hacer).toEqual({ ruta: '/conta/crm/tareas?vista=cola_bandeja' })
  })
})
