// Ficha única, paso 4 · «Buscar todo»: los clientes del despacho salen lo primero y abren su ficha central.
import { describe, expect, it } from 'vitest'
import { busquedas } from '@/modules/conta/services/buscadorService'
import { interpretar, NOMBRE_GRUPO, ORDEN_GRUPOS, ordenar, type Grupo } from '@/modules/conta/marco/nuevo/buscar'

describe('Buscar todo · clientes del despacho', () => {
  it('el grupo de clientes va el primero y se busca aun sin empresa abierta', () => {
    expect(ORDEN_GRUPOS[0]).toBe('cliente')
    expect(NOMBRE_GRUPO.cliente).toBe('Clientes del despacho')
    const sin = busquedas('cuenta', null, interpretar('garcia')).map((b) => b.tipo)
    expect(sin).toEqual(['cliente', 'tercero'])
    const con = busquedas('cuenta', 'empresa', interpretar('garcia')).map((b) => b.tipo)
    expect(con[0]).toBe('cliente')
  })
  it('ordenar pone los clientes antes que asientos y terceros', () => {
    const g = (tipo: Grupo['tipo']): Grupo => ({ tipo, nombre: tipo, resultados: [{ clave: tipo, tipo, titulo: tipo, ruta: null }] })
    expect(ordenar([g('tercero'), g('asiento'), g('cliente')]).map((x) => x.tipo)).toEqual(['cliente', 'asiento', 'tercero'])
  })
})
