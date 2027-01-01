// NOT5 · Las hojas para clientes y los pasos de una carta: solo se dice lo que consta. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { incompletas, pasoInicial, pedirAlCliente, queFalta, sede } from '@/modules/conta/notificaciones/carta/pasos'
import { cuotasDe, clientesDelAnio, informeDe, planDelMes, radiografia, titularRadiografia } from '@/modules/conta/notificaciones/servicio/modelo'
import { COMPROBACIONES, type Simulacro } from '@/modules/conta/prevenir/comprobaciones'
import type { Respuesta } from '@/modules/conta/notificaciones/respuesta/modelo'
import type { Notificacion } from '@/modules/conta/notificaciones/modelo'

type C = Parameters<typeof informeDe>[0][number]
const carta = (id: string, m: Partial<C> = {}): C => ({ id, party_id: 'p1', cliente: 'Bar Ficticio SL', organismo: 'Agencia Tributaria', asunto: `Carta ${id}`, puesta_at: '2026-03-02T09:00:00Z', estado: 'contestada', plazo_hasta: '2026-03-20', contestada_at: '2026-03-14T10:00:00Z', ...m })

describe('El informe del año', () => {
  it('con todo contestado a tiempo, dice que no se pasó ninguna', () => {
    const i = informeDe([carta('1'), carta('2', { party_id: 'otro' }), carta('3', { puesta_at: '2025-12-30T09:00:00Z' })], 'p1', 2026)
    expect(i).toMatchObject({ cartas: 1, contestadas: 1, dudosas: [], titular: 'En 2026 no se te ha pasado ninguna carta.' })
    expect(i.hitos).toEqual([{ id: '1', mes: 'Marzo', asunto: 'Carta 1', texto: 'Agencia Tributaria. Contestada el 14/03/2026, 6 días antes de que acabara el plazo.' }])
  })
  it('una tardía, una archivada con plazo o una pendiente quitan esa frase, y al despacho se le dice por qué', () => {
    const tarde = informeDe([carta('1', { contestada_at: '2026-03-21T10:00:00Z' })], 'p1', 2026)
    expect(tarde.titular).toBe('En 2026 hemos contestado todas tus cartas oficiales.'); expect(tarde.dudosas).toHaveLength(1)
    expect(tarde.hitos[0].texto).toBe('Agencia Tributaria. Contestada el 21/03/2026.')
    expect(informeDe([carta('1'), carta('2', { estado: 'archivada', contestada_at: null })], 'p1', 2026)).toMatchObject({ titular: 'En 2026 hemos contestado 1 de tus 2 cartas oficiales.', dudosas: [{ id: '2' }] })
    expect(informeDe([carta('1'), carta('2', { estado: 'abierta', contestada_at: null })], 'p1', 2026).titular).toBe('En 2026 hemos contestado 1 de tus 2 cartas oficiales.')
    expect(informeDe([carta('1'), carta('2', { estado: 'archivada', plazo_hasta: null, contestada_at: null })], 'p1', 2026).titular).toBe('En 2026 no se te ha pasado ninguna carta.')
  })
  it('el año y el día son los de Madrid', () => {
    expect(clientesDelAnio([carta('1', { puesta_at: '2026-12-31T23:30:00Z' })], 2026)).toEqual([])
    expect(informeDe([carta('1', { contestada_at: '2026-03-20T22:30:00Z' })], 'p1', 2026).dudosas).toEqual([])
  })
  it('las cuotas pagadas son las vistas en el banco', () => {
    const c = { contrato: 'c', nombre: 'n', empresa: 'e', cliente: 'x', nif: null, party_id: 'p1', importe: 1, saldo: null, saldo_el: null, antes: 0, mirado: true }
    expect(cuotasDe([{ ...c, fecha: '2026-02-05', cargo: '2026-02-05' }, { ...c, fecha: '2026-03-05', cargo: null }, { ...c, fecha: '2027-01-05', cargo: null }], 'p1', 2026)).toEqual({ total: 2, pagadas: 1 })
  })
})

describe('La radiografía', () => {
  const s = (huecos: Simulacro['huecos']): Simulacro => ({ party_id: 'p1', cliente: 'Autoescuela Ficticia SL', nif: null, con_libros: true, responsable_id: null, responsable: null, hecho_at: '2026-12-30T10:00:00Z', fallo: null, huecos, notas: {} })
  const todo = (n: number | null) => Object.fromEntries(COMPROBACIONES.map((c) => [c.clave, { n }])), eur = (n: number) => `${n} €`
  it('lo grave es «por arreglar», lo leve «por mirar» y lo que no se miró nunca es «bien»', () => {
    const x = s({ ...todo(0), representacion: { n: 1 }, banco_sin_explicar: { n: 14 }, nominas_sin_pdf: { n: null }, contratos_vencidos: { n: null } }), r = radiografia(x, eur)
    expect(r.map((a) => a.luz)).toEqual(['arreglar', 'bien', 'bien', 'mirar', 'sin'])
    expect(r[0].textos).toEqual(['Nadie del despacho puede contestar por ti todavía.'])
    expect(titularRadiografia(r, x)).toBe('Si hoy te llamara un inspector, hay 1 cosa que arreglar antes.')
    expect(planDelMes(x)).toHaveLength(2)
  })
  it('sin huecos presume solo de lo mirado', () => {
    const bien = s(todo(0)), parte = s({ ...todo(0), modelos: { n: null } }), nada = s(todo(null))
    expect(titularRadiografia(radiografia(bien, eur), bien)).toBe('Si hoy te llamara un inspector, estás en orden.')
    expect(radiografia(parte, eur)[1].textos).toEqual(['Bien en lo que se ha podido mirar. Falta información para lo demás.'])
    expect(titularRadiografia(radiografia(nada, eur), nada)).toBe('Todavía no se ha podido mirar nada.')
  })
  it('cada comprobación tiene su acción', () => { for (const c of COMPROBACIONES) expect(planDelMes(s({ [c.clave]: { n: 1 } }))[0], c.clave).not.toBe(c.titulo) })
})

describe('Los pasos de una carta', () => {
  const r = (m: object = {}) => ({ lectura: null, respuesta: { estado: 'lista', borrador: 'x', faltan: ['La factura F-9', 'El contrato'], fallo: null, hecha_at: null, editado_at: null, editado_por: null }, expediente: { empresa: null, pedidas: [{ numero: 'F-9', nif: null, nombre: null, fecha: null, importe: null, sentido: null, esta: false, documento: false, cuota_libro: null }] }, ...m }) as unknown as Respuesta
  const n = (m: Partial<Notificacion> = {}) => ({ estado: 'abierta', party_id: 'p', ...m }) as Notificacion
  it('se abre en el que toca', () => {
    expect(pasoInicial(n({ party_id: null }), undefined)).toBe(1); expect(pasoInicial(n({ estado: 'por_revisar' }), undefined)).toBe(1)
    expect(pasoInicial(n(), r())).toBe(2); expect(pasoInicial(n({ estado: 'contestada' }), r())).toBe(6)
    const x = r(); x.respuesta!.editado_at = '2026-12-30T10:00:00Z'; expect(pasoInicial(n(), x)).toBe(4)
  })
  it('una factura que falta no sale dos veces, y el mensaje las lleva todas', () => {
    expect(incompletas(r())).toHaveLength(1); const f = queFalta(r()); expect(f).toHaveLength(2); expect(f[1]).toBe('El contrato')
    const m = pedirAlCliente({ organismo: 'Agencia Tributaria', plazo_hasta: '2027-01-06' }, f); for (const x of f) expect(m).toContain(x); expect(m).toContain('06/01/2027')
  })
  it('solo enlaza sedes conocidas', () => { expect(sede('Agencia Tributaria')?.enlace).toBe('https://sede.agenciatributaria.gob.es'); expect(sede('Agencia Tributaria de Cataluña')).toBeNull(); expect(sede('Ayuntamiento Inventado')).toBeNull() })
})
