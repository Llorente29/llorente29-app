// tests/conta/e05-bancos/textos.test.ts
//
// E05 · Lo que dice «Deshacer». Datos inventados.
// X28: «Confirmar los N» y «Escribir uno a mano» se fueron con la pantalla de E05 y R08 (el ⊕ otro movimiento de
// Tesorería lo prueba tests/conta/x28-tesoreria).
import { describe, expect, it, vi } from 'vitest'

const bd = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/modules/conta/services/bd', () => ({ rpc: bd.rpc }))
vi.mock('@/modules/conta/services/bancosService', () => ({ bancos: {} }))

import { textoDeshecho } from '@/modules/conta/nucleo/bancos/conciliar'

describe('E05 · «Deshacer» dice lo que ha hecho la base con el asiento', () => {
  it('con la frase de bank_deshacer', () => {
    expect(textoDeshecho('Agua Ejemplo', 'su asiento propuesto se quita')).toBe('Deshecho: el movimiento de Agua Ejemplo vuelve a estar por conciliar, y su asiento propuesto se quita.')
    expect(textoDeshecho('Comisión', 'el asiento enlazado se queda como estaba')).toBe('Deshecho: el movimiento de Comisión vuelve a estar por conciliar, y el asiento enlazado se queda como estaba.')
  })
})
