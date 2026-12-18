// FD15 · Renta y Certificados y notificaciones en la ficha: los modelos (sin red ni pantalla) y los nombres entre comillas.
// Datos inventados (T11). Regla 40: funciones comprobadas contra supabase/migrations/20261218T2000_fd15_renta_ficha.sql y
// 20261211T2125_crt01_certificados.sql.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { anioDeHoy, ejercicioDeLaCampania, textoBotonRenta, lineaEstado, ordenarRenta, resumenRenta, textoResultado, type FilaRentaFicha } from '@/modules/conta/renta/ficha/modeloFicha'
import { filaApoderamiento, filaCertificado, filasEstado, resumenCyn, ultimasNotificaciones } from '@/modules/conta/certificados/ficha/modeloFicha'
import type { Apoderamiento, Certificado, FichaCliente } from '@/modules/conta/certificados/modelo'

const AHORA = new Date('2026-12-18T10:00:00Z')
const renta = (id: string, ejercicio: number, estado: string, o: Partial<FilaRentaFicha> = {}): FilaRentaFicha => ({
  declaracion_id: id, ejercicio, estado, modalidad: 'individual', resultado_cents: null, presentada_at: null, cambiado_at: '2026-12-01T10:00:00Z',
  titular_party_id: `p-${id}`, quien: `Persona ${id}`, papel: null, ...o,
})
const cert = (caduca_el: string, o: Partial<Certificado> = {}): Certificado => ({
  id: 'c1', party_id: 'p', tipo: 'representante_pj', titular_nombre: 'Titular Inventado', titular_nif: null, emisor: 'FNMT', emitido_el: null,
  caduca_el, donde: 'despacho', donde_detalle: null, nota: null, baja: null, quedan: 0, ...o,
})
const apo = (o: Partial<Apoderamiento>): Apoderamiento => ({ id: 'a1', party_id: 'p', organismo: 'aeat', para: 'notificaciones', codigo: null, estado: 'vigente', desde: null, hasta: null, pedido_at: null, ...o })
const ficha = (o: Partial<FichaCliente> = {}): FichaCliente => ({ certificados: [], apoderamientos: [], servicio: { vigilancia: false, emision: false }, notificaciones: [], ...o })

describe('FD15 · Renta', () => {
  it('regla 7: salen todas; lo que pide trabajo primero y lo acabado después', () => {
    const l = [renta('a', 2025, 'presentada'), renta('b', 2025, 'borrador'), renta('c', 2026, 'calculada'), renta('d', 2024, 'revisada')]
    expect(ordenarRenta(l).map((f) => f.declaracion_id)).toEqual(['c', 'b', 'a', 'd'])
    expect(ordenarRenta(l)).toHaveLength(4)
  })
  it('una fila por persona y ejercicio: la del titular antes que la de socios con el mismo ejercicio', () => {
    const l = [renta('s', 2025, 'borrador', { papel: 'socio', quien: 'Ana' }), renta('t', 2025, 'borrador', { quien: 'Zoe' })]
    expect(ordenarRenta(l).map((f) => f.declaracion_id)).toEqual(['t', 's'])
  })
  it('sin rentas: lo dice; con rentas: cuenta las que faltan por terminar', () => {
    expect(resumenRenta([])).toBe('Sin rentas hechas por el despacho')
    expect(resumenRenta([renta('a', 2025, 'borrador'), renta('b', 2025, 'presentada')])).toBe('2 declaraciones · 1 por terminar')
    expect(resumenRenta([renta('a', 2025, 'presentada')])).toBe('1 declaración · todas acabadas')
  })
  it('el botón: «Renta 2025 (campaña 2026)»; con declaración de ese ejercicio, «Abrir renta 2025» (el año es el de Madrid)', () => {
    expect(anioDeHoy(AHORA)).toBe(2026)
    expect(ejercicioDeLaCampania(AHORA)).toBe(2025)
    expect(ejercicioDeLaCampania(new Date('2026-12-31T23:30:00Z'))).toBe(2026)
    expect(textoBotonRenta([], AHORA)).toBe('Renta 2025 (campaña 2026)')
    expect(textoBotonRenta([renta('a', 2024, 'presentada')], AHORA)).toBe('Renta 2025 (campaña 2026)')
    expect(textoBotonRenta([renta('a', 2025, 'borrador')], AHORA)).toBe('Abrir renta 2025')
  })
  it('la línea del estado y el resultado, en hora de Madrid y euros', () => {
    expect(lineaEstado(renta('a', 2025, 'presentada', { presentada_at: '2026-04-03T22:30:00Z' }))).toBe('Presentada el 04/04/2026')
    expect(lineaEstado(renta('a', 2025, 'borrador'))).toBe('Faltan datos')
    expect(textoResultado(null)).toBe('—')
    expect(textoResultado(-12345)).toMatch(/^A devolver 123,45/)
    expect(textoResultado(5000)).toMatch(/^A pagar 50,00/)
  })
})

describe('FD15 · Certificados y notificaciones', () => {
  it('caducado en rojo, a menos de 30 días en ámbar, el resto verde; sin certificado, «Sin dato»', () => {
    expect(filaCertificado(cert('2026-12-01'), AHORA)).toMatchObject({ estado: 'Caducado', tono: 'rojo', urgente: true, dato: 'Caducó el 01/12/2026' })
    expect(filaCertificado(cert('2027-01-10'), AHORA)).toMatchObject({ estado: 'Caduca en 23 días', tono: 'ambar', urgente: false })
    expect(filaCertificado(cert('2028-03-03'), AHORA)).toMatchObject({ estado: 'Vigente', tono: 'verde', dato: 'Caduca el 03/03/2028' })
    expect(filaCertificado(null, AHORA)).toMatchObject({ estado: 'Sin dato', tono: 'gris' })
  })
  it('el certificado dado de baja no cuenta; entre los vigentes, el que caduca antes', () => {
    const f = ficha({ certificados: [cert('2026-12-01', { id: 'viejo', baja: 'renovado' }), cert('2028-01-01', { id: 'b' }), cert('2027-06-01', { id: 'a' })] })
    expect(filasEstado(f, AHORA)[0].dato).toBe('Caduca el 01/06/2027')
  })
  it('apoderamiento: vigente, pedido, caducado o sin dato; nunca desaparece la fila', () => {
    expect(filaApoderamiento([apo({ hasta: '2027-12-31' })], AHORA)).toMatchObject({ estado: 'Vigente', tono: 'verde' })
    expect(filaApoderamiento([apo({ estado: 'pedido', pedido_at: '2026-12-10T09:00:00Z' })], AHORA)).toMatchObject({ estado: 'Pedido, sin firmar', tono: 'ambar', dato: 'Pedido el 10/12/2026' })
    expect(filaApoderamiento([apo({ hasta: '2026-06-30' })], AHORA)).toMatchObject({ estado: 'Caducado', tono: 'rojo', urgente: true })
    expect(filaApoderamiento([], AHORA)).toMatchObject({ estado: 'Sin dato', tono: 'gris' })
  })
  it('siempre tres filas, también sin ningún dato', () => {
    expect(filasEstado(ficha(), AHORA).map((f) => f.id)).toEqual(['certificado', 'vigilancia', 'apoderamiento'])
  })
  it('el resumen: «1 caducado» en rojo arriba; sin urgencias, lo que no tiene dato', () => {
    expect(resumenCyn(filasEstado(ficha({ certificados: [cert('2026-12-01')], servicio: { vigilancia: true, emision: false } }), AHORA), 0)).toEqual({ texto: '1 caducado', rojo: true })
    expect(resumenCyn(filasEstado(ficha(), AHORA), 0)).toEqual({ texto: '2 sin dato', rojo: false })
  })
  it('últimas 5 notificaciones, con plazo, y las sin abrir cuentan aparte', () => {
    const n = (i: number, estado_ver: string, o: object = {}) => ({ id: `n${i}`, party_id: 'p', organismo: 'aeat', via: 'dehu', tipo: 'requerimiento', asunto: `Asunto ${i}`, referencia: null,
      puesta_at: `2026-12-${String(i).padStart(2, '0')}T08:00:00Z`, abrir_hasta: '2026-12-28T00:00:00Z', abierta_at: null, plazo_hasta: null, responsable_id: null, tarea_id: null, origen: 'manual' as const, estado: estado_ver, estado_ver: estado_ver as never, ...o })
    const r = ultimasNotificaciones(ficha({ notificaciones: [n(1, 'contestada'), n(2, 'abierta', { plazo_hasta: '2026-12-10' }), n(3, 'sin_abrir'), n(4, 'archivada'), n(5, 'contestada'), n(6, 'caducada'), n(7, 'contestada')] }), AHORA)
    expect(r.filas.map((x) => x.id)).toEqual(['n7', 'n6', 'n5', 'n4', 'n3'])
    expect(r.total).toBe(7)
    expect(r.sinAbrir).toBe(1)
    expect(r.filas[4].plazo).toBe('Abrir antes del 28/12/2026')
  })
})

describe('FD15 · regla 40: lo que va entre comillas existe', () => {
  const sql = readFileSync('supabase/migrations/20261218T2000_fd15_renta_ficha.sql', 'utf8')
  const cyn = readFileSync('supabase/migrations/20261211T2125_crt01_certificados.sql', 'utf8')
  it('conta_renta_ficha_cliente: la crea la 2000, solo lee, filtra por cuenta y es security invoker', () => {
    expect(sql).toMatch(/create or replace function public\.conta_renta_ficha_cliente\(p_cuenta uuid, p_party uuid\)/)
    expect(sql).toMatch(/security invoker/)
    expect(sql).not.toMatch(/\b(insert|update|delete|drop|alter)\b\s+(into|table|from|public)/i)
    expect(sql).toMatch(/d\.account_id = p_cuenta/)
    expect(readFileSync('src/modules/conta/renta/ficha/apiFicha.ts', 'utf8')).toContain("'conta_renta_ficha_cliente'")
  })
  it('conta_cyn_ficha(p_cuenta, p_party) existe', () => {
    expect(cyn).toMatch(/function public\.conta_cyn_ficha\(p_cuenta uuid, p_party uuid\)/)
    expect(readFileSync('src/modules/conta/certificados/api.ts', 'utf8')).toContain("'conta_cyn_ficha', { p_cuenta: cuenta, p_party: party }")
  })
  it('las secciones se registran con su módulo', () => {
    expect(readFileSync('src/modules/conta/renta/fichaCliente.ts', 'utf8')).toMatch(/id: 'renta'.*modulo: 'renta'/)
    expect(readFileSync('src/modules/conta/certificados/fichaCliente.ts', 'utf8')).toMatch(/id: 'certificados'.*modulo: 'despacho'/)
    const ind = readFileSync('src/modules/conta/crm/clientes/ficha/secciones/indice.ts', 'utf8')
    expect(ind).toContain("'@/modules/conta/renta/fichaCliente'")
    expect(ind).toContain("'@/modules/conta/certificados/fichaCliente'")
  })
})
