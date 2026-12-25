// ESPJ · La franja de la ficha dice la verdad de cómo va la copia: parada, apagada, con un fallo o al día.
import { describe, expect, it } from 'vitest'
import { fraseDelEspejo, type Espejo } from '@/modules/conta/crm/tareas/espejo'

const bien: Espejo = { encendido: true, ultimo_ok_at: '2026-12-25T10:00:00Z', error: null, apagado_general: false, url: null, puedo: true }
const f = (c: Partial<Espejo>) => fraseDelEspejo({ ...bien, ...c }, () => '25 dic, 11:00')

describe('la franja de la copia con Bitrix24', () => {
  it('al día', () => expect(f({})).toEqual({ bien: true, texto: 'Igual en Bitrix24. Se copia cada minuto en los dos sentidos; la última vez, 25 dic, 11:00.' }))
  it('recién puesta', () => expect(f({ ultimo_ok_at: null }).texto).toContain('se está creando'))
  it('con un fallo dice cuál y desde cuándo', () => expect(f({ error: 'Bitrix24 no contesta.' })).toEqual({ bien: false, texto: 'No se está copiando bien con Bitrix24. Bitrix24 no contesta. Se vuelve a intentar solo. La última copia buena fue 25 dic, 11:00.' }))
  it('parada o con la conexión apagada, no dice que va bien', () => {
    expect(f({ encendido: false, error: 'x' }).texto).toContain('está parada'); expect(f({ encendido: false }).bien).toBe(false)
    expect(f({ apagado_general: true }).texto).toContain('«Actualizar Bitrix24» está apagado')
  })
})
