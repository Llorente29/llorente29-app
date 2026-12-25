// 25/12 · «Envío automático» (Ajustes › Ejercicio): lo que dice según cómo esté, y la pregunta de antes de conectar.
import { describe, expect, it } from 'vitest'
import { estadoEnvioAutomatico, preguntaAlConectar } from '@/modules/conta/empresa/envioAutomaticoTexto'
import type { EnvioAutomatico } from '@/modules/conta/services/enviarFacturasService'

const d: EnvioAutomatico = { conectado: false, at: null, por: null, puede: true, pendientes: 0, esperaDias: 5, emisionApagada: false }

describe('envío automático de facturas', () => {
  it('desconectado: dice que se hacen y no salen, y la espera de la empresa', () => {
    expect(estadoEnvioAutomatico(d, true)).toEqual([
      'Sumied emite las facturas, pero no manda ninguna sola: se quedan hechas, sin enviar.',
      'La factura de cada recibo se hace cuando han pasado 5 días hábiles completos desde el cargo, por si el banco lo devuelve.'])
    expect(estadoEnvioAutomatico({ ...d, esperaDias: null, puede: false, pendientes: 1 }, true).slice(1)).toEqual([
      'Ahora hay 1 factura ya hecha sin enviar.', 'Solo lo cambia el administrador de Sumied.'])
  })
  it('conectado, pero con otra llave apagada, no promete lo que no pasa', () => {
    expect(estadoEnvioAutomatico({ ...d, conectado: true, esperaDias: null, emisionApagada: true }, true).at(-1)).toContain('no hay nada que enviar solo')
    expect(estadoEnvioAutomatico({ ...d, conectado: true, esperaDias: null }, false).at(-1)).toContain('no sale ninguna')
  })
  it('antes de conectar dice cuántas saldrían ya y que el aviso de cargo no cambia', () => {
    expect(preguntaAlConectar({ ...d, pendientes: 3 })).toContain('Hay 3 facturas ya hechas sin enviar: saldrán a sus clientes en la próxima pasada.')
    expect(preguntaAlConectar({ ...d, pendientes: 1 })).toContain('Hay 1 factura ya hecha sin enviar: saldrá')
    expect(preguntaAlConectar(d)).toContain('Ahora mismo no hay ninguna esperando.')
    expect(preguntaAlConectar(d)).toContain('El aviso de cargo no cambia: se sigue mandando solo cuando tú lo autorizas.')
  })
})
