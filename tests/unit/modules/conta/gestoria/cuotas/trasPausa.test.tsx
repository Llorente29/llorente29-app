// PREV5 · «Lo previsto del mes» cuando cobra Sumied (suscripciones pausadas y algo aprobado): un solo total, lo ya cargado, quién falta y qué sobra.
// Es el caso del 31/12: los cargos de las notas salían como «fuera de cuota» y todas las cuotas como «no cuadran». Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { CuotasDelMes } from '@/modules/conta/gestoria/cuotas/CuotasDelMes'
import { hojasExcelPrevisto, informePrevisto } from '@/modules/conta/gestoria/cuotas/resumenPrevisto'
import { resumirCuotas, type CargoSueltoGc, type FilaCuota } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'
import { cobraSumied, comoVaElCobro, filasDeSumied, notasAnuladas, type NotaConCargo } from '@/modules/conta/gestoria/cuotas/trasPausa'
import type { ClienteParaAprobar, ParaAprobar, VistaAprobacion } from '@/modules/conta/gestoria/cuotas/datos'

const fila = (id: string, cliente: string, cent: number, x: Partial<FilaCuota> = {}): FilaCuota => ({ clave: `linea:${id}`, lineaId: id, gcId: `SB${id}`, gcClienteId: `CU${id}`, fecha: null, motivo: 'GoCardless no cobra esta cuota en el mes',
  clienteId: id, cliente, nif: null, codigo: null, figura: 'Autónomo', concepto: 'Gestión inventada', baseCent: cent, sumiedCent: cent, gcCent: null, estado: 'solo_sumied', difCent: -cent, igualar: { puede: false }, propioAntes: null, cobrosGc: 0, ...x })
const suelto = (gc: string, id: string, cliente: string, cent: number) => fila(id, cliente, cent, { clave: `suelto:${gc}`, lineaId: null, gcId: gc, fecha: '2027-01-04', motivo: null, baseCent: null, sumiedCent: null, gcCent: cent, estado: 'suelto', difCent: 0 })
// Alfa: cuota y suelto. Beta: cuota y extra con la cuota. Gama: su cuota se cobra con un suelto igual. Delta: solo un extra, con su nota anulada.
const filas = [fila('a', 'Alfa Inventada', 6000), fila('b', 'Beta Inventada', 7000), fila('c', 'Gama Inventada', 5300),
  suelto('PMN1', 'a', 'Alfa Inventada', 6000), suelto('PMN2', 'b', 'Beta Inventada', 9100), suelto('PMS1', 'a', 'Alfa Inventada', 4840), suelto('PMS3', 'c', 'Gama Inventada', 5300)]
const cli = (id: string, cliente: string, cobrar: number, sueltos: ClienteParaAprobar['sueltos'] = [], extras: ClienteParaAprobar['extras'] = []): ClienteParaAprobar => ({ party_id: id, cliente, cobrar_cent: cobrar, gc_cent: null, pausada: true, conceptos: ['Gestión inventada'],
  sueltos, extras, total_cent: cobrar + sueltos.reduce((t, x) => t + x.cent, 0) + extras.reduce((t, x) => t + x.cent, 0) })
const s = (gc_id: string, cent: number) => ({ gc_id, tipo: 'suelto', cent, fecha: '2027-01-04', concepto: 'Certificado inventado' })
const conjunto = (clientes: ClienteParaAprobar[], x: Partial<ParaAprobar> = {}): ParaAprobar => {
  const suma = (f: (c: ClienteParaAprobar) => { cent: number }[]) => ({ n: clientes.flatMap(f).length, cent: clientes.flatMap(f).reduce((t, y) => t + y.cent, 0) })
  const d = { cuotas: suma((c) => (c.cobrar_cent ? [{ cent: c.cobrar_cent }] : [])), sueltos: suma((c) => c.sueltos ?? []), extras: suma((c) => c.extras ?? []) }
  return { n: clientes.length, n_cuotas: d.cuotas.n, total_cent: d.cuotas.cent + d.sueltos.cent + d.extras.cent, problemas: [], fuera: [], pausada: true, comparada: false, clientes, desglose: d, ...x }
}
const alfa = cli('a', 'Alfa Inventada', 6000, [s('PMS1', 4840)]), beta = cli('b', 'Beta Inventada', 7000, [], [{ id: 'x1', concepto: 'Gestión extra', cent: 2100, forma: 'cuota' }])
const gama = cli('c', 'Gama Inventada', 0, [s('PMS3', 5300)]), delta = cli('d', 'Delta Inventada', 0, [], [{ id: 'x2', concepto: 'Gestión extra', cent: 6360, forma: 'cuota' }])
const nota = (partyId: string, cliente: string, gc: string | null, cent: number, x: Partial<NotaConCargo> = {}): NotaConCargo => ({ partyId, cliente, numero: `NC-2027-9000${partyId.charCodeAt(0) - 96}`, gcCobroId: gc, cent, cargoEl: '2027-01-04', anulada: false, extraId: null, ...x })
const notas = [nota('a', 'Alfa Inventada', 'PMN1', 6000), nota('b', 'Beta Inventada', 'PMN2', 9100), nota('d', 'Delta Inventada', null, 6360, { anulada: true })]
const cargos: CargoSueltoGc[] = ['PMN1', 'PMN2', 'PMS1', 'PMS3'].map((gcId) => ({ gcId, gcClienteId: null, fecha: '2027-01-04', importe: 1, descripcion: '', estado: 'pending_submission' }))

describe('las filas', () => {
  const para = conjunto([alfa, beta, gama, delta])
  const f = filasDeSumied(filas, para, notas)
  it('el cargo de una nota no se repite como suelto, y las filas suman lo que se aprueba', () => {
    expect(f.map((x) => x.clave)).not.toContain('suelto:PMN1')
    expect(resumirCuotas(f).gcCent).toBe(para.total_cent)
    expect(resumirCuotas(f)).toMatchObject({ distintas: 0, sueltos: 4, sueltosCent: 4840 + 5300 + 2100 + 6360 })
  })
  it('la cuota que se cobra con un suelto igual dice por qué no se cobra', () => {
    expect(f.find((x) => x.clave === 'linea:c')).toMatchObject({ estado: 'no_se_cobra', gcCent: null, motivo: 'Ya se cobra con un cargo suelto del mismo importe' })
  })
  it('lo ya cargado con otro importe del de ahora se dice, y sigue sumando lo aprobado', () => {
    const p = conjunto([cli('a', 'Alfa Inventada', 5500), cli('z', 'Zeta Inventada', 3000)])
    const g = filasDeSumied([fila('a', 'Alfa Inventada', 6000)], p, [])
    expect(resumirCuotas(g).gcCent).toBe(8500)
    expect(g.map((x) => x.concepto).join('|')).toContain('Diferencia entre lo aprobado')
  })
  it('una suscripción sin pausar se sigue comparando con GoCardless', () => {
    const viva = fila('v', 'Viva Inventada', 1000, { gcCent: 1200, estado: 'no_cuadra', difCent: 200 })
    expect(filasDeSumied([viva], conjunto([{ ...cli('v', 'Viva Inventada', 1000), pausada: false }]), [])[0]).toEqual(viva)
  })
})

describe('cómo va el cobro', () => {
  it('cargado + falta = total, y dice a quién le falta y por qué', () => {
    const va = comoVaElCobro(conjunto([alfa, beta, gama, delta]), notas, cargos)
    expect(va).toMatchObject({ totalCent: 31600, clientes: 4, cargadoCent: 25240, cargadoClientes: 3, primera: '2027-01-04', ultima: '2027-01-04', sobran: [] })
    expect(va.faltan).toEqual([{ partyId: 'd', cliente: 'Delta Inventada', cent: 6360, porque: 'su nota NC-2027-90004 está anulada' }])
  })
  it('con la baja ya fuera, no falta nada', () => {
    expect(comoVaElCobro(conjunto([alfa, beta, gama]), notas, cargos)).toMatchObject({ faltan: [], sobran: [], cargadoCent: 25240, totalCent: 25240 })
  })
  it('una baja con su cargo ya creado se avisa: el banco lo pasaría', () => {
    expect(comoVaElCobro(conjunto([alfa, gama]), notas, cargos).sobran).toMatchObject([{ cliente: 'Beta Inventada', cent: 9100 }])
  })
  it('un cargo cancelado no cuenta como cargado; uno mayor que lo que se cobra, sobra', () => {
    const cancelado = cargos.map((c) => (c.gcId === 'PMN1' ? { ...c, estado: 'cancelled' } : c))
    expect(comoVaElCobro(conjunto([alfa]), [notas[0]!], cancelado).faltan).toMatchObject([{ cent: 6000, porque: 'su cargo se canceló o vino devuelto' }])
    expect(comoVaElCobro(conjunto([cli('b', 'Beta Inventada', 7000)]), [notas[1]!], cargos).sobran).toMatchObject([{ cent: 2100 }])
  })
  it('el trabajo extra que va aparte mira su propia nota', () => {
    const c = cli('b', 'Beta Inventada', 7000, [], [{ id: 'x9', concepto: 'Escrito', cent: 1000, forma: 'aparte' }])
    const suya = nota('b', 'Beta Inventada', 'PMN2', 7000)
    expect(comoVaElCobro(conjunto([c]), [suya], cargos).faltan).toMatchObject([{ cent: 1000 }])
    expect(comoVaElCobro(conjunto([c]), [suya, nota('b', 'Beta Inventada', 'PMX9', 1000, { extraId: 'x9' })], cargos)).toMatchObject({ faltan: [], sobran: [], cargadoCent: 8000 })
  })
})

it('cobra Sumied solo con la pausa hecha y algo aprobado', () => {
  expect(cobraSumied(null)).toBe(false)
  expect(cobraSumied(conjunto([], { comparada: true }))).toBe(false)
  expect(cobraSumied(conjunto([], { pausada: false }))).toBe(false)
  expect(cobraSumied(conjunto([]))).toBe(true)
})

const fuera = [{ cliente: 'Delta Inventada', concepto: null, motivo: 'dejado fuera de enero de 2027: su nota NC-2027-90004 está anulada' }]
it('una orden dada y cancelada después sale como no cobrada, no como pendiente', () => {
  expect(notasAnuladas({ fuera: [{ cliente: 'Delta Inventada', concepto: null, motivo: 'dejado fuera de enero de 2027: su cargo de la nota NC-2027-90004 está cancelado' }] })).toEqual([{ cliente: 'Delta Inventada', motivo: 'su cargo de la nota NC-2027-90004 está cancelado' }])
})
it('lo ordenado es la cifra que manda: con órdenes por dar y con una que sobra', () => {
  const va = comoVaElCobro(conjunto([alfa, gama, delta]), notas, cargos)
  expect(va.ordenadoCent).toBe(6000 + 4840 + 5300 + 9100)
  expect(va.ordenados.map((x) => x.cliente)).toEqual(['Alfa Inventada', 'Beta Inventada', 'Gama Inventada'])
  expect(va.totalCent - 6360 + 9100).toBe(va.ordenadoCent)
})

describe('la pantalla, el Excel y el PDF', () => {
  const para = conjunto([alfa, beta, gama], { fuera })
  const f = filasDeSumied(filas, para, notas), va = comoVaElCobro(para, notas, cargos, filas)
  const vista: VistaAprobacion = { mes: '2027-01', exige: true, hay_aprobadores: true, soy_aprobador: true, aprobadores: ['Persona Inventada'], estados: {}, frenan: 0, cambios: [], para, paraError: null,
    aprobacion: { id: 'a', aprobada_at: '2026-12-29T11:39:00Z', por: 'Persona Inventada', n: 4, n_cuotas: 2, total_cent: 31600, desglose: null } }
  const h = renderToStaticMarkup(<MemoryRouter><CuotasDelMes filas={f} va={va} mes="2027-01" empresa="Emisora Inventada" puedeCambiar rutaFicha={(c) => `/ficha/${c}`} rutaVolver="/v" rutaRevisar="/r" rutaNuevoCliente="/n" empresas={[]} empresaId="e" alCambiarEmpresa={() => {}}
    alDescargar={() => ''} alIgualar={async () => ''} aprobacion={vista} alAprobar={async () => ''} aprobadores={{ soy_admin: false, aprobadores: [], candidatos: [] }} alPonerAprobador={async () => ''} alQuitarAprobador={async () => ''} alVerHistorial={async () => []}
    alCambiarMes={() => {}} fuera={[]} alDejarFuera={async () => ''} alVolverAIncluir={async () => ''} /></MemoryRouter>)
  it('un solo total, el mismo arriba y al aprobar, sin comparar con GoCardless ni «Igualar»', () => {
    expect(h).toContain('data-prueba="cuotas-total">252,40 €')
    expect(h).toContain('Sumied ha ordenado cobrar el 04/01')
    expect(h).toContain('>a 3 clientes<')
    expect(h).toContain('No queda ninguna orden por dar.')
    expect(h).toContain('data-prueba="cuotas-suma">252,40 €')
    expect(h).toContain('Beta Inventada</a></td><td>Gestión inventada + Gestión extra (trabajo extra)</td>')
    expect(h).toContain('El cobro de enero de 2027 está aprobado')
    expect(h).toContain('No tienes que hacer nada.')
    for (const no of ['no cuadran', 'Igualar a GoCardless', 'la cifra a cobrar es la de GoCardless', 'data-tono="mal"']) expect(h).not.toContain(no)
  })
  it('la nota anulada se da por buena: se dice sin pedir que se arregle', () => {
    expect(notasAnuladas(para)).toEqual([{ cliente: 'Delta Inventada', motivo: 'su nota NC-2027-90004 está anulada' }])
    expect(h).toContain('Delta Inventada (63,60 €): ya no tiene cuota y su nota de cargo se anuló.')
    expect(h).toContain('Ahora son 252,40 € por las bajas de después; no hace falta volver a aprobar.')
    expect(h).not.toContain('hasta arreglarlo')
  })
  it('el informe suma lo mismo y dice cómo va', () => {
    const inf = informePrevisto(f, [], null, 'enero de 2027', va)
    const c = Object.fromEntries(inf.casillas.map((x) => [x.clave, x.cent]))
    expect(c).toMatchObject({ a_cobrar: 25240, cargado: 25240, faltan: 0 })
    expect(c).not.toHaveProperty('diferencias')
    expect(inf.frases.join(' ')).toContain('Sumied ha ordenado cobrar 252,40 € a 3 clientes. No queda ninguna orden por dar.')
    expect(inf.frases.join(' ')).not.toContain('OJO')
    const hoja = hojasExcelPrevisto(inf, f, [], 'Emisora Inventada', 'enero de 2027')[1]!
    expect(hoja.filas.at(-1)![8]).toBe(252.4)
  })
})
