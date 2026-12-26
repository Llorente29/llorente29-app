// REN3 · La mesa de rentas, sin red ni pantalla: el ejercicio de entrada, la tarjeta, las cifras, elegir a quién se le abre, la
// familia y el importe de lo presentado. Datos inventados.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import {
  candidatosQueSalen, cifras, columnas, edadAlCierre, ejercicioDeEntrada, ejerciciosParaElegir, errorFamilia, fraseDeAbrir, leerCentimos, leerEjercicio, lineaFamilia, marcasDe,
  paraGuardar, personaNueva, textoResultado, type Candidato, type RentaMesa,
} from '@/modules/conta/renta/mesa/modelo'

const PASOS: PasoEmbudo[] = [
  { id: 'p1', clave: 'por_pedir', nombre: 'Por pedir', orden: 10, dias_max: 15, cierre: null }, { id: 'p2', clave: 'pedidos', nombre: 'Papeles pedidos', orden: 20, dias_max: 10, cierre: null },
  { id: 'p6', clave: 'presentada', nombre: 'Presentada', orden: 60, dias_max: null, cierre: 'ganado' },
]
const AHORA = new Date('2027-03-20T10:00:00Z')
const renta = (c: Partial<RentaMesa>): RentaMesa => ({
  id: 'd1', estado: 'borrador', modalidad: 'individual', titular_party_id: 'c1', quien: 'Ana Inventada', conyuge: null, hijos: 0, mayores: 0, comunidad: null, registro_id: 'r1', paso_id: 'p1',
  paso_desde: '2027-03-18T10:00:00Z', responsable_id: 'u1', datos: 0, resultado_cents: null, calculado_at: null, presentada_at: null, justificante: null, creado_at: '2027-03-01T10:00:00Z', ...c,
})
const cand = (c: Partial<Candidato>): Candidato => ({ cliente: 'c1', nombre: 'Ana Inventada', nif: null, activo: true, solo_renta: false, renta_erp10: false, autonomo: false, socio: false, el_ano_antes: false, responsable_id: null, abierta: false, ...c })

describe('REN3 · el ejercicio', () => {
  it('hasta el 30 de junio se entra en el del año anterior; desde julio, en el que corre (hora de Madrid)', () => {
    expect(ejercicioDeEntrada(new Date('2027-04-10T10:00:00Z'))).toBe(2026)
    expect(ejercicioDeEntrada(new Date('2027-06-30T21:59:00Z'))).toBe(2026)
    expect(ejercicioDeEntrada(new Date('2027-06-30T22:01:00Z'))).toBe(2027)
    expect(ejercicioDeEntrada(new Date('2026-12-24T10:00:00Z'))).toBe(2026)
  })
  it('se eligen los que tienen rentas y los dos de siempre; un año que no vale en la dirección no deja la pantalla vacía', () => {
    expect(ejerciciosParaElegir([2022, 2025], AHORA)).toEqual([2026, 2025, 2022])
    expect(leerEjercicio('2025', AHORA)).toBe(2025)
    for (const v of [null, '1999', '2040', 'x']) expect(leerEjercicio(v, AHORA)).toBe(2026)
  })
})

describe('REN3 · el tablero', () => {
  it('cada renta en su paso, con sus días; parada si se pasa del máximo', () => {
    const cols = columnas(PASOS, [renta({}), renta({ id: 'd2', registro_id: 'r2', paso_id: 'p2', paso_desde: '2027-03-01T10:00:00Z', responsable_id: null })], undefined, AHORA)
    expect(cols.map((c) => c.tarjetas.length)).toEqual([1, 1, 0])
    expect(cols[0].tarjetas[0]).toMatchObject({ id: 'r1', dias: 2, parada: false })
    expect(cols[1].tarjetas[0]).toMatchObject({ dias: 19, parada: true })
    expect(cifras(cols)).toEqual({ total: 2, vivas: 2, paradas: 1, presentadas: 0, sinResponsable: 1 })
  })
  it('regla 7: la que no tiene ficha, o está en un paso que ya no existe, sale en el primero', () => {
    const cols = columnas(PASOS, [renta({ registro_id: null, paso_id: null, paso_desde: null }), renta({ id: 'd2', registro_id: 'r2', paso_id: 'otro' })], undefined, AHORA)
    expect(cols[0].tarjetas.map((t) => t.id).sort()).toEqual(['d1', 'r2'])
  })
  it('la familia y el resultado, en palabras', () => {
    expect(lineaFamilia(renta({}))).toBe('Individual, sin familia apuntada')
    expect(lineaFamilia(renta({ modalidad: 'conjunta', conyuge: 'Marta Inventada', hijos: 2, mayores: 1 }))).toBe('Conjunta, cónyuge Marta Inventada, 2 hijos, 1 mayor a cargo')
    expect([-131240, 5000, 0, null].map(textoResultado)).toEqual(['A devolver 1.312,40 €', 'A ingresar 50,00 €', 'Ni a pagar ni a devolver', null])
  })
})

describe('REN3 · abrir', () => {
  it('filtra por marca y por texto sin tildes; las ya abiertas también salen', () => {
    const cs = [cand({}), cand({ cliente: 'c2', nombre: 'Álvaro Supuesto', solo_renta: true, abierta: true })]
    expect(candidatosQueSalen(cs, 'todos', '')).toHaveLength(2)
    expect(candidatosQueSalen(cs, 'todos', 'alvaro').map((c) => c.cliente)).toEqual(['c2'])
    expect(candidatosQueSalen(cs, 'solo_renta', '').map((c) => c.cliente)).toEqual(['c2'])
    expect(marcasDe(cs[1])).toEqual(['solo Renta'])
  })
  it('dice cuántas, las que ya estaban y las que no, con su porqué (regla 8)', () => {
    expect(fraseDeAbrir({ abiertas: ['a', 'b'], ya_estaban: 1, no: [{ cliente: 'x', nombre: 'Inventada SL', porque: 'es una sociedad' }] }, 2026))
      .toBe('Abiertas 2 rentas de 2026. Una ya estaba abierta. No se ha podido: Inventada SL (es una sociedad).')
    expect(fraseDeAbrir({ abiertas: [], ya_estaban: 2, no: [] }, 2026)).toBe('No se ha abierto ninguna renta nueva. 2 ya estaban abiertas.')
  })
})

describe('REN3 · la familia y lo presentado', () => {
  const ana = { ...personaNueva('declarante'), id: 'a', nombre: ' Ana Inventada ', comunidad: 'madrid' }
  it('la conjunta pide a alguien más; sin nombre o nacido después del ejercicio, no', () => {
    expect(errorFamilia('individual', [ana], 2026)).toBeNull()
    expect(errorFamilia('conjunta', [ana], 2026)).toContain('hace falta el cónyuge o un hijo')
    expect(errorFamilia('conjunta', [ana, personaNueva('conyuge')], 2026)).toBe('Escribe el nombre: cónyuge.')
    expect(errorFamilia('individual', [ana, { ...personaNueva('descendiente'), nombre: 'Leo', nacimiento: '2027-01-02' }], 2026)).toContain('no vale para la renta de 2026')
  })
  it('se guarda limpio, y la comunidad solo en el declarante', () => {
    expect(paraGuardar([ana, { ...personaNueva('conyuge'), nombre: 'Marta' }])).toEqual([
      { id: 'a', papel: 'declarante', nombre: 'Ana Inventada', nacimiento: null, fallecimiento: null, discapacidad: null, datos: { origen: 'persona', comunidad: 'madrid' } },
      { papel: 'conyuge', nombre: 'Marta', nacimiento: null, fallecimiento: null, discapacidad: null, datos: { origen: 'persona' } },
    ])
    expect(edadAlCierre('2015-05-04', 2025)).toBe(10)
  })
  it('un importe como se escribe aquí; lo dudoso no se adivina', () => {
    expect(['312,40', '1.312,4', '1312', '0', '1.234.567,89 €'].map(leerCentimos)).toEqual([31240, 131240, 131200, 0, 123456789])
    for (const v of ['', '312.40', '1,234.50', '-5', 'x', '1,234']) expect(leerCentimos(v), v).toBeNull()
  })
})

describe('REN3 · los nombres de la base existen en la migración (regla 40)', () => {
  it('cada función que llama la mesa está creada con esos argumentos', () => {
    const migs = ['20261224T0600_e3x0ma_ren3_mesa_de_rentas', '20261224T1000_19mokp_ren6_guia', '20261225T1400_c47bxi_ren14_papeles_del_cliente', '20261225T2300_c47bxi_ren20_presentar_con_motivo'].map((m) => `supabase/migrations/${m}.sql`)
    for (const m of migs) expect(existsSync(m), m).toBe(true)
    const sql = migs.map((m) => readFileSync(m, 'utf8')).join('\n'), api = readFileSync('src/modules/conta/renta/mesa/api.ts', 'utf8')
    const llamadas = [...api.matchAll(/'(conta_renta_\w+)', \{([^}]*)\}/g)]
    expect(llamadas.length).toBeGreaterThanOrEqual(9)
    for (const [, f, args] of llamadas) {
      const firma = sql.match(new RegExp(`function public\\.${f}\\(([^)]*)\\)`))?.[1]
      expect(firma, f).toBeTruthy()
      for (const [, a] of args.matchAll(/(p_\w+):/g)) expect(firma, `${f}.${a}`).toContain(a)
    }
  })
})
