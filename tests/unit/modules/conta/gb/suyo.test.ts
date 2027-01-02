// La forma de la respuesta de la pestaña «Sumied» de Bitrix24: lo del cliente de la ficha abierta
// (supabase/functions/conta-bitrix-pestana/suyo.ts). Todo inventado (T11).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { modeloPestana, pendientesDe, reciboPrevisto } from '@/publicas/bitrixPestanaModelo'
import { veLaFicha } from '../../../../../supabase/functions/conta-bitrix-pestana/puro'
import { soloLoSuyo } from '../../../../../supabase/functions/conta-bitrix-pestana/suyo'
import { clientes, conNiveles, Q, respuesta } from '../../../../e2e/conta/gb/respuesta'

const HOY = '2026-11-09'
const AJENO = 'ajeno-9f3'

/** La respuesta de siempre, con otro cliente metido en todas las listas que hablan de clientes. */
function conAjeno(base = respuesta()) {
  const c = base.clientes
  return {
    ...base,
    empresas: [...base.empresas, { id: `${AJENO}-emp`, nombre: `${AJENO} sociedad` }],
    clientes: {
      ...c,
      clientes: [...c.clientes, { ...clientes.clientes[0], cliente_id: AJENO, cliente: `${AJENO} nombre`, nif: `${AJENO}-nif`, telefonos: [`${AJENO}-tel`], correos: [`${AJENO}-correo`] }],
      asignaciones: [...c.asignaciones, { ...clientes.asignaciones[0], id: `${AJENO}-a`, cliente_id: AJENO, empleado_nombre: `${AJENO} persona` }],
      precios: [...c.precios, { ...clientes.precios[0], id: `${AJENO}-p`, cliente_id: AJENO }],
      cargos: [...c.cargos, { ...clientes.cargos[0], gc_id: `${AJENO}-cargo`, clientes: [AJENO] }, { ...clientes.cargos[0], gc_id: 'compartido', clientes: ['1', AJENO] }],
      cuotas_gc: [{ empresa_id: Q, al_mes: 605, marca: `${AJENO}-cartera` }],
      proximos: [{ empresa_id: Q, marca: `${AJENO}-cartera` }],
      que_hacer: [{ empresa_id: Q, marca: `${AJENO}-cartera` }],
      fiscal: { empresas: [{ company_id: `${AJENO}-emp` }], retienen: [{ party_id: AJENO, pct: 15 }], servicios_sin_retencion: [] },
      clave_nueva: [{ marca: `${AJENO}-nueva` }],
      motor_bd: [{ empresa_id: Q, hoy: HOY, cuotas: [{ party_id: AJENO, gc_id: `${AJENO}-cuota` }], cobros_sin_cuota: [{ party_id: AJENO, marca: `${AJENO}-cobro` }] }],
      antes_de_noviembre: [{ party_id: AJENO, empresa_id: Q, gc_id: `${AJENO}-antes`, fecha: '2026-09-04', cent: 100, estado: 'failed' }],
    },
  }
}

describe('la respuesta de la pestaña de Bitrix24', () => {
  it('nada del otro cliente, ni de la cartera, ni una clave que no se conozca', () => {
    for (const cliente of ['1', '2']) {
      expect(JSON.stringify(soloLoSuyo(conAjeno(respuesta({ cliente }))))).not.toContain(AJENO)
    }
    expect(JSON.stringify(soloLoSuyo(respuesta({ cliente: '1' })))).not.toContain('Cliente 2')
  })
  it('CLI30 · lo suyo de antes de noviembre y del motor de impagados sí pasa, y la pestaña lo dice aparte', () => {
    const base = respuesta({ cliente: '1' })
    const r = { ...base, clientes: { ...base.clientes,
      motor_bd: [{ empresa_id: Q, hoy: HOY, cuotas: [], cobros_sin_cuota: [] }],
      antes_de_noviembre: [{ party_id: '1', empresa_id: Q, gc_id: 'PM_1', fecha: '2026-09-04', cent: 6050, estado: 'failed' }] } }
    const m = modeloPestana(soloLoSuyo(r), HOY)!
    expect(m.antes).toBe('Antes de noviembre, sin confirmar: 60,50 €. No suma en «Debe» y no se reclama.')
    expect((soloLoSuyo(r).clientes as Record<string, unknown>).motor_bd).toEqual([])
    // Con el motor, un cobro fallido del historial no sale como pendiente.
    expect(pendientesDe({ ...m, cobros: [{ fecha: '4 sept', importe: '60,50 €', estado: 'Devuelto', tono: 'mal' }] }, null).filter((x) => x.etiqueta === 'Cobros' && x.tono === 'mal' && x.texto.startsWith('Recibo'))).toEqual([])
    // Y el motor se pregunta solo a las empresas que cobran.
    expect(readFileSync('supabase/functions/conta-bitrix-pestana/index.ts', 'utf8')).toContain('Array.isArray(cl.cuotas_gc)')
  })
  it('Bitrix24 tiene que devolver, a quien mira, la ficha que pide', () => {
    expect(veLaFicha({ result: { ID: '123' } }, '123')).toBe(true)
    for (const no of [null, { error: 'ACCESS_DENIED' }, { result: null }, { result: {} }, { result: { ID: '124' } }]) expect(veLaFicha(no, '123')).toBe(false)
    const index = readFileSync('supabase/functions/conta-bitrix-pestana/index.ts', 'utf8')
    expect(index.slice(index.indexOf('async function quienMira('), index.indexOf('async function bloqueado('))).toContain('veLaFicha(ficha, id)')
  })
  it('sin cliente, no sale ninguna ficha de nadie', () => {
    const r = soloLoSuyo(conAjeno(respuesta({ cliente: '' }))).clientes as Record<string, unknown[]>
    expect([r.clientes, r.asignaciones, r.cargos]).toEqual([[], [], []])
  })
  it('la pestaña pinta lo mismo con la respuesta recortada que con la entera', () => {
    for (const r of [respuesta(), respuesta({ cliente: '2', cliente_nombre: 'Cliente Dos' }), conNiveles()]) {
      expect(modeloPestana(soloLoSuyo(r), HOY)).toEqual(modeloPestana(r, HOY))
    }
    const alta = { accion: 'alta', servicio: 'lab', nombre: 'Persona Prueba', desde: '2026-12-01' } as const
    expect(reciboPrevisto(soloLoSuyo(respuesta()), HOY, Q, alta)).toEqual(reciboPrevisto(respuesta(), HOY, Q, alta))
  })
  it('la lectura de la función pasa por el recorte, y es la única que lee lo de la pestaña', () => {
    const index = readFileSync('supabase/functions/conta-bitrix-pestana/index.ts', 'utf8')
    const lectura = index.slice(index.indexOf('async function lectura('), index.indexOf('async function leer('))
    expect(lectura).toContain('soloLoSuyo(')
    expect(index.match(/conta_bitrix_pestana_leer(_portal)?'/g)).toHaveLength(2)
    expect(lectura.match(/conta_bitrix_pestana_leer(_portal)?'/g)).toHaveLength(2)
  })
})
