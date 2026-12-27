// ALT1b · La lógica de la pantalla «Dar de alta» (sin React) y la vara de «activo hoy». Todo inventado.
import { describe, expect, it } from 'vitest'
import { VACIO, bloqueDe, cargaDe, claveDe, coeficiente, faltaDe, faltaPorBloque, finDe, fallosDe, horasCompletas, nifValido, numeroDe, resultadoDe, salarioDe, totalFalta, bancoDeIban, type Borrador } from '@/modules/conta/laboral/alta/altaForm'
import { resumenPlantilla, situacionHoy } from '@/modules/personal/laboral/personas'

const base = (x: Partial<Borrador> = {}): Borrador => ({ ...VACIO, empresa: 'e1', nombre: 'Persona Inventada', nif: '12345678Z', alta: '2027-02-01', jornada: 'completa', ...x })

describe('ALT1b · clave del contrato', () => {
  it('sale del tipo y la jornada', () => {
    expect(claveDe(base())).toBe('100')
    expect(claveDe(base({ jornada: 'parcial' }))).toBe('200')
    expect(claveDe(base({ tipo: 'temporal' }))).toBe('402')
    expect(claveDe(base({ tipo: 'temporal', jornada: 'parcial' }))).toBe('502')
    expect(claveDe(base({ tipo: 'formativo' }))).toBe('421')
    expect(claveDe(base({ tipo: 'formativo', formativo: 'practica', jornada: 'parcial' }))).toBe('520')
  })
  it('otra clave la pisa; sin jornada no hay clave', () => {
    expect(claveDe(base({ claveOtra: '300' }))).toBe('300')
    expect(claveDe(base({ jornada: '' }))).toBe('')
  })
})

describe('ALT1b · números y NIF', () => {
  it('importes en formato español', () => {
    expect(numeroDe('1.234,56')).toBe(1234.56)
    expect(numeroDe('1234,5')).toBe(1234.5)
    expect(numeroDe('1.234')).toBe(1234)
    expect(numeroDe('18000.50')).toBe(18000.5)
    expect(numeroDe('')).toBeNull()
    expect(numeroDe('abc')).toBeNull()
  })
  it('la misma comprobación de NIF que la base', () => {
    expect(nifValido('12345678Z')).toBe(true)
    expect(nifValido(' 12.345.678-z ')).toBe(true)
    expect(nifValido('12345678A')).toBe(false)
    expect(nifValido('X1234567L')).toBe(true)
    expect(nifValido('1234Z')).toBe(false)
  })
})

describe('ALT1b · salario y pagas', () => {
  it('al mes: lo guardado es lo escrito y el año sale de las pagas', () => {
    const s = salarioDe(base({ salario: '1.200,00', periodo: 'mes', pagas: '14', prorrateadas: 'no' }))
    expect(s?.guardado).toEqual({ importe: 1200, periodicidad: 'mes' })
    expect(s?.anual).toBe(16800)
  })
  it('prorrateadas: el año son doce meses', () => {
    expect(salarioDe(base({ salario: '1400', periodo: 'mes', pagas: '14', prorrateadas: 'si' }))?.anual).toBe(16800)
  })
  it('al año: se reparte por paga, o por mes si van prorrateadas', () => {
    expect(salarioDe(base({ salario: '16.800', periodo: 'ano', pagas: '14', prorrateadas: 'no' }))?.guardado).toEqual({ importe: 1200, periodicidad: 'paga' })
    expect(salarioDe(base({ salario: '16.800', periodo: 'ano', pagas: '14', prorrateadas: 'si' }))?.guardado).toEqual({ importe: 1400, periodicidad: 'mes' })
    expect(salarioDe(base({ salario: '12.000', periodo: 'ano', pagas: '12' }))?.guardado).toEqual({ importe: 1000, periodicidad: 'mes' })
  })
  it('al año sin pagas no se puede repartir', () => {
    expect(salarioDe(base({ salario: '16800', periodo: 'ano' }))).toBeNull()
    expect(fallosDe(base({ salario: '16800', periodo: 'ano' }), null).map((f) => f.campo)).toContain('pagas')
  })
})

describe('ALT1b · jornada parcial', () => {
  it('con el convenio, la completa son las horas al día por cinco', () => {
    expect(horasCompletas(base(), 8)).toBe(40)
    expect(coeficiente(base({ horasSemana: '20' }), 40)).toBe(0.5)
  })
  it('sin convenio pide las horas de la completa', () => {
    expect(fallosDe(base({ jornada: 'parcial', horasSemana: '20' }), null).map((f) => f.campo)).toContain('horasCompleta')
    expect(fallosDe(base({ jornada: 'parcial', horasSemana: '20', horasCompleta: '40' }), null)).toEqual([])
    expect(fallosDe(base({ jornada: 'parcial', horasSemana: '40' }), 8).map((f) => f.campo)).toContain('horasSemana')
  })
})

describe('ALT1b · lo obligatorio', () => {
  it('lo mínimo no falla; sin NIF, nombre, alta o jornada, sí', () => {
    expect(fallosDe(base(), null)).toEqual([])
    const f = fallosDe(base({ nombre: '', nif: '', alta: '', jornada: '' }), null).map((x) => x.campo)
    expect(f).toEqual(expect.arrayContaining(['nombre', 'nif', 'alta', 'jornada']))
  })
  it('NIF malo, fin antes del alta, indefinido con fin', () => {
    expect(fallosDe(base({ nif: '12345678A' }), null).map((f) => f.campo)).toContain('nif')
    expect(fallosDe(base({ tipo: 'temporal', fin: '2027-01-01' }), null).map((f) => f.campo)).toContain('fin')
    expect(fallosDe(base({ fin: '2027-12-31' }), null).map((f) => f.campo)).toContain('fin')
  })
})

describe('ALT1b · qué faltaría', () => {
  it('lo mínimo falta casi todo, y las pagas cuentan', () => {
    const f = faltaDe(base())
    expect(f.seguridadSocial).toEqual(['afiliación', 'grupo de cotización', 'ocupación', 'cuenta de cotización'])
    expect(f.nomina).toContain('pagas')
    expect(f.pago).toEqual(['IBAN'])
    expect(totalFalta(f)).toBe(f.seguridadSocial.length + f.sepe.length + f.nomina.length + f.irpf.length + f.pago.length)
  })
  it('con todo relleno no falta nada', () => {
    const b = base({ naf: '281234567890', grupo: '5', cno: '5110', cuentaCotizacion: '28/123', nivelFormativo: 'Secundarios', poblacion: 'Madrid', domicilio: 'Calle Inventada 1',
      convenio: 'HOST', categoria: 'Camarero', salario: '1200', pagas: '14', irpf: 'ahora', situacionFamiliar: '3', iban: 'ES9121000418450200051332' })
    expect(totalFalta(faltaDe(b))).toBe(0)
  })
})

describe('ALT1b · lo que se manda a la base', () => {
  it('lo mínimo, sin campos vacíos', () => {
    const c = cargaDe(base(), { centroId: null, convenioHorasDia: null }) as Record<string, Record<string, unknown>>
    expect(c.contrato).toEqual({ clave: '100', fecha_alta: '2027-02-01' })
    expect(c.condicion).toEqual({ jornada: 'completa' })
    expect(c).not.toHaveProperty('salario')
    expect(c).not.toHaveProperty('irpf')
    expect(c).not.toHaveProperty('iban')
  })
  it('entera: pagas, motivo del temporal, salario, 145 y reingreso', () => {
    const b = base({ tipo: 'temporal', motivo: 'previsible', fin: '2027-04-01', salario: '1.200,00', pagas: '14', prorrateadas: 'no', irpf: 'ahora', situacionFamiliar: '2', nifConyuge: '12345678Z', iban: 'ES91 2100 0418 4502 0005 1332', centro: 'c1' })
    const c = cargaDe(b, { centroId: 'c1', convenioHorasDia: 8, reingreso: true }) as Record<string, Record<string, unknown> | string | boolean>
    expect(c.centro).toBe('c1'); expect(c.reingreso).toBe(true)
    expect(c.contrato).toEqual({ clave: '402', fecha_alta: '2027-02-01', fecha_fin: '2027-04-01', motivo_temporal: 'previsible' })
    expect(c.condicion).toMatchObject({ pagas: 14, pagas_prorrateadas: false })
    expect(c.salario).toEqual({ importe: 1200, periodicidad: 'mes' })
    expect(c.irpf).toMatchObject({ situacion_familiar: 2, nif_conyuge: '12345678Z' })
  })
  it('el motivo solo viaja en las claves de producción', () => {
    const c = cargaDe(base({ motivo: 'previsible' }), { centroId: null, convenioHorasDia: null }) as Record<string, Record<string, unknown>>
    expect(c.contrato).not.toHaveProperty('motivo_temporal')
  })
})

describe('ALT1b · lo que se dice al acabar', () => {
  it('empieza o está de alta, y qué falta para la Seguridad Social', () => {
    const falta = { seguridad_social: [{ nombre: 'Número de afiliación' }, { nombre: 'Ocupación' }] }
    expect(resultadoDe('Ana', 'Empresa A', '2027-02-01', '2026-12-27', falta)).toBe('Ana empieza el 1 de febrero de 2027 en Empresa A. Falta para la Seguridad Social: número de afiliación, ocupación.')
    expect(resultadoDe('Ana', 'Empresa A', '2026-12-01', '2026-12-27', { seguridad_social: [] })).toContain('está de alta desde el 1 de diciembre de 2026')
  })
})

describe('ALT1b · activo hoy (regla 9: el desglose suma el total)', () => {
  const hoy = '2026-12-27'
  const gente = [
    { active: true, startDate: '2026-01-01' }, { active: true, startDate: '' }, { active: true, startDate: '2026-12-27' },
    { active: true, startDate: '2027-02-01' }, { active: false, startDate: '2025-01-01' },
  ]
  it('cada persona es una sola cosa', () => {
    expect(gente.map((p) => situacionHoy(p, hoy))).toEqual(['activo', 'activo', 'activo', 'empieza', 'baja'])
  })
  it('activos + empiezan + bajas = total', () => {
    const r = resumenPlantilla(gente, hoy)
    expect(r).toEqual({ total: 5, activos: 3, empiezan: 1, bajas: 1 })
    expect(r.activos + r.empiezan + r.bajas).toBe(r.total)
  })
})

describe('el alta nueva · duración, 145 y bloques', () => {
  it('el fin sale de los meses y días, y lo escrito manda', () => {
    const t = base({ tipo: 'temporal', alta: '2027-02-01' })
    expect(finDe({ ...t, meses: '6' })).toBe('2027-07-31')
    expect(finDe({ ...t, meses: '3', dias: '10' })).toBe('2027-05-10')
    expect(finDe({ ...t, dias: '1' })).toBe('2027-02-01')
    expect(finDe({ ...t, alta: '2027-08-31', meses: '6' })).toBe('2028-02-29')
    expect(finDe({ ...t, meses: '6', fin: '2027-03-01' })).toBe('2027-03-01')
    expect(finDe({ ...t, tipo: 'indefinido', meses: '6' })).toBe('')
    expect(cargaDe({ ...t, jornada: 'completa', meses: '6' }, { centroId: null, convenioHorasDia: null }).contrato).toMatchObject({ fecha_fin: '2027-07-31' })
  })
  it('antigüedad y discapacidad se mandan', () => {
    const d = cargaDe(base({ antiguedad: '2026-01-01', discapacidad: '33' }), { centroId: null, convenioHorasDia: null })
    expect(d.discapacidad).toBe('33')
    expect(d.contrato).toMatchObject({ antiguedad: '2026-01-01' })
  })
  it('el 145 entero se manda, y sin situación familiar se pide en vez de perderlo', () => {
    const x = base({ irpf: 'ahora', hijos: [{ nacimiento: '2020', adopcion: '', discapacidad: '33', ayuda: false, entero: true }], vivienda: true, pension: '1.200,00' })
    expect(fallosDe(x, null).map((f) => f.campo)).toContain('situacionFamiliar')
    const d = cargaDe({ ...x, situacionFamiliar: '3' }, { centroId: null, convenioHorasDia: null })
    expect(d.irpf).toEqual({ situacion_familiar: 3, prestamo_vivienda: true, pension_compensatoria: 1200, hijos: [{ nacimiento: '2020', discapacidad: '33', entero: true }] })
    expect(cargaDe({ ...x, irpf: 'despues' }, { centroId: null, convenioHorasDia: null })).not.toHaveProperty('irpf')
  })
  it('cuántos faltan en cada bloque suma lo de los trámites', () => {
    const f = faltaDe(base())
    expect(Object.values(faltaPorBloque(f)).reduce((a, b) => a + b, 0)).toBe(totalFalta(f)) // con la fecha de alta puesta, todo lo que falta está en algún bloque
    expect(bloqueDe(['nombre', 'iban'])).toBe('cobro')
  })
})

describe('ALT1c · lo plegado', () => {
  const ctx = { centroId: null } as unknown as Parameters<typeof cargaDe>[1]
  it('sin rellenar no se manda nada de ello', () => {
    const c = cargaDe(base(), ctx)
    for (const k of ['via', 'cobro', 'conceptos', 'apellido1', 'foto', 'autonomo']) expect(c).not.toHaveProperty(k)
    expect(c.condicion).toEqual({ jornada: 'completa' })
    expect(c.contrato).toEqual({ clave: '100', fecha_alta: '2027-02-01' })
  })
  it('lo escrito llega con los nombres que lee la base', () => {
    const semana = VACIO.semana.map((d, i) => (i === 0 ? { ...d, md: '09:00', mh: '13:00' } : d))
    const c = cargaDe(base({
      via: 'Calle', viaNumero: '1', apellido1: 'Inventada', noResidente: 'no', sepePresentado: '2027-02-02', semana,
      bonificaciones: [{ texto: ' Inventada ', desde: '' }, { texto: '', desde: '' }], pluriempleo: 'si', irpfMin: '2,5',
      conceptos: [{ nombre: 'Plus inventado', importe: '1.000,50', periodicidad: 'mes' }],
    }), ctx) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(c.via).toEqual({ tipo: 'Calle', numero: '1' })
    expect(c.apellido1).toBe('Inventada')
    expect(c.no_residente).toBe(false)
    expect(c.contrato.sepe_presentado_el).toBe('2027-02-02')
    expect(c.condicion.horario).toEqual({ '1': { m: ['09:00', '13:00'] } })
    expect(c.condicion.bonificaciones).toEqual([{ texto: 'Inventada' }])
    expect(c.condicion.pluriempleo).toBe(true)
    expect(c.condicion.irpf_min_pct).toBe('2.5')
    expect(c.conceptos).toEqual([{ nombre: 'Plus inventado', importe: '1000.5', periodicidad: 'mes' }])
  })
  it('avisa de lo mal escrito', () => {
    const campos = fallosDe(base({
      irpfMin: '30', irpfMax: '10', conceptos: [{ nombre: '', importe: '10', periodicidad: 'mes' }],
      semana: VACIO.semana.map((d, i) => (i === 0 ? { ...d, td: '16:00' } : d)),
    }), null).map((f) => f.campo)
    expect(campos).toEqual(expect.arrayContaining(['irpfMax', 'conceptos', 'horario']))
  })
  it('el banco sale del IBAN español', () => {
    expect(bancoDeIban('ES00 0000 0000 0000 0000 0000')).toBe('')
    expect(bancoDeIban('ES00 2100 0000 0000 0000 0000')).toBe('CaixaBank')
  })
})
