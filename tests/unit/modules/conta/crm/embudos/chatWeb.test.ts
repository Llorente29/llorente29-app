// CHW1 · El chat de la web: lo que se prepara en Embudos y cómo se nombran los canales. Datos inventados.
import { describe, it, expect } from 'vitest'
import { chatNuevo, codigoChat, faltaEnChat, paraGuardarChat, urlChat } from '@/modules/conta/crm/embudos/clientes/chatWeb'
import { contactoLimpio, limpia, NOMBRE_CANAL, paginaCorta } from '@/modules/conta/crm/web/canales'

const b = chatNuevo('e1', 'p1')
describe('CHW1 · preparar el chat', () => {
  it('nace apagado, sin que falte nada', () => { expect(b.activo).toBe(false); expect(faltaEnChat(b)).toBeNull() })
  it('dice lo que falta', () => {
    expect(faltaEnChat({ ...b, titulo: ' ' })).toContain('título'); expect(faltaEnChat({ ...b, fuera: '' })).toContain('fuera de horas'); expect(faltaEnChat({ ...b, privacidad: 'miweb.es' })).toContain('https://')
    expect(faltaEnChat({ ...b, horario: [{ dia: 1, desde: '12:00', hasta: '10:00' }] })).toBe('El lunes acaba antes de empezar.')
    expect(faltaEnChat({ ...b, horario: [{ dia: 1, desde: '09:00', hasta: '12:00' }, { dia: 1, desde: '11:00', hasta: '13:00' }] })).toContain('se pisan')
    expect(faltaEnChat({ ...b, horario: [] })).toBeNull()
  })
  it('guarda sin espacios de más, con su embudo y las horas en orden', () => {
    const g = paraGuardarChat({ ...b, titulo: ' Hola ', horario: [{ dia: 2, desde: '09:00', hasta: '10:00' }, { dia: 1, desde: '09:00', hasta: '10:00' }] }, () => 'emb')
    expect(g).toMatchObject({ titulo: 'Hola', embudo_id: 'emb', privacidad: null }); expect(g.id).toBeUndefined(); expect((g.horario as { dia: number }[]).map((x) => x.dia)).toEqual([1, 2])
  })
  it('el código y el enlace', () => {
    expect(codigoChat('https://a.test', 'ab')).toBe('<script src="https://a.test/chat-web.js" data-chat="ab" async></script>'); expect(urlChat('https://a.test', 'ab')).toBe('https://a.test/chat.html?t=ab')
  })
})
describe('CHW1 · los canales', () => {
  it('la marca de la visita no se enseña, y a los demás no se les toca', () => {
    expect(contactoLimpio('web', 'a@b.test #0a1b2c3d')).toBe('a@b.test'); expect(contactoLimpio('correo', 'a@b.test #0a1b2c3d')).toBe('a@b.test #0a1b2c3d')
    expect(limpia({ canal: 'web', contacto: '+34600000000 #0a1b2c3d', id: 1 })).toEqual({ canal: 'web', contacto: '+34600000000', id: 1 }); expect(NOMBRE_CANAL.web).toBe('Chat web')
  })
  it('la página, corta', () => { expect(paginaCorta('https://www.ejemplo.test/servicios/')).toBe('ejemplo.test/servicios') })
})
