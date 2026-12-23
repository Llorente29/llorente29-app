// tests/unit/modules/conta/crm/embudos/modelo.test.ts · EMB1 · La pantalla «Embudos»: las cuentas comunes. Datos inventados.
import { describe, expect, it } from 'vitest'
import { columnas as columnasCons, PASOS, type Constitucion } from '@/modules/conta/crm/constituciones/modelo'
import { columnas as columnasCob, type PasoCobro, type TarjetaCobro } from '@/modules/conta/crm/cobros/modelo'
import { comparar, cuenta, deCobros, deConstituciones, enLista, esEmbudo, filtrar, fraseDeMover, loQueFalta, NADIE, siguientePaso, SIN_FILTRO, tiempoAqui, todas } from '@/modules/conta/crm/embudos/modelo'

const AHORA = new Date('2026-12-23T10:00:00Z')
const hace = (d: number) => new Date(AHORA.getTime() - d * 86_400_000).toISOString()
const pasos = PASOS.map((p, i) => ({ id: p.clave, embudo_id: 'e', clave: p.clave, nombre: p.nombre, orden: (i + 1) * 10, color: p.color, dias_max: p.dias_max ?? null, cierre: p.cierre ?? null }))
const c = (id: string, paso: string, dias: number, x: Partial<Constitucion> = {}): Constitucion => ({
  id, titulo: `Constitución de ${id}`, paso_id: paso, paso_desde: hace(dias), creado_at: hace(30), actualizado_at: hace(0), responsable_id: 'u1', party_id: null, telefono: null, correo: null, datos: {}, ...x })
const cons = deConstituciones(columnasCons(pasos, [
  c('Panadería Inventada SL', 'datos', 2, { datos: { hechos: ['dni', 'nombres'] } }), c('Talleres Supuestos SL', 'datos', 9, { responsable_id: null }),
  c('Muebles de Mentira SL', 'entrega', 0, { datos: { hechos: ['correo', 'cobrada'] } }), c('Bar de Mentira SL', 'terminada', 40),
], AHORA), [], AHORA)
const tarjeta = (nombre: string) => todas(cons).find((t) => t.nombre.startsWith(nombre))!

const tarea = (registro_id: string, titulo: string, vence_at: string | null) => ({ registro_id, titulo, responsable_id: 'u2', vence_at })
const pc = (clave: string, orden: number, cierre: PasoCobro['cierre'], dias_max: number | null): PasoCobro => ({ id: clave, clave, nombre: clave, orden, color: null, dias_max, cierre })
const n = (id: string, paso: string, dias: number, importe: number, motivo?: string): TarjetaCobro => ({
  id, titulo: `NC-${id} · Cliente ${id}`, importe, paso_id: paso, paso_desde: hace(dias), responsable_id: null, party_id: null, datos: { numero: `NC-${id}`, mes: '2026-12', cargo_el: '2026-12-28', motivo } })
const cobros = deCobros(columnasCob([pc('por_cargar', 10, null, null), pc('cobrado', 30, 'ganado', null), pc('devuelto', 40, null, 3)],
  [n('1', 'por_cargar', 1, 53), n('2', 'cobrado', 5, 20.5), n('3', 'devuelto', 6, 10, 'Sin fondos')], [tarea('3', 'Llamar', '2026-12-24T17:00:00Z')], AHORA), AHORA)

describe('EMB1 · una misma tarjeta para los dos embudos', () => {
  it('de una constitución: sus puntos, lo primero que falta y si está parada', () => {
    const t = tarjeta('Panadería')
    expect(t.puntos).toHaveLength(6)
    expect(loQueFalta(t)).toMatch(/^Domicilio y actividades/)
    expect(t.parada).toBe(false)
    expect(tiempoAqui(t)).toBe('2 días aquí')
    expect(tiempoAqui(tarjeta('Talleres'))).toBe('Parada 9 días')
    expect(loQueFalta(tarjeta('Muebles'))).toBeNull()
    expect(tiempoAqui(tarjeta('Muebles'))).toBe('Entró hoy')
  })
  it('de una nota: cliente, importe, cuándo se carga o por qué se devolvió, y su tarea', () => {
    expect(todas(cobros)).toEqual([
      expect.objectContaining({ nombre: 'Cliente 1', importe: '53,00 €', apoyo: 'NC-1 · se carga el 28/12', tarea: null }),
      expect.objectContaining({ nombre: 'Cliente 3', apoyo: 'NC-3 · Sin fondos', parada: true, tarea: { titulo: 'Llamar', responsableId: 'u2', vence: '2026-12-24T17:00:00Z', plazo: 'semana' } }),
      expect.objectContaining({ nombre: 'Cliente 2', importe: '20,50 €' }),
    ])
  })
  it('lo que cierra va al final aunque la base lo tenga en medio', () => {
    expect(cobros.map((x) => x.paso.clave)).toEqual(['por_cargar', 'devuelto', 'cobrado'])
    expect(cons.at(-2)!.paso.clave).toBe('terminada')
  })
})

describe('EMB1 · mover', () => {
  it('el siguiente es el que toca; tras la entrega, terminada; nunca cancelada', () => {
    expect(siguientePaso(pasos, tarjeta('Panadería').paso)?.clave).toBe('nombre')
    expect(siguientePaso(pasos, tarjeta('Muebles').paso)?.clave).toBe('terminada')
    expect(siguientePaso(pasos, tarjeta('Bar').paso)).toBeNull()
  })
  it('dice cuántos puntos quedaban solo si avanza', () => {
    const [datos, nombre] = pasos
    expect(fraseDeMover(tarjeta('Panadería'), nombre)).toBe('Panadería Inventada SL está ahora en «Nombre». Quedan 4 puntos sin marcar en «Datos y provisión».')
    expect(fraseDeMover(tarjeta('Muebles'), datos)).toBe('Muebles de Mentira SL está ahora en «Datos y provisión».')
    expect(fraseDeMover(tarjeta('Panadería'), pasos.at(-1)!)).toBe('Panadería Inventada SL está ahora en «Cancelada».')
  })
})

describe('EMB1 · buscar, contar y ordenar', () => {
  it('busca sin acentos por nombre o número de nota, por persona y solo paradas', () => {
    const ids = (f: Partial<typeof SIN_FILTRO>, cols = cons) => todas(filtrar(cols, { ...SIN_FILTRO, ...f })).map((t) => t.nombre)
    expect(ids({ texto: 'panaderia' })).toEqual(['Panadería Inventada SL'])
    expect(ids({ texto: 'nc-3' }, cobros)).toEqual(['Cliente 3'])
    expect(ids({ persona: NADIE })).toEqual(['Talleres Supuestos SL'])
    expect(ids({ paradas: true })).toEqual(['Talleres Supuestos SL'])
    expect(ids({})).toHaveLength(4)
    expect(filtrar(cons, { ...SIN_FILTRO, texto: 'x' })).toHaveLength(cons.length)
  })
  it('la pestaña cuenta lo vivo y lo parado; lo cerrado no', () => {
    expect(cuenta(cons)).toEqual({ vivas: 3, paradas: 1 })
    expect(cuenta(cobros)).toEqual({ vivas: 2, paradas: 1 })
  })
  it('en lista: lo parado, lo vivo por días y lo cerrado, sin perder ninguna (regla 7)', () => {
    expect(enLista(cons, 'tiempo').map((t) => t.nombre.split(' ')[0])).toEqual(['Talleres', 'Panadería', 'Muebles', 'Bar'])
  })
  it('la próxima tarea es la que antes vence, y sin haberlas leído no se dice que no haya', () => {
    const cols = columnasCons(pasos, [c('A', 'datos', 1), c('B', 'datos', 1)], AHORA)
    const [a, b] = todas(deConstituciones(cols, [tarea('A', 'Sin fecha', null), tarea('A', 'Luego', '2026-12-30T17:00:00Z'), tarea('A', 'Tarde', '2026-12-22T17:00:00Z')], AHORA))
    expect([a.tarea?.titulo, a.tarea?.plazo, b.tarea]).toEqual(['Tarde', 'vencidas', null])
    expect(todas(deConstituciones(cols, undefined, AHORA)).map((t) => t.tarea)).toEqual([undefined, undefined])
  })
  it('lo más urgente: tarea vencida, parada, tarea de hoy, sin tarea y el resto; lo cerrado, detrás', () => {
    const cols = deConstituciones(columnasCons(pasos, [c('Resto', 'datos', 3), c('Sin', 'datos', 1), c('Hoy', 'datos', 1), c('Parada', 'datos', 9), c('Vencida', 'datos', 0), c('Acabada', 'terminada', 99)], AHORA),
      [tarea('Resto', 'x', '2026-12-30T17:00:00Z'), tarea('Hoy', 'x', '2026-12-23T17:00:00Z'), tarea('Parada', 'x', '2026-12-30T17:00:00Z'), tarea('Vencida', 'x', '2026-12-22T17:00:00Z')], AHORA)
    expect(enLista(cols, 'urgente').map((t) => t.nombre)).toEqual(['Vencida', 'Parada', 'Hoy', 'Sin', 'Resto', 'Acabada'])
    expect(enLista(cols, 'nombre').map((t) => t.nombre)).toEqual(['Hoy', 'Parada', 'Resto', 'Sin', 'Vencida', 'Acabada'])
    expect(todas(cobros).sort(comparar('importe')).map((t) => t.nombre)).toEqual(['Cliente 1', 'Cliente 3', 'Cliente 2'])
  })
  it('solo conoce sus embudos', () => { expect([esEmbudo('cobros'), esEmbudo('otro'), esEmbudo(null)]).toEqual([true, false, false]) })
})
