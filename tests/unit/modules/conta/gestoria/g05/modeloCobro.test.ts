// G05 · Tarea 4 · «Revisar el cobro» sin pintar (src/modules/conta/gestoria/g05/modeloCobro.ts):
// la lectura de la base, traducida a lo que pinta la maqueta. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { modeloCobro, type DatosCobro, type FilaRecibo } from '../../../../../../src/modules/conta/gestoria/g05/modeloCobro'

const E = { id: 'empresa-1', nombre: 'Gestoría Demo, S.L.' }
const fila = (id: string, cliente: string, cent: number, antes: number | null, extra: Partial<FilaRecibo> = {}): FilaRecibo => ({
  id, cliente_id: `c-${id}`, cliente, clave: `recibo:empresa-1:c-${id}:2026-12`, lineas: [], total_cent: cent, cobrar_cent: cent,
  anterior_cent: antes, cambios: antes === cent ? [] : [{ tipo: antes === null ? 'cliente_nuevo' : 'precio', asignacionId: null, texto: 'Cambia.' }],
  pide_clic: null, parado: [], decision: 'pendiente', estado: 'preparado', cargo_el: null, confirmado_el: null, factura: null, factura_id: null, ...extra,
})
const datos = (recibos: FilaRecibo[], iguales = false, enviado: string | null = null): DatosCobro => ({
  mes: { mes: '2026-12', sin_recibo: [{ cliente: 'Cliente de Baja', porque: 'De baja.', boton: 'Ver la ficha' }], iguales_aprobados: iguales,
    aviso_el: '2026-12-02', cargo_el: '2026-12-04', preparado_at: null, preparado_por_name: null, enviado_at: enviado, enviado_por_name: enviado ? 'Persona Prueba' : null },
  ajustes: { dia_aviso: 2, dia_cargo: 4 }, conexion: { entorno: 'pruebas' }, recibos,
})

describe('G05 · T4 · Revisar el cobro, sin pintar', () => {
  it('antes de enviar: los iguales, los que cambian y lo que falta, con los textos de la maqueta', () => {
    const m = modeloCobro(datos([fila('a', 'Cliente Igual', 6050, 6050), fila('b', 'Cliente Nuevo', 9680, null), fila('c', 'Cliente Parado', 4840, 4840, { parado: ['Sin mandato SEPA en GoCardless: no se le puede cobrar'] })]), E, '2026-12')
    expect(m.antetitulo).toBe('Cobro de diciembre · aviso al cliente el día 2 · cargo el día 4')
    expect(m.enviado).toBe(false)
    expect(m.revision.igual.map((x) => x.cliente)).toEqual(['Cliente Igual'])
    expect(m.revision.conCambios.map((x) => x.cliente)).toEqual(['Cliente Nuevo'])
    expect(m.revision.noEntran.map((x) => x.cliente)).toEqual(['Cliente Parado', 'Cliente de Baja'])
    expect(m.revision.falta).toBe('Falta: 1 cambio por revisar y aprobar el que no cambia.')
  })

  it('todo revisado; «Este mes no» queda aparte', () => {
    const m = modeloCobro(datos([fila('a', 'Cliente Igual', 6050, 6050), fila('b', 'Cliente Nuevo', 9680, null, { decision: 'aprobado' }), fila('d', 'Cliente Fuera', 3025, 2420, { decision: 'este_mes_no' })], true), E, '2026-12')
    expect(m.revision.falta).toBe('Todo revisado. Puedes enviarlo.')
    expect(m.revision.listos.texto).toBe('Listos para cobrar: 2 recibos · 157,30 €')
    expect(m.fueraDeEsteCobro.map((x) => x.cliente)).toEqual(['Cliente Fuera'])
    expect(m.cargoEl).toBe('2026-12-04')
  })

  it('después de enviar: cómo va cada recibo, con su factura; las cuatro cifras', () => {
    const m = modeloCobro(datos([
      fila('a', 'Cliente Cobrado', 6050, 6050, { decision: 'aprobado', estado: 'facturado', confirmado_el: '2026-12-04', factura: '2026/1/141' }),
      fila('b', 'Cliente Devuelto', 9680, null, { decision: 'aprobado', estado: 'devuelto' }),
      fila('c', 'Cliente En Banco', 4840, 4840, { decision: 'aprobado', estado: 'en_el_banco' }),
    ], true, '2026-12-01T09:42:00Z'), E, '2026-12')
    expect(m.enviado).toBe(true)
    expect(m.enviadoTexto).toBe('Enviado el 1 de diciembre a las 10:42 por Persona Prueba · cargo el día 4')
    expect(m.seguimiento).toEqual([
      { id: 'a', cliente: 'Cliente Cobrado', importe: '60,50 €', estado: 'Facturado', detalle: '4 de diciembre', tono: 'bien', factura: '2026/1/141', nota: '—', volverACobrar: false },
      { id: 'b', cliente: 'Cliente Devuelto', importe: '96,80 €', estado: 'Devuelto', detalle: 'No se ha podido cobrar', tono: 'mal', factura: 'Sin factura · pasa a «Te deben»', nota: '—', volverACobrar: false },
      { id: 'c', cliente: 'Cliente En Banco', importe: '48,40 €', estado: 'En el banco', detalle: 'Su banco aún no ha respondido', tono: 'aviso', factura: 'Cuando se cobre', nota: '—', volverACobrar: false },
    ])
    expect(m.cifras.map((c) => `${c.titulo} ${c.valor} ${c.detalle}`)).toEqual(['Cobrados 1 60,50 €', 'Facturas 1 con Verifactu', 'En el banco 1 48,40 €', 'Devueltos 1 96,80 €'])
    expect(m.pasosHechos).toBe(2)
  })

  it('sin nada preparado, vacío; con una conexión real, solo pruebas', () => {
    expect(modeloCobro({ mes: null, ajustes: null, conexion: { entorno: 'real' }, recibos: [] }, E, '2026-12')).toMatchObject({ vacio: true, soloPruebas: true })
  })

  describe('EP1 · enviar por partes', () => {
    const nota = (i: string, cent: number, x: Partial<FilaRecibo> = {}) => fila(i, `Cliente ${i}`, cent, cent, { decision: 'aprobado', numero: `NC-2026-0000${i}`, ...x })
    const suma = (m: ReturnType<typeof modeloCobro>) => { expect(m.reparto.partes.reduce((t, x) => t + x.cent, 0)).toBe(m.reparto.cent); expect(m.reparto.partes.reduce((t, x) => t + x.n, 0)).toBe(m.reparto.n) }
    const partes = (m: ReturnType<typeof modeloCobro>) => { suma(m); return m.reparto.partes.map((x) => `${x.n} ${x.texto} ${x.cent}`) }
    const porMandar = (m: ReturnType<typeof modeloCobro>) => m.notas.emitidas.filter((x) => x.porEnviar).map((x) => x.id)

    it('1 de 3 enviado: se ven el enviado y los otros dos, que se pueden enviar', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'enviado' }), nota('2', 8480), nota('3', 2120)], true, '2026-12-01T09:42:00Z'), E, '2026-12')
      expect([m.enviado, m.algunoEnviado, m.pasosHechos]).toEqual([false, true, 1])
      expect(m.enviadoTexto).toMatch(/^Primer envío el 1 de diciembre a las 10:42/)
      expect(m.seguimiento.map((x) => x.id)).toEqual(['1'])
      expect(m.revision.igual.map((x) => x.cliente).sort()).toEqual(['Cliente 2', 'Cliente 3'])
      expect(porMandar(m)).toEqual(['2', '3'])
      expect(partes(m)).toEqual(['1 enviado 5300', '2 por enviar 10600'])
      expect(m.reparto).toMatchObject({ n: 3, cent: 15900 })
      expect([...m.clientesEnviados]).toEqual(['c-1'])
    })
    it('los 3 enviados: solo el seguimiento', () => {
      const m = modeloCobro(datos(['1', '2', '3'].map((i) => nota(i, 5300, { estado: 'en_el_banco' })), true), E, '2026-12')
      expect([m.enviado, m.revision.igual.length, porMandar(m).length]).toEqual([true, 0, 0])
      expect(partes(m)).toEqual(['3 enviados 15900'])
    })
    it('1 anulada y 2 por enviar: no cuenta como enviado ni se suma', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'cancelado', decision: 'este_mes_no', anulada_motivo: 'Baja' }), nota('2', 8480), nota('3', 2120)], true), E, '2026-12')
      expect([m.enviado, m.algunoEnviado, m.fueraDeEsteCobro.length]).toEqual([false, false, 0])
      expect(partes(m)).toEqual(['2 por enviar 10600'])
    })
    it('1 enviado y 1 parado: el parado sigue a la vista, sin poder enviarse hasta arreglarlo', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'enviado' }), nota('2', 8480, { parado: ['Sin mandato'] })], true), E, '2026-12')
      expect(m.enviado).toBe(false)
      expect(m.revision.noEntran.map((x) => x.cliente)).toContain('Cliente 2')
      expect(porMandar(m)).toEqual([])
      expect(partes(m)).toEqual(['1 enviado 5300', '1 parado 8480'])
    })
    it('1 cancelado en GoCardless y 2 por enviar: siguen los 2, y el cancelado se dice', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'cancelado' }), nota('2', 8480), nota('3', 2120)], true), E, '2026-12')
      expect([m.enviado, porMandar(m)]).toEqual([false, ['2', '3']])
      expect(partes(m)).toEqual(['2 por enviar 10600', '1 cancelado en GoCardless 5300'])
      expect(m.cifras.map((c) => c.titulo)).toContain('Cancelados')
      expect(m.seguimiento.map((s) => [s.id, s.volverACobrar])).toEqual([['1', true]])
    })
    it('CAN1 · «Volver a cobrar» sale solo en el cancelado con su nota; al volver, esa nota está otra vez por enviar', () => {
      const con = (o: Partial<FilaRecibo>) => modeloCobro(datos([nota('1', 5300, o), nota('2', 8480, { estado: 'enviado' })], true), E, '2026-12')
      const sale = (o: Partial<FilaRecibo>) => con(o).seguimiento.find((s) => s.id === '1')?.volverACobrar ?? null
      for (const estado of ['enviado', 'en_el_banco', 'cobrado', 'facturado', 'devuelto', 'retrocedido'] as const) expect(sale({ estado })).toBe(false)
      expect([sale({ estado: 'cancelado' }), sale({ estado: 'cancelado', numero: null }), sale({ estado: 'cancelado', anulada_motivo: 'Baja' })]).toEqual([true, false, null])
      expect([sale({ estado: 'preparado' }), porMandar(con({ estado: 'preparado' }))]).toEqual([null, ['1']])
      expect(partes(con({ estado: 'preparado' }))).toEqual(['1 enviado 8480', '1 por enviar 5300'])
    })
    it('uno con la cuota repetida cuenta como parado, no como por enviar', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'enviado' }), nota('2', 8480), nota('3', 2120)], true), E, '2026-12', new Set([nota('3', 2120).clave]))
      expect([m.enviado, porMandar(m)]).toEqual([false, ['2']])
      expect(partes(m)).toEqual(['1 enviado 5300', '1 por enviar 8480', '1 parado 2120'])
    })
    it('lo dejado fuera no se suma: va aparte, y se puede volver a incluir', () => {
      const m = modeloCobro(datos([nota('1', 5300, { estado: 'cobrado' }), fila('2', 'Cliente 2', 3025, 3025, { decision: 'este_mes_no' })], true), E, '2026-12')
      expect(m.enviado).toBe(true)
      expect(partes(m)).toEqual(['1 enviado 5300'])
      expect(m.reparto.fuera).toEqual({ n: 1, cent: 3025 })
      expect(m.fueraDeEsteCobro.map((x) => x.cliente)).toEqual(['Cliente 2'])
    })
  })
})
