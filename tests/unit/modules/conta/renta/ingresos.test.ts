// REN13 · Lo que no sale de los libros: leerlo sin fiarse, pasarlo al motor y comparar con la conjunta. Personas e importes inventados.
import { describe, expect, it } from 'vitest'
import { calcular } from '@/modules/conta/renta/motor/calcular'
import { compararTributacion } from '@/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2026 as P } from '@/modules/conta/renta/motor/parametros2026'
import { calcularPrerenta, textoAproximado, type EntradaPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import { APARTADOS, deduccionDonativos, errorIngresos, ingresosParaElMotor, leerIngresos, opcionesDe, SIN_INGRESOS, todoVisto, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import { paraGuardar, personaNueva, type PersonaRenta } from '@/modules/conta/renta/mesa/modelo'

const TODO = Object.fromEntries(APARTADOS.map((a) => [a.clave, true])) as Ingresos['visto']
const con = (x: Partial<Ingresos>, visto = TODO): Ingresos => ({ ...SIN_INGRESOS, visto, ...x })
const sueldo = (integro: number, retencion = 0, seguridadSocial = 0) => ({ pagadores: [{ clase: 'sueldo', integro, retencion, seguridadSocial }] })
const yo = (ingresos?: Ingresos, mas: Partial<PersonaRenta> = {}): PersonaRenta => ({ ...personaNueva('declarante'), id: 'yo', nombre: 'Ana Inventada', nacimiento: '1980-05-01', comunidad: 'madrid', ingresos, ...mas })
const conyuge = (ingresos?: Ingresos): PersonaRenta => ({ ...personaNueva('conyuge'), id: 'el', nombre: 'Luis Inventado', nacimiento: '1982-05-01', ingresos })
const pre = (familia: PersonaRenta[], mas: Partial<EntradaPrerenta> = {}) => calcularPrerenta({ ejercicio: 2026, hoy: '2027-04-10', empresas: [], codigoPostal: null, provincia: null, familia, ...mas })
const motor = (x: Ingresos, otro?: Ingresos, quien = 'a') => ingresosParaElMotor(x, otro, { ejercicio: 2026, quien, discapacidad: null })

describe('lo guardado', () => {
  it('se lee sin fiarse de su forma y vuelve igual', () => {
    const x = con({ listas: { ...sueldo(20_000_00, 1_000_00), casas: [{ uso: 'disposicion', catastral: 50_000_00, parte: 50, conyuge: 1 }] }, sueltos: { intereses: 30_00 }, aparte: 'Algo' }, { trabajo: true })
    expect(leerIngresos(JSON.parse(JSON.stringify(x)))).toEqual({ ...x, listas: { ...x.listas, casas: [{ ...x.listas.casas![0], reduccion: '0' }] } })
    expect(leerIngresos({ visto: { trabajo: 'si', raro: true }, sueltos: { intereses: -1, otra: 5 }, listas: { pagadores: 'no', casas: [{ uso: 'raro', parte: 140 }] }, aparte: 3 })).toEqual({ ...SIN_INGRESOS, listas: { casas: [{ uso: 'disposicion', reduccion: '0' }] } })
    expect([leerIngresos(null), todoVisto(leerIngresos(null)), todoVisto(con({}))]).toEqual([SIN_INGRESOS, false, true])
  })
  it('va con su persona, y sin ponerlo no se toca lo guardado', () => {
    const x = con({ sueltos: { intereses: 1_00 } })
    const [a, b, c] = paraGuardar([yo(x), conyuge(x), yo()])
    expect([a.datos.ingresos, b.datos.ingresos, 'ingresos' in c.datos]).toEqual([x, x, false])
  })
  it('dice lo que falta', () => {
    expect(errorIngresos(con({ listas: { pagadores: [{ clase: 'sueldo' }] } }), 2026, false)).toBe('Pagador 1: falta «Importe íntegro».')
    expect(errorIngresos(con({ listas: { casas: [{ uso: 'disposicion', catastral: 1, conyuge: 1 }] } }), 2026, true)).toContain('menos del 100 %')
    expect(errorIngresos(con({ listas: { pendientes: [{ clase: 'perdida_ahorro', ano: 2021, importe: 5 }] } }), 2026, true)).toContain('cuatro años')
    expect(errorIngresos(con({ listas: sueldo(5_00) }), 2026, false)).toBeNull()
  })
  it('las reducciones de alquiler de diciembre de 2026 no se ofrecen en 2025', () => {
    const c = APARTADOS.find((a) => a.clave === 'casas')!.lista!.campos.find((x) => x.clave === 'reduccion')!
    expect(opcionesDe(c, 2025)).toHaveLength(6)
    expect(opcionesDe(c, 2026)).toHaveLength(19)
  })
})

describe('al motor', () => {
  it('una casa de los dos se apunta una vez y se reparte', () => {
    const casa = { uso: 'alquilada', parte: 60, conyuge: 1, alquiler: 10_000_00, gastos: 1_000_00, construccion: 100_000_00, reduccion: '50' }
    const mia = motor(con({ listas: { casas: [casa] } })), suya = motor(con({}), con({ listas: { casas: [casa] } }))
    expect(mia.datos.inmueblesAlquilados![0]).toMatchObject({ ingresos: 6_000_00, gastos: 600_00, baseAmortizacion: 60_000_00, reduccion: 50 })
    expect(suya.datos.inmueblesAlquilados![0]).toMatchObject({ ingresos: 4_000_00, gastos: 400_00, baseAmortizacion: 40_000_00 })
  })
  it('solo con pensión no hay deducción de sueldos bajos', () => {
    expect(motor(con({ listas: { pagadores: [{ clase: 'pension', integro: 16_000_00 }] } })).datos.sinSueldo).toBe(true)
    expect(motor(con({ listas: sueldo(16_000_00) })).datos.sinSueldo).toBeUndefined()
  })
  it('la vivienda habitual vendida con 65 años no paga, y se dice', () => {
    const v = motor(con({ listas: { ventas: [{ clase: 'inmueble', venta: 200_000_00, compra: 90_000_00, exenta: 'mayor' }] } }))
    expect(v.datos.transmisiones).toBeUndefined()
    expect(v.notas.join()).toContain('65 años')
  })
  it('donativos: 80 % de 250 € y 40 % del resto, hasta el 10 % de la base', () => {
    expect([deduccionDonativos(350_00, false, 30_000_00), deduccionDonativos(350_00, true, 30_000_00), deduccionDonativos(350_00, false, 1_000_00)]).toEqual([240_00, 245_00, 80_00])
  })
})

describe('la pre-renta con lo apuntado', () => {
  it('sin ser autónomo se calcula con su sueldo, y sin nada pendiente va con céntimos', () => {
    const r = pre([yo(con({ listas: sueldo(30_000_00, 4_000_00, 1_944_00), sueltos: { intereses: 100_00, retencionBancos: 19_00 } }))])
    const c = calcular({ '0003': 30_000_00, '0013': 1_944_00, '0596': 4_000_00, '0027': 100_00, '0597': 19_00 }, { edad: 46, ccaa: 'MADRID' }, P).casillas
    expect(r.resultado).toBe(c['0670'])
    expect(r.detalle).toMatchObject({ faltan: [], completa: true, retenciones: 4_019_00, trabajo: c['0025'], ahorro: 100_00 })
    expect(textoAproximado(-123_45, false, '130', true)).toMatch(/123,45/)
  })
  it('lo que no se ha mirado se pide, y lo mirado no', () => {
    const f = pre([yo(con({ listas: sueldo(30_000_00) }, { trabajo: true }))]).detalle
    expect(f.completa).toBeUndefined()
    expect(f.faltan).toContain('Bancos, dividendos y seguros')
    expect(f.faltan).not.toContain('Sueldos, pensiones y paro')
  })
  it('las casas apuntadas sustituyen a las del año anterior', () => {
    const casasAntes = [{ uso: 'disposicion' as const, imputada: 900_00 }]
    expect(pre([yo(con({ listas: sueldo(30_000_00) }, { trabajo: true }))], { casasAntes }).detalle.imputado).toBe(900_00)
    expect(pre([yo(con({ listas: sueldo(30_000_00) }))], { casasAntes }).detalle.imputado).toBe(0)
  })
  it('una actividad sin libros en Sumied entra por sus ingresos y gastos', () => {
    const r = pre([yo(con({ sueltos: { ingresosSinLibros: 30_000_00, gastosSinLibros: 5_000_00, pagosSinLibros: 2_000_00 } }))])
    expect(r.resultado).toBe(calcular({ '0171': 30_000_00, '0217': 5_000_00, '0604': 2_000_00 }, { edad: 46, ccaa: 'MADRID', modalidad: 'simplificada' }, P).casillas['0670'])
    expect(r.detalle.rendimiento).toBe(Math.round(25_000_00 * (1 - P.dificilJustificacion.porcentaje / 100)))
  })
  it('con algo aparte no hay cifra, y sin nada tampoco', () => {
    expect(pre([yo(con({ listas: sueldo(30_000_00), aparte: 'Pensión de Francia' }))])).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('Pensión de Francia') } })
    expect(pre([yo()]).resultado).toBeNull()
  })
  it('un donativo resta lo que dice la ley', () => {
    const l = { listas: sueldo(30_000_00) }
    expect(pre([yo(con(l))]).resultado! - pre([yo(con({ ...l, sueltos: { donativos: 350_00 } }))]).resultado!).toBe(240_00)
  })
})

describe('conjunta o individual', () => {
  const mio = con({ listas: sueldo(40_000_00, 7_000_00, 2_500_00) })
  it('sin lo del cónyuge no se compara, y se pide', () => {
    const d = pre([yo(mio), conyuge()]).detalle
    expect(d.comparacion).toBeUndefined()
    expect(d.faltan.join()).toContain('Los ingresos de su cónyuge')
  })
  it('es la comparación del motor, y la cifra es la de cómo se presenta', () => {
    const hijo: PersonaRenta = { ...personaNueva('descendiente'), id: 'h', nombre: 'Leo Inventado', nacimiento: '2015-03-01' }
    const f = [yo(mio), conyuge(con({ listas: sueldo(3_000_00) })), hijo]
    const u = compararTributacion({
      miembros: [{ entrada: { '0003': 40_000_00, '0013': 2_500_00, '0596': 7_000_00 }, datos: { edad: 46, ccaa: 'MADRID' } }, { entrada: { '0003': 3_000_00 }, datos: { edad: 44, ccaa: 'MADRID' } }],
      descendientes: [{ edad: 11, nacimiento: '2015-03-01', de: 'ambos' }],
    }, P)
    const sola = pre(f), juntos = pre(f, { modalidad: 'conjunta' })
    expect(sola.detalle.comparacion).toEqual({ individual: u.totalIndividual, suya: u.individuales[0].casillas['0670'], conyuge: u.individuales[1].casillas['0670'], conjunta: u.totalConjunta })
    expect([sola.resultado, juntos.resultado]).toEqual([u.individuales[0].casillas['0670'], u.totalConjunta])
    expect(sola.detalle.notas.join()).toContain('Sale mejor la conjunta')
    expect(sola.detalle.completa).toBe(true)
  })
  it('los donativos de los dos comparten los primeros 250 €', () => {
    const f = (d: number) => [yo({ ...mio, sueltos: d ? { donativos: d } : {} }), conyuge(con({ listas: sueldo(30_000_00), sueltos: d ? { donativos: d } : {} }))]
    const sin = pre(f(0)).detalle.comparacion!, conDos = pre(f(250_00)).detalle.comparacion!
    expect(sin.individual - conDos.individual).toBe(400_00)
    expect(sin.conjunta - conDos.conjunta).toBe(300_00)
  })
  it('presentándola conjunta sin poder calcularla, se avisa', () => {
    expect(pre([yo(mio), conyuge()], { modalidad: 'conjunta' }).detalle.faltan.join()).toContain('no se ha podido calcular')
  })
})
