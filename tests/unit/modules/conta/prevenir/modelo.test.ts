// SIM2 y SUB2 · El simulacro, las cartas parecidas y las subvenciones, con datos inventados (T11).
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMPROBACIONES, cuanto, comprobacion, estadoDe, faltan, pestanas, PREGUNTAS, reaparece, salen, situacion, tandas, textoParaCopiar, type Simulacro } from '@/modules/conta/prevenir/comprobaciones'
import { enComun, radar, tema, type Carta } from '@/modules/conta/prevenir/radar'
import * as subv from '@/modules/conta/prevenir/subvenciones'

const AHORA = new Date('2026-12-30T10:00:00Z')
const nota = (que: 'lo_tiene' | 'no_aplica', n: number | null) => ({ que, n, motivo: null, por: 'Ana Inventada', at: '2026-12-01T10:00:00Z' })
const s = (id: string, huecos: Simulacro['huecos'] = {}, mas: Partial<Simulacro> = {}): Simulacro => ({
  party_id: id, cliente: `Cliente ${id}`, nif: null, con_libros: true, responsable_id: null, responsable: null, hecho_at: '2026-12-29T02:00:00Z', fallo: null, huecos: { documentos: { n: 0 }, ...huecos }, notas: {}, ...mas })

describe('el simulacro', () => {
  it('sabe decir todo lo que cuenta la base, y nada que no cuente', () => {
    const sql = readFileSync('supabase/migrations/20261231T0010_ygm108_sim1_simulacro.sql', 'utf8')
    const mirar = sql.slice(sql.indexOf('function public._conta_cyn_simulacro_mirar'), sql.indexOf('function public._conta_cyn_simulacro_guardar'))
    const claves = new Set([...mirar.matchAll(/'([a-z0-9_]{6,40})', (?:v_sin|x\b|jsonb_build_object)/g)].map((m) => m[1]).filter((k) => k !== 'search_path'))
    expect([...claves].sort()).toEqual(COMPROBACIONES.map((c) => c.clave).sort())
    for (const c of [...COMPROBACIONES, ...PREGUNTAS]) expect(c.clave).toMatch(/^[a-z0-9_]{3,40}$/)
  })
  it('lo que no se ha podido mirar no está bien', () => {
    const x = s('a', { efectivo: { n: null }, numeracion: { n: 0 }, modelos: { n: 2 } })
    expect([estadoDe(x, 'efectivo'), estadoDe(x, 'numeracion'), estadoDe(x, 'modelos'), estadoDe(x, 'banco_sin_explicar')]).toEqual(['sin_mirar', 'bien', 'falta', 'sin_mirar'])
  })
  it('lo que dijo el despacho vale hasta que haya más', () => {
    const con = (n: number) => s('a', { modelos: { n } }, { notas: { modelos: nota('lo_tiene', 2) } })
    expect([estadoDe(con(2), 'modelos'), estadoDe(con(1), 'modelos'), estadoDe(con(3), 'modelos')]).toEqual(['lo_tiene', 'lo_tiene', 'falta'])
    expect(reaparece(con(3), 'modelos')).toBe(true); expect(reaparece(con(2), 'modelos')).toBe(false)
  })
  it('todos los clientes salen, y las pestañas suman', () => {
    const filas = [s('bien'), s('leve', { documentos: { n: 1 } }), s('grave', { modelos: { n: 1 }, documentos: { n: 1 } }), s('sin', {}, { hecho_at: null, huecos: {} })]
    expect(filas.map(situacion)).toEqual(['bien', 'leves', 'graves', 'sin'])
    const p = Object.fromEntries(pestanas(filas).map((x) => [x.id, x.n]))
    expect(p.todos).toBe(4); expect(p.graves + p.leves + p.bien + p.sin).toBe(4)
    expect(salen(filas, { pestana: 'todos', texto: '', quien: '', clave: '' }).map((x) => x.party_id)).toEqual(['grave', 'leve', 'bien', 'sin'])
    expect(salen(filas, { pestana: 'todos', texto: '', quien: '', clave: 'documentos' }).map((x) => x.party_id)).toEqual(['grave', 'leve'])
  })
  it('lo que falta, en palabras y para copiar', () => {
    const x = s('a', { recibidas_sin_pdf: { n: 3, de: 1200, eur: 42, ej: ['Proveedor Inventado · 1'] } }), eur = (n: number) => `${n} €`
    expect(cuanto(comprobacion('recibidas_sin_pdf')!, x.huecos.recibidas_sin_pdf, eur)).toBe(`3 de ${(1200).toLocaleString('es-ES')} facturas · 42 € de IVA`)
    const t = textoParaCopiar(x, eur)
    expect(t).toContain('Facturas recibidas sin el documento'); expect(t).toContain('Proveedor Inventado'); expect(t).toContain('Registro de la jornada')
    expect(faltan(x).map((c) => c.clave)).toEqual(['recibidas_sin_pdf'])
  })
  it('de 25 en 25', () => { expect(tandas(Array.from({ length: 51 }, (_, i) => i)).map((t) => t.length)).toEqual([25, 25, 1]) })
})

const c = (party: string | null, asunto: string, mas: Partial<Carta> = {}): Carta => ({ id: `${party}-${asunto}`, party_id: party, cliente: party, organismo: 'Agencia Tributaria', tipo: 'requerimiento', asunto, detalle: null, puesta_at: '2026-12-10T08:00:00Z', ...mas })
describe('las cartas parecidas', () => {
  it('de qué va, y nulo si no lo dice', () => {
    expect(tema(c('a', 'Requerimiento de operaciones con terceras personas'))).toBe('Operaciones con terceros (347)')
    expect(tema(c('a', 'Requerimiento IVA ejercicio 2025'))).toBe('IVA'); expect(tema(c('a', 'Notificación ejercicio 2022'))).toBeNull()
    expect(tema(c('a', 'Requerimiento n.º 303-2025'))).toBe('IVA'); expect(tema(c('a', 'Notificación electrónica'))).toBeNull(); expect(tema(c('a', 'Aviso', { detalle: 'Modelo 111' }))).toBe('Retenciones')
  })
  it('a dos clientes distintos, y qué comparten que los demás no', () => {
    const cartas = [c('a', 'Requerimiento de IVA'), c('b', 'Comprobación de IVA'), c('a', 'Otro requerimiento de IVA'), c('d', 'Requerimiento de IVA', { puesta_at: '2026-06-01T08:00:00Z' }), c(null, 'IVA'), c('a', 'Alta censal'), c('b', 'Aviso')]
    const falta = { recibidas_sin_pdf: { n: 4 }, documentos: { n: 1 } }, leve = { documentos: { n: 1 } }
    const r = radar(cartas, [s('a', falta), s('b', falta), s('d', falta), s('e', leve), s('f', leve), s('g', {}, { hecho_at: null, huecos: {} })], AHORA)
    expect(r).toMatchObject({ miradas: 5, sinTema: 1 }); expect(r.rachas).toHaveLength(1)
    expect(r.rachas[0].clientes.map((x) => x.party_id)).toEqual(['a', 'b'])
    // Los documentos les faltan a todos: no explica la carta.
    expect(r.rachas[0].comunes).toEqual([{ clave: 'recibidas_sin_pdf', tienen: 2 }]); expect(r.rachas[0].otros.map((o) => o.s.party_id)).toEqual(['d'])
  })
  it('con uno solo no hay nada en común', () => { expect(enComun([s('a', { modelos: { n: 1 } })], [])).toEqual([]) })
})

describe('las subvenciones', () => {
  const f = (numero: string, mas: Partial<subv.Fila> = {}): subv.Fila => ({ numero, titulo: `Ayuda ${numero}`, organo: null, administracion: null, situacion: 'abierta', recibida_el: null, inicio: null, fin: null, texto_inicio: null, texto_fin: null,
    presupuesto: null, tipo: null, finalidad: null, instrumentos: null, regiones: null, sectores: null, bases_url: null, sede_url: null, decision: null, nota: null, encajan: 1, mirar: 0, interesa_a: 0, ...mas })
  const filas = [f('1', { fin: '2027-02-01' }), f('2', { fin: '2027-01-02' }), f('3', { situacion: 'sin_fecha' }), f('4', { situacion: 'proxima', inicio: '2027-01-10' }), f('5', { decision: 'apartada' }), f('6', { interesa_a: 2, fin: '2027-01-02', encajan: 5 })]
  it('cada una en su pestaña, y todas en alguna', () => {
    expect(subv.salen(filas, 'abiertas', '').map((x) => x.numero)).toEqual(['6', '2', '1', '3']); expect(subv.salen(filas, 'interesan', '').map((x) => x.numero)).toEqual(['6'])
    const p = Object.fromEntries(subv.pestanas(filas).map((x) => [x.id, x.n])); expect(p.abiertas + p.proximas + p.apartadas).toBe(filas.length)
  })
  it('el plazo, en palabras, y sin fecha lo dice', () => {
    expect(subv.plazo(filas[1], AHORA)).toMatchObject({ texto: 'Quedan 3 días', prisa: 'falta' }); expect(subv.plazo(filas[3], AHORA).texto).toBe('Abre el 10/01/2027')
    expect(subv.plazo(f('x', { texto_fin: '20 días hábiles' }), AHORA)).toEqual({ texto: 'Mira el plazo', detalle: '20 días hábiles', prisa: 'nada' })
  })
  it('las dudas de la base tienen palabras', () => {
    const sql = readFileSync('supabase/migrations/20261231T0020_ygm108_sub1_subvenciones.sql', 'utf8')
    for (const k of [...Object.keys(subv.DUDAS), ...Object.keys(subv.AVISOS)]) expect(sql).toContain(`'${k}'`)
  })
  it('un enlace que no es de web no se enseña', () => { expect(subv.enlaceSeguro('javascript:alert(1)')).toBeNull(); expect(subv.enlaceSeguro('https://a.example/x')).toBe('https://a.example/x') })
})

it('nada de aquí manda ni avisa a nadie', () => {
  const dir = 'src/modules/conta/prevenir', todo = readdirSync(dir).map((x) => readFileSync(`${dir}/${x}`, 'utf8')).join('\n')
  expect(todo).not.toMatch(/functions\.invoke|mailto:|wa\.me|conta_crm_correo|enviarCorreo/)
  expect(todo).toContain('solo_sumied: true')
})
