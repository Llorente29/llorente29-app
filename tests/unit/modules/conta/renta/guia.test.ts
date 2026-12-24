// REN6 · La guía de Renta, sin red ni pantalla: potenciales y confirmados, qué toca con cada renta, el plan, lo que se sabe y los clientes. Datos inventados.
import { comunidadDe } from '@/modules/conta/renta/mesa/comunidades'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import type { CandidatoPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import { pestanaDe, salen, yaHay } from '@/modules/conta/renta/clientes/modelo'
import { campania, empezo, loPresentado, loQueToca, porCiento, reparto } from '@/modules/conta/renta/inicio/modelo'
import {
  clientesDe, conLoPropuesto, cuantos, loQueSabe, personalDe, planDe, quePedirle, seCompletaSola, siguienteDe, siguientesDe, type Conocido, type Mirado, type ParaGuiar, type Sabe,
} from '@/modules/conta/renta/mesa/guia'
import { columnas, type Candidato, type PersonaRenta, type RentaMesa } from '@/modules/conta/renta/mesa/modelo'
import { pasoAnterior } from '@/modules/conta/renta/mesa/pasos'

const paso = (id: string, clave: string, orden: number, cierre: PasoEmbudo['cierre'] = null): PasoEmbudo => ({ id, clave, nombre: clave, orden, dias_max: 10, cierre })
const PASOS = [paso('p1', 'por_pedir', 10), paso('p2', 'pedidos', 20), paso('p3', 'preparar', 30), paso('p4', 'aprobar', 40), paso('p5', 'presentar', 50), paso('p6', 'presentada', 60, 'ganado'), paso('p7', 'no_se_hace', 70, 'perdido')]
const AHORA = new Date('2027-01-20T10:00:00Z')
const renta = (n: number, paso_id: string, c: Partial<RentaMesa> = {}): RentaMesa => ({
  id: `d${n}`, estado: 'borrador', modalidad: 'individual', titular_party_id: `c${n}`, quien: `Persona Inventada ${n}`, conyuge: null, hijos: 0, mayores: 0, comunidad: null, registro_id: `r${n}`, paso_id,
  paso_desde: '2027-01-18T10:00:00Z', responsable_id: 'u1', datos: 0, resultado_cents: null, calculado_at: null, presentada_at: null, justificante: null, creado_at: '2027-01-01T10:00:00Z', ...c,
})
const cand = (n: number, c: Partial<Candidato> = {}): Candidato => ({ cliente: `c${n}`, nombre: `Persona Inventada ${n}`, nif: null, activo: true, solo_renta: false, renta_erp10: false, autonomo: false, socio: false, el_ano_antes: false, responsable_id: null, abierta: false, ...c })
const sabe = (n: number, c: Partial<Sabe> = {}): Sabe => ({ declaracion_id: `d${n}`, confirmada_at: null, nacimiento: null, nacimiento_ficha: null, provincia: null, codigo_postal: null, conyuges: [], sociedades: [], ano_antes: null, origenes: {}, apoderado: false, ...c })
const auto = (n: number, c: Partial<CandidatoPrerenta> = {}): CandidatoPrerenta => ({ cliente: `c${n}`, nombre: `Persona Inventada ${n}`, empresas: [`e${n}`], codigoPostal: null, provincia: null, activo: true, abierta: false, noSePuede: null, ...c })
const mirar = (c: Partial<Mirado> & { sabidos?: Sabe[] }): Mirado => {
  const rentas = c.rentas ?? []
  return { cols: columnas(PASOS, rentas, undefined, AHORA), rentas, sabe: new Map((c.sabidos ?? []).map((s) => [s.declaracion_id, s])), prerentas: new Map(), candidatos: [], conocidos: [], autonomos: [], ejercicio: 2026, ...c }
}

describe('REN6 · potencial o confirmado', () => {
  it('confirmado si se marcó o si ya se le han pedido los papeles; en el primer paso sin marcar, potencial; en «No la hacemos», no', () => {
    const cs = clientesDe(mirar({ rentas: [renta(1, 'p1'), renta(2, 'p1'), renta(3, 'p2'), renta(4, 'p6'), renta(5, 'p7')], sabidos: [sabe(2, { confirmada_at: '2027-01-02T00:00:00Z' })] }))
    expect(Object.fromEntries(cs.map((c) => [c.cliente, c.situacion]))).toEqual({ c1: 'potencial', c2: 'confirmado', c3: 'confirmado', c4: 'confirmado', c5: 'no' })
  })
  it('quien repite va delante y se dice por qué: por su factura o por la renta guardada; a quien no se le facturó este año, posible', () => {
    const conocidos: Conocido[] = [
      { cliente: 'c1', nombre: 'x', factura: 2026, anterior: null }, { cliente: 'c2', nombre: 'x', factura: null, anterior: { estado: 'presentada', modalidad: 'individual', resultado_cents: -100 } },
      { cliente: 'c3', nombre: 'x', factura: 2025, anterior: null }, { cliente: 'c9', nombre: 'Fuera de la lista', factura: 2026, anterior: null }, { cliente: null, nombre: 'Sin ficha', factura: 2026, anterior: null },
    ]
    const cs = clientesDe(mirar({ candidatos: [cand(1), cand(2), cand(3), cand(4, { autonomo: true }), cand(5), cand(6, { autonomo: true, activo: false })], conocidos }))
    const de = (id: string) => cs.find((c) => c.cliente === id)!
    expect(cs.map((c) => c.cliente).sort()).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c9'])
    expect([de('c1'), de('c2'), de('c3'), de('c4'), de('c5'), de('c6'), de('c9')].map((c) => c.fuerza)).toEqual(['casi_seguro', 'casi_seguro', 'posible', 'posible', 'lejano', 'lejano', 'casi_seguro'])
    expect(de('c1').porque).toContain('Se le facturó la renta en 2026')
    expect(de('c2').porque).toContain('La de 2025 la hicisteis aquí')
    expect(de('c3').porque).toContain('Se le facturó en 2025 y no en 2026')
    expect(yaHay(de('c2'), 2026)[0]).toBe('Renta de 2025: a devolver 1,00 €')
    expect(cuantos(cs)).toEqual({ confirmados: 0, casiSeguros: 3, posibles: 2, lejanos: 2, no: 0 })
  })
  it('regla 7: la renta abierta de quien no sale entre los candidatos también está, y nadie sale dos veces', () => {
    const cs = clientesDe(mirar({ rentas: [renta(1, 'p1'), renta(8, 'p1')], candidatos: [cand(1, { abierta: true }), cand(2)] }))
    expect(cs.map((c) => c.cliente).sort()).toEqual(['c1', 'c2', 'c8'])
  })
  it('la lista filtra por pestaña, por probabilidad y por texto sin tildes', () => {
    const cs = clientesDe(mirar({ candidatos: [cand(1, { nombre: 'Álvaro Supuesto', solo_renta: true }), cand(2)] }))
    expect(salen(cs, 'potencial', null, 'alvaro').map((c) => c.cliente)).toEqual(['c1'])
    expect(salen(cs, 'potencial', 'lejano', '').map((c) => c.cliente)).toEqual(['c2'])
    expect(salen(cs, 'confirmado', null, '')).toEqual([])
    expect([pestanaDe(null), pestanaDe('confirmados'), pestanaDe('no'), pestanaDe('x')]).toEqual(['potencial', 'confirmado', 'no', 'potencial'])
  })
})

describe('REN6 · lo personal', () => {
  it('la comunidad, por el código postal; las forales y lo que no se sabe, nada', () => {
    expect(['28010', '41001', '08001', '48001', '99999', ''].map((c) => comunidadDe(c, null))).toEqual(['madrid', 'andalucia', 'cataluna', null, null, null])
    expect([comunidadDe(null, 'Madrid'), comunidadDe(null, '8'), comunidadDe(null, 'Otra')]).toEqual(['madrid', 'cataluna', null])
  })
  it('propone lo que falta y nunca pisa lo apuntado', () => {
    const p = personalDe({ comunidad: null }, sabe(1, { nacimiento_ficha: '1980-05-31', codigo_postal: '28010' }))
    expect(p).toEqual({ faltan: ['nacimiento', 'comunidad'], propone: { nacimiento: '1980-05-31', comunidad: 'madrid' } })
    expect(seCompletaSola(p)).toBe(true)
    expect(seCompletaSola(personalDe({ comunidad: null }, sabe(1, { codigo_postal: '28010' })))).toBe(false)
    const yo: PersonaRenta = { papel: 'declarante', nombre: 'Ana', nacimiento: '1979-01-01', fallecimiento: '', discapacidad: null, comunidad: '' }
    expect(conLoPropuesto([yo, { ...yo, papel: 'conyuge', nacimiento: '' }], p.propone).map((x) => [x.nacimiento, x.comunidad])).toEqual([['1979-01-01', 'madrid'], ['', '']])
  })
  it('lo que sabe, con su origen; y qué pedirle según eso', () => {
    const s = sabe(1, { nacimiento_ficha: '1980-05-31', sociedades: [{ nombre: 'Ejemplo SL', papel: 'socio', porcentaje: 50 }], ano_antes: { estado: 'presentada', modalidad: 'conjunta', resultado_cents: -100, casas: 2 } })
    expect(loQueSabe({ comunidad: 'madrid' }, s, 2026, (c) => `${c}`).map((d) => `${d.que}: ${d.valor}`)).toEqual(['Nacimiento: 31/05/1980', expect.stringMatching(/^Vive en: .*Madrid/), 'Socio: Ejemplo SL (50 %)', 'Renta de 2025: Conjunta, -100', 'Casas: 2 declaradas'])
    expect(quePedirle(s, true, false)).not.toContain('La renta del año anterior')
    expect(quePedirle(null, false, true)).toEqual(expect.arrayContaining(['La renta del año anterior', 'Guardería y gastos de los hijos']))
  })
})

describe('REN6 · qué toca con cada renta', () => {
  const base: ParaGuiar = { paso: PASOS[0], dias: 2, situacion: 'confirmado', libros: false, pre: null, personal: { faltan: [], propone: { nacimiento: null, comunidad: null } }, empezada: false, empieza: '6 abr' }
  const accion = (c: Partial<ParaGuiar>) => { const s = siguienteDe({ ...base, ...c }); return s && [s.accion, s.titulo] }
  it('una cosa cada vez y en orden: calcular, confirmar, completar, mover', () => {
    expect(accion({ libros: true, situacion: 'potencial' })).toEqual(['calcular', 'Calcula su pre-renta'])
    expect(accion({ libros: true, pre: { resultado_cents: 1, vieja: true } })).toEqual(['calcular', 'Vuelve a calcular su pre-renta'])
    expect(accion({ situacion: 'potencial' })?.[0]).toBe('confirmar')
    expect(accion({ personal: { faltan: ['nacimiento'], propone: { nacimiento: null, comunidad: null } } })).toEqual(['completar', 'Falta su fecha de nacimiento'])
    expect(accion({})).toEqual(['mover', 'Pídele la documentación'])
  })
  it('antes de la campaña no se manda a hacer ni a presentar; una vez abierta, sí; cerrada, nada', () => {
    for (const p of [PASOS[2], PASOS[4]]) { expect(accion({ paso: p })?.[0]).toBe('esperar'); expect(accion({ paso: p, empezada: true })?.[0]).toBe('mover') }
    expect([accion({ paso: PASOS[5] }), accion({ paso: PASOS[6] })]).toEqual([null, null])
  })
  it('cada renta abierta tiene la suya, por el id de su tarjeta', () => {
    const m = mirar({ rentas: [renta(1, 'p1'), renta(2, 'p6')] })
    const s = siguientesDe({ clientes: clientesDe(m), rentas: m.rentas, cols: m.cols, empezada: false, empieza: null })
    expect([s.get('r1')?.s?.accion, s.get('r1')?.potencial, s.get('r2')?.s]).toEqual(['confirmar', true, null])
  })
  it('se puede volver al paso anterior; desde «No la hacemos», al primero; desde el primero, no', () => {
    expect([PASOS[0], PASOS[2], PASOS[5], PASOS[6]].map((p) => pasoAnterior(PASOS, p)?.id ?? null)).toEqual([null, 'p2', 'p5', 'p1'])
  })
})

describe('REN6 · el plan', () => {
  it('sin nadie confirmado, lo primero es saber a quién; con todos con respuesta, lo siguiente que falte', () => {
    const plan = (m: Mirado, empezada = false) => planDe({ clientes: clientesDe(m), rentas: m.rentas, cols: m.cols, autonomos: m.autonomos, empezada, empieza: '6 abr' })
    const a = plan(mirar({ candidatos: [cand(1, { solo_renta: true })], autonomos: [auto(1), auto(2, { noSePuede: 'está en módulos' }), auto(3, { activo: false })] }))
    expect(a.pasos.map((p) => p.estado)).toEqual(['ahora', 'luego', 'luego', 'luego', 'espera', 'espera'])
    expect(a.pasos[1]).toMatchObject({ hechas: 0, total: 1 })
    expect(a.pasos[2].explica).toBe('Empieza al confirmar al primer cliente.')
    const b = plan(mirar({ rentas: [renta(1, 'p2'), renta(2, 'p2', { comunidad: 'madrid' })], sabidos: [sabe(1, { nacimiento_ficha: '1980-01-01', codigo_postal: '28010', apoderado: true }), sabe(2, { nacimiento: '1980-01-01' })] }))
    expect(b.pasos[0].estado).toBe('hecho')
    expect(b.pasos[2]).toMatchObject({ estado: 'ahora', hechas: 1, total: 2, boton: 'Completar 1' })
    expect(b.completables).toEqual(['d1'])
    expect(b.pasos[4].explica).toContain('Sumied todavía no trae solo los datos fiscales.')
    expect(b.pasos[4]).toMatchObject({ hechas: 1, total: 2 })
  })
})

describe('REN6 · el inicio', () => {
  it('la cuenta atrás cambia de frase al empezar y al acabar; un año sin fechas no inventa ninguna', () => {
    expect(campania(2026, '2026-12-24')).toMatchObject({ momento: 'antes', cifra: '103 días' })
    expect(campania(2026, '2027-06-29')).toMatchObject({ momento: 'campania', cifra: '1 día' })
    expect(campania(2026, '2027-06-30').cifra).toBe('Hoy')
    expect(campania(2026, '2027-07-01').momento).toBe('despues')
    expect(campania(2027, '2027-12-01')).toMatchObject({ momento: 'sin_fechas', hitos: [] })
    expect([empezo(2026, '2027-04-05'), empezo(2026, '2027-04-06'), empezo(2025, '2026-12-24')]).toEqual([false, true, true])
  })
  it('lo que se queda atrás, el reparto y lo presentado', () => {
    const cols = columnas(PASOS, [renta(1, 'p1', { paso_desde: '2026-12-01T10:00:00Z', responsable_id: null }), renta(2, 'p2'), renta(3, 'p6', { estado: 'presentada', resultado_cents: -5000 })], undefined, AHORA)
    expect(loQueToca(cols).map((t) => [t.clave, t.n])).toEqual([['paradas', 1], ['repartir', 1]])
    expect(reparto(cols)).toEqual([{ userId: 'u1', vivas: 1, paradas: 0, presentadas: 1 }, { userId: null, vivas: 1, paradas: 1, presentadas: 0 }])
    expect(loPresentado([renta(3, 'p6', { estado: 'presentada', resultado_cents: -5000 }), renta(4, 'p1', { resultado_cents: 100 })])).toEqual({ n: 1, devolver: { n: 1, cents: 5000 }, ingresar: { n: 0, cents: 0 } })
    expect([porCiento(3, 400), porCiento(0, 0), porCiento(1, 2)]).toEqual(['0,8 %', '0 %', '50 %'])
  })
})

describe('REN6 · los nombres de la base (regla 40)', () => {
  it('las funciones que llama la pantalla están en su migración', () => {
    const api = readFileSync('src/modules/conta/renta/mesa/api.ts', 'utf8'), sql = readFileSync('supabase/migrations/20261224T1000_19mokp_ren6_guia.sql', 'utf8')
    for (const f of ['conta_renta_sabe', 'conta_renta_conocidos', 'conta_renta_confirmar']) { expect(api).toContain(`'${f}'`); expect(sql).toContain(`function public.${f}(`) }
  })
})
