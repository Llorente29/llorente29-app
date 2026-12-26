// tests/unit/modules/conta/menu/whatsappYChat.test.ts
//
// Sumied (26/12, Julio) · El WhatsApp de los clientes y el chat interno del equipo son dos cosas: dos entradas en el menú
// de Nexo, cada una con su nombre y marcada solo en la suya.
import { describe, expect, it } from 'vitest'
import { canalDeLaDireccion } from '@/modules/conta/crm/bandejaModelo'
import { AREAS } from '@/modules/conta/menu/datosMenu'
import { dondeEstas } from '@/modules/conta/menu/modeloMenu'

const abierta = (camino: string, search = '') => dondeEstas(AREAS, camino, search).pantalla?.nombre

describe('WhatsApp y Chat del equipo', () => {
  it('cada dirección marca la suya', () => {
    expect(abierta('crm')).toBe('Conversaciones')
    expect(abierta('crm', '?canal=correo')).toBe('Conversaciones')
    expect(abierta('crm', '?canal=whatsapp')).toBe('WhatsApp')
    expect(abierta('crm', '?conversacion=c1&canal=whatsapp')).toBe('WhatsApp')
    expect(abierta('crm/chat')).toBe('Chat del equipo')
  })
  it('la dirección dice el canal; lo que no vale, todos', () => {
    expect(['', '?canal=whatsapp', '?canal=correo', '?canal=fax'].map(canalDeLaDireccion)).toEqual(['todo', 'whatsapp', 'correo', 'todo'])
  })
})
