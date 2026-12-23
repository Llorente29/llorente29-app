// tests/unit/modules/conta/crm/parteClientes.test.ts
//
// ALM1 · El parte de clientes de Alma. Datos inventados.
import { describe, expect, it } from 'vitest'
import { correoDatos, datosQueFaltan, parteClientes, sinMarcar, tareaDeCallado, tareaDeFicha, type BaseClientes, type Incompleta } from '../../../../../src/modules/conta/crm/agentes/parteClientes'

const base = (x: Partial<BaseClientes> = {}): BaseClientes => ({ activos: 4, propuestas: [], sin_responsable: [], incompletas: [], callados: [], sin_contactos: 0, duplicados: [], en_marcha: 0, subiendo: [], ...x })
const inc = (id: string, x: Partial<Incompleta> = {}): Incompleta => ({ party_id: id, cliente: `Inventado ${id}`, para: 'u1', para_nombre: 'Ana', faltan: ['nif', 'direccion'], registro_id: 'r', correo: `${id}@ejemplo.test`, ...x })

describe('el parte de clientes de Alma (ALM1)', () => {
  it('a quien tiene correo se le escribe, y a quien no, se le llama', () => {
    const p = parteClientes(base({ incompletas: [inc('a'), inc('b', { registro_id: null, correo: null, faltan: ['correo'] })] }))
    expect([p.pedir.map((x) => x.party_id), p.llamar.map((x) => x.party_id)]).toEqual([['a'], ['b']])
  })
  it('quien aún se sube de ERP10 no entra en ningún lote, y se cuenta una vez', () => {
    const uno = { party_id: 'a', cliente: 'Inventado a' }, q = { ...uno, para: null, para_nombre: null }
    const p = parteClientes(base({ subiendo: ['a'], incompletas: [inc('a')], sin_responsable: [uno], propuestas: [{ ...q, id: 'x', area: 'general' }], callados: [{ ...q, ultimo: '2026-05-01' }] }))
    expect([p.pedir, p.llamar, p.sin_responsable, p.propuestas, p.callados]).toEqual([[], [], [], [], []]); expect(p.apartados).toEqual([uno])
  })
  it('solo salen marcados los veinte primeros', () => {
    expect(sinMarcar(Array.from({ length: 23 }, (_, i) => String(i)))).toEqual(['20', '21', '22']); expect(sinMarcar(['a'])).toEqual([])
  })
  it('el correo pide solo lo que falta', () => {
    expect(datosQueFaltan(['nif', 'telefono', 'direccion'])).toBe('NIF, teléfono y dirección fiscal')
    expect(correoDatos('Bar Inventado', ['nif'])).toEqual({ asunto: 'Nos falta un dato tuyo: NIF', texto: 'Hola, Bar Inventado:\n\nEstamos poniendo al día tu ficha y nos falta:\n\n· NIF\n\nPuedes contestar a este correo con ese dato.\n\nGracias.' })
    expect(correoDatos('Bar Inventado', ['nif', 'direccion']).asunto).toBe('Nos faltan 2 datos tuyos')
  })
  it('las tareas se reconocen por su título', () => {
    expect(tareaDeFicha(inc('a'), 'a@ejemplo.test')).toEqual({ titulo: 'Clientes · Completar la ficha: NIF y dirección fiscal', detalle: 'Se le ha escrito a a@ejemplo.test. Cuando conteste, apúntalo en su ficha; si no, llámale.' })
    expect(tareaDeCallado({ party_id: 'a', cliente: 'Bar Inventado', para: null, para_nombre: null, ultimo: '2026-05-01' })).toEqual({ titulo: 'Clientes · Hablar con Bar Inventado', detalle: 'El último contacto apuntado es del 01/05.' })
  })
})
