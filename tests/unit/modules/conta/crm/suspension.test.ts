// tests/unit/modules/conta/crm/suspension.test.ts
//
// SUS1 · La marca de cliente suspendido: el índice por cliente y por ficha, la frase de la banda, el chip, el motivo y el
// enlace de pago. Datos inventados que se ven inventados (T11).
import { describe, expect, it } from 'vitest'
import { chipSuspendido, errorMotivo, eurosCent, fraseBanda, indexar, nombreEvento, urlPago, type Suspendido } from '@/modules/conta/crm/suspension/modelo'
import { contarPorFiltro, cumple, marcarSuspendidos, ordenarClientes, type Cliente } from '@/modules/conta/crm/clientes/modelo'

/** Intl pone un espacio duro antes de «€»: se compara con espacios normales. */
const n = (t: string | null) => (t ?? '').replace(/\s/g, ' ')
const s = (x: Partial<Suspendido>): Suspendido => ({
  id: 's1', party_id: 'p1', company_id: 'e1', cliente: 'Cliente Inventado SL', empresa: 'Gestoría Ejemplo', deuda_cent: 21600,
  deuda_al_suspender_cent: 21600, desde_at: '2026-12-18T09:00:00Z', quien: 'Persona Prueba', recibo_id: 'r1', recibo_pago_id: 'r2',
  registros: ['f1', 'f2'], puedo_levantar: true, ...x,
})

describe('SUS1 · índice', () => {
  it('por cliente y por ficha, sin repetir; un cliente suspendido en dos empresas sale dos veces', () => {
    const i = indexar([s({}), s({ id: 's2', company_id: 'e2', registros: ['f2'] })])
    expect(i.porCliente.get('p1')?.map((x) => x.id)).toEqual(['s1', 's2'])
    expect(i.porFicha.get('f1')?.map((x) => x.id)).toEqual(['s1'])
    expect(i.porFicha.get('f2')?.map((x) => x.id)).toEqual(['s1', 's2'])
    expect(i.porFicha.has('f9')).toBe(false)
  })
  it('sin fichas, solo por cliente', () => {
    const i = indexar([s({ registros: [] })])
    expect(i.porCliente.size).toBe(1)
    expect(i.porFicha.size).toBe(0)
  })
})

describe('SUS1 · lo que se lee', () => {
  it('la frase dice empresa, lo que debe, desde cuándo y quién lo confirmó', () => {
    const f = n(fraseBanda(s({})))
    expect(f).toContain('Suspendido por impago con Gestoría Ejemplo')
    expect(f).toContain('debe 216 €')
    expect(f).toContain('18 dic 2026')
    expect(f).toContain('lo confirmó Persona Prueba')
  })
  it('si ya no debe, lo dice (se reactiva al leer el banco)', () => {
    expect(fraseBanda(s({ deuda_cent: 0 }))).toContain('ya no debe nada vencido')
  })
  it('el chip suma lo que debe en todas sus empresas; sin suspensión, nada', () => {
    expect(n(chipSuspendido([s({}), s({ id: 's2', deuda_cent: 10650 })]))).toBe('Suspendido · debe 322,50 €')
    expect(chipSuspendido([s({ deuda_cent: 0 })])).toBe('Suspendido')
    expect(chipSuspendido(undefined)).toBeNull()
    expect(chipSuspendido([])).toBeNull()
  })
  it('euros con céntimos solo si los hay', () => {
    expect(n(eurosCent(21600))).toBe('216 €')
    expect(n(eurosCent(21650))).toBe('216,50 €')
  })
  it('el motivo es obligatorio (3 a 500 letras)', () => {
    expect(errorMotivo('  ')).toMatch(/motivo/)
    expect(errorMotivo('ok')).toMatch(/motivo/)
    expect(errorMotivo('Ha pagado en efectivo')).toBeNull()
    expect(errorMotivo('x'.repeat(501))).toMatch(/largo/)
  })
  it('el enlace de pago es la página de pagar con su token', () => {
    expect(urlPago('https://ejemplo.invalid/', 'abc 1')).toBe('https://ejemplo.invalid/pagar.html?t=abc%201')
  })
  it('cada apunte tiene nombre', () => {
    for (const t of ['suspendido', 'avisado', 'reactivado', 'levantada', 'otra_suspension'] as const) expect(nombreEvento(t)).toBeTruthy()
  })
})

describe('SUS1 · la lista de clientes', () => {
  const c = (id: string, extra: Partial<Cliente> = {}): Cliente => ({
    id, nombre: `Cliente ${id}`, nif: null, estado: 'activo', estimado: true, revisar: false, porque: '', cobroAlMes: null, soloRenta: false,
    fuentes: 1, archivado: false, correo: null, telefono: null, urlExterna: null, duplicado: null, ...extra,
  })
  it('marca los suspendidos sin quitar ni añadir filas, y el filtro los cuenta', () => {
    const lista = marcarSuspendidos([c('a'), c('b'), c('c')], new Set(['b']))
    expect(lista).toHaveLength(3)
    expect(lista.filter((x) => cumple(x, 'suspendidos')).map((x) => x.id)).toEqual(['b'])
    expect(contarPorFiltro(lista).suspendidos).toBe(1)
    expect(marcarSuspendidos(lista, new Set()).some((x) => x.suspendido)).toBe(false)
  })
  it('«lo dudoso primero» pone delante a los suspendidos', () => {
    const lista = marcarSuspendidos([c('a', { revisar: true }), c('b')], new Set(['b']))
    expect(ordenarClientes(lista, 'revisar').map((x) => x.id)).toEqual(['b', 'a'])
  })
})
