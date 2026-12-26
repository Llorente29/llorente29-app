// BTAR · Toda tarea nueva nace en los dos sitios: cuáles se traen de Bitrix24, y que quien la lleve entre en la copia. Todo inventado.
import { describe, expect, it } from 'vitest'
import { bitrix } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/bitrix'
import { copiar, lasQueFaltan, type Movida } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/espejo'
import { fraseDeLoQueFalta } from '@/modules/conta/crm/tareas/espejo'
import { BitrixFalso, URL_B } from './bitrixFalso'
import { SumiedFalso } from './sumiedFalso'

const m = (id: string, x: Partial<Movida> = {}): Movida => ({ id, at: '2026-12-26T10:00:00Z', abierta: true, creador: '27', ...x })

describe('cuáles se traen', () => {
  it('las abiertas que no están aquí, una vez cada una', () => {
    expect(lasQueFaltan([m('5'), m('6'), m('6'), m('7', { abierta: false }), m('8')], new Set(['5']), false, '3', 0, 10)).toEqual(['6', '8'])
  })
  it('si una nuestra se está creando allí, las del dueño de la clave esperan', () => {
    const vistas = [m('5', { creador: '3' }), m('6')]
    expect(lasQueFaltan(vistas, new Set(), true, '3', 0, 10)).toEqual(['6'])
    expect(lasQueFaltan(vistas, new Set(), false, '3', 0, 10)).toEqual(['5', '6'])
  })
  it('se turnan: una que falla no tapa a las demás', () => {
    const vistas = ['1', '2', '3', '4', '5'].map((x) => m(x))
    const salen = new Set([0, 1, 2, 3, 4].flatMap((min) => lasQueFaltan(vistas, new Set(), false, '3', min * 60_000, 2)))
    expect([...salen].sort()).toEqual(['1', '2', '3', '4', '5'])
  })
})

describe('la copia abierta', () => {
  const monta = () => {
    const b = new BitrixFalso(); const s = new SumiedFalso(() => b.reloj)
    const vuelta = async () => { b.reloj += 60_000; return copiar(s, bitrix(b.pedir, URL_B, async () => {}, { gente: new Set(s.d.espejo.gente), tarea: null, chat: null, carpeta: null, mensajes: new Set() }), () => b.reloj, () => true) }
    return { b, s, vuelta }
  }
  it('si allí pasa a llevarla otra persona, entra y la lleva también aquí', async () => {
    const { b, s, vuelta } = monta()
    s.d.espejo.abierta = true
    await vuelta()
    b.cambia(27, { responsibleId: '40' })
    expect((await vuelta()).fallos).toEqual([])
    expect(s.d.tarea.responsable_id).toBe('usuario-40')
    // Y desde aquí se le puede devolver a quien la llevaba y volver a ponérsela.
    s.cambia({ responsable_id: 'usuario-beto' }); await vuelta()
    s.cambia({ responsable_id: 'usuario-40' }); await vuelta()
    expect(b.tarea.responsibleId).toBe('40')
  })
  it('en una cerrada no entra nadie más', async () => {
    const { b, s, vuelta } = monta()
    await vuelta()
    b.cambia(27, { responsibleId: '40' }); await vuelta()
    expect(s.d.espejo.gente).toEqual(['3', '27'])
    expect(s.d.tarea.responsable_id).toBe('usuario-beto')
  })
  it('la de alguien sin usuario la lleva aquí quien se ha dicho, y en Bitrix24 no cambia el responsable', async () => {
    const { b, s, vuelta } = monta()
    s.d.espejo.abierta = true
    await vuelta()
    b.cambia(27, { responsibleId: '90' })
    s.d.espejo.gente.push('90'); s.d.personas.push({ bitrix_id: '90', user_id: null, lleva: 'usuario-ana', nombre: 'General inventada' })
    expect((await vuelta()).fallos).toEqual([])
    expect(s.d.tarea.responsable_id).toBe('usuario-ana')
    // La base puede ponerlo mientras hay una vuelta en marcha, y quedar lo de antes apuntado: tampoco se manda.
    s.d.espejo.base.responsable_id = { s: null, b: '90' }
    const antes = b.llamadas.filter((l) => l.metodo === 'tasks.task.update').length
    await vuelta(); await vuelta()
    expect(b.llamadas.filter((l) => l.metodo === 'tasks.task.update')).toHaveLength(antes)
    expect(b.tarea.responsibleId).toBe('90')
    expect(s.d.espejo.base.responsable_id).toEqual({ s: 'usuario-ana', b: '90' })
    // Si aquí se la pasan a otra persona de la tarea, eso sí es un cambio de verdad.
    s.cambia({ responsable_id: 'usuario-beto' }); await vuelta()
    expect(b.tarea.responsibleId).toBe('27')
  })
  it('una subtarea cuelga de su madre', async () => {
    const { b, s, vuelta } = monta()
    s.d.espejo.madre = '55'
    await vuelta()
    expect(b.llamadas.find((l) => l.metodo === 'tasks.task.add')!.cuerpo.fields).toMatchObject({ PARENT_ID: 55 })
  })
})

it('la ficha dice por qué todavía no está en Bitrix24', () => {
  expect(fraseDeLoQueFalta('va')).toContain('minuto')
  expect(fraseDeLoQueFalta('sin_responsable')).toContain('responsable')
  expect(fraseDeLoQueFalta('responsable_sin_bitrix')).toContain('Bitrix24')
  expect(fraseDeLoQueFalta('solo_sumied')).toContain('Solo en Sumied')
})
