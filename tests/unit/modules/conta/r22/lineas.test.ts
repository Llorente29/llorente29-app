// tests/unit/modules/conta/r22/lineas.test.ts
//
// R22c · El nombre de cada línea de la factura de QBO (Julio, 28/11): cada concepto de la tabla con su mes (QBO cobra a
// mes vencido), el mes que dice el texto, lo de fuera de la tabla con el título de Cegid y sin mes, lo que no tiene
// título (a «Para mirar»), el agrupado de la gestión laboral por trabajador (con sus avisos), el IBAN oculto y lo que
// la factura saca de lo que lee la página. Datos inventados (T11), con la forma de los textos reales de noviembre
// (medidos el 28/11 en producción: «GESTION LABORAL <NOMBRE>», «GESTORIA MENSUAL · Cuota octubre 2026»,
// «(GESTION LABORAL HASTA 15 EMPLEADOS)», «GESTION LABORAL (2)», dos nombres con «-» o « Y »…).

import { describe, expect, it } from 'vitest'
import { avisoDeTrabajador, filasDeFactura, trabajadoresDe, fraseNormal, mesDelServicio, mesDelTexto, nombreDeLinea, nombreNormal, SERVICIOS_QBO, textoSinCliente, trabajadorDe } from '@/modules/conta/gestoria/r22/lineas'
import { datosDeLaRevision } from '@/modules/conta/gestoria/r22/deLaPagina'
import { CONCEPTOS_APROBADOS } from '../../../../../supabase/functions/_shared/cegidMandar'
import { ibanOculto } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const MES = '2026-11'
const titulos = new Map<string, string | null>([['0022', 'CONSULTA Y ALTA DE AUTONOMO'], ['0018', 'Recargo Aplicado cobro devuelto'], ['0038', 'TRAMITE'], ['0039', 'OTROS TRÁMITES Y GESTIONES']])
const nombre = (concepto: string, texto: string, cliente: string | null = null) => nombreDeLinea({ concepto, texto, baseCent: 1000 }, MES, titulos, cliente)

describe('R22c · el nombre de cada línea', () => {
  it('cada concepto de la tabla aprobada, con su nombre y el mes de antes del de la factura', () => {
    expect(mesDelServicio('2026-11')).toBe('2026-10')
    expect(mesDelServicio('2027-01')).toBe('2026-12')
    expect(nombre('00001', 'GESTORIA MENSUAL EMPRESA DE PRUEBA SL')).toEqual({ nombre: 'Gestoría mensual', mes: '2026-10', conocido: true, aviso: null })
    expect(nombre('0008', 'GESTION LABORAL TRABAJADOR UNO')).toMatchObject({ nombre: 'Gestión laboral', mes: '2026-10' })
    expect(nombre('0016', 'CONTASIMPLE SOFTWARE')).toMatchObject({ nombre: 'Contasimple', mes: '2026-10' })
    expect(nombre('0021', 'Vigilancia de Notificaciones')).toMatchObject({ nombre: 'Vigilancia de notificaciones', mes: '2026-10' })
    expect(nombre('0034', 'Oficina Virtual Mensual')).toMatchObject({ nombre: 'Oficina virtual', mes: '2026-10' })
    // Los nombres salen de la tabla aprobada (un solo sitio).
    for (const [codigo, s] of Object.entries(SERVICIOS_QBO)) expect(Object.values(CONCEPTOS_APROBADOS).find((c) => c.codigo === codigo)?.nombre).toBe(s.nombre)
  })
  it('el mes que dice el texto manda: «Cuota agosto 2026», «… OCTUBRE», «(OCTUBRE EN NOVIEMBRE)»; un mes en medio no cuenta', () => {
    expect(nombre('00001', 'GESTORIA MENSUAL · Cuota agosto 2026').mes).toBe('2026-08')
    expect(mesDelTexto('GESTION LABORAL TRABAJADOR UNO Y TRABAJADOR DOS OCTUBRE', MES)).toBe('2026-10')
    expect(mesDelTexto('GESTION LABORAL Trabajadora Uno Prueba (OCTUBRE EN NOVIEMBRE)', MES)).toBe('2026-10')
    expect(mesDelTexto('SERVICIOS CONTABLES MES DE DICIEMBRE', '2027-01')).toBe('2026-12')
    expect(mesDelTexto('GESTION LABORAL MARIA ABRIL PRUEBA', MES)).toBeNull()
    expect(mesDelTexto('GESTORIA MENSUAL', MES)).toBeNull()
  })
  it('fuera de la tabla: el título del concepto en Cegid, en formato normal y sin mes', () => {
    expect(nombre('0022', 'Consulta y alta de autónomo')).toEqual({ nombre: 'Consulta y alta de autónomo', mes: null, conocido: false, aviso: null })
    expect(nombre('0018', 'Recargo por cobro devuelto')).toMatchObject({ nombre: 'Recargo aplicado cobro devuelto', mes: null, aviso: null })
    expect(nombre('0038', 'TRAMITE CERTIFICADO')).toMatchObject({ nombre: 'Trámite', mes: null })
    expect(nombre('0039', 'ALTA VAT EMPRESA DE PRUEBA SL', 'EMPRESA DE PRUEBA SL')).toMatchObject({ nombre: 'Otros trámites y gestiones', mes: null, aviso: null })
  })
  it('sin título en Cegid: el texto sin el nombre del cliente, con mayúscula inicial, y a «Para mirar»', () => {
    expect(nombre('0099', 'MANTENIMIENTO DE EMPRESA DE PRUEBA SL', 'EMPRESA DE PRUEBA SL')).toEqual({ nombre: 'Mantenimiento', mes: null, conocido: false, aviso: 'sin_servicio' })
    expect(textoSinCliente('TRÁMITE AYUDA COMUNIDAD - CLIENTE PRUEBA', 'CLIENTE PRUEBA')).toBe('Trámite ayuda comunidad')
    expect(fraseNormal('GESTION DE VIGILANCIA')).toBe('Gestión de vigilancia')
  })
})

describe('R22c · la gestión laboral, por trabajador', () => {
  it('el trabajador: el texto sin «GESTION LABORAL», en formato normal; el que ya mezcla mayúsculas, tal cual', () => {
    expect(trabajadorDe('GESTION LABORAL TRABAJADOR UNO DE LA PRUEBA')).toBe('Trabajador Uno de la Prueba')
    expect(trabajadorDe('GESTIÓN LABORAL ÁNGEL PRUEBA NÚÑEZ')).toBe('Ángel Prueba Núñez')
    expect(trabajadorDe('GESTION LABORAL Trabajadora Uno Prueba (OCTUBRE EN NOVIEMBRE)')).toBe('Trabajadora Uno Prueba')
    expect(trabajadorDe('GESTION LABORAL prueba trabajador')).toBe('Prueba Trabajador')
    expect(nombreNormal('ANA DEL PRUEBA Y OTRA')).toBe('Ana del Prueba y Otra')
  })
  it('sin nombre de trabajador o con dos en la misma línea: a «Para mirar»', () => {
    expect(avisoDeTrabajador(trabajadorDe('(GESTION LABORAL HASTA 15 EMPLEADOS)'), null)).toBe('sin_trabajador')
    expect(avisoDeTrabajador(trabajadorDe('GESTION LABORAL (2)'), null)).toBe('sin_trabajador')
    expect(avisoDeTrabajador(trabajadorDe('GESTION LABORAL EMPRESA DE PRUEBA SL'), 'EMPRESA DE PRUEBA SL')).toBe('sin_trabajador')
    expect(avisoDeTrabajador(trabajadorDe('GESTION LABORAL Uno Prueba-DOS PRUEBA'), null)).toBe('dos_trabajadores')
    expect(avisoDeTrabajador(trabajadorDe('GESTION LABORAL UNO PRUEBA Y DOS PRUEBA OCTUBRE'), null)).toBe('dos_trabajadores')
    expect(avisoDeTrabajador(trabajadorDe('GESTION LABORAL TRABAJADOR UNO'), null)).toBeNull()
  })
  it('un grupo «Gestión laboral · mes» sin importes y un trabajador por línea; el suelto con otro mes, en su propio grupo', () => {
    const fs = filasDeFactura([
      { clave: 'a', concepto: '00001', texto: 'GESTORIA MENSUAL', baseCent: 5000 },
      { clave: 'b', concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR UNO', baseCent: 1000 },
      { clave: 'c', concepto: '0008', texto: 'GESTION LABORAL TRABAJADORA DOS', baseCent: 1000 },
      { clave: 'd', concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR TRES SEPTIEMBRE', baseCent: 2000 },
    ], MES, titulos, 'CLIENTE PRUEBA')
    expect(fs.map((f) => f.fila)).toEqual([
      { tipo: 'linea', nombre: 'Gestoría mensual', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 5000, importeCent: 5000 },
      { tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores: [
        { nombre: 'Trabajador Uno', cantidad: 1, precioCent: 1000, importeCent: 1000 }, { nombre: 'Trabajadora Dos', cantidad: 1, precioCent: 1000, importeCent: 1000 }] },
      { tipo: 'grupo', nombre: 'Gestión laboral', mes: 'septiembre 2026', explicacion: null, trabajadores: [{ nombre: 'Trabajador Tres', cantidad: 1, precioCent: 2000, importeCent: 2000 }] },
    ])
    expect(fs[1].claves).toEqual(['b', 'c'])
    expect(fs.flatMap((f) => f.avisos)).toEqual([])
  })
  it('la explicación, solo si «Tarifa y paquetes» la tiene; el orden de la tabla; dos líneas iguales, las dos y a «Para mirar»', () => {
    const fs = filasDeFactura([
      { clave: 'a', concepto: '0021', texto: 'Vigilancia de Notificaciones EMPRESA UNO', baseCent: 1000 },
      { clave: 'b', concepto: '0021', texto: 'Vigilancia de Notificaciones EMPRESA DOS', baseCent: 1000 },
      { clave: 'c', concepto: '0008', texto: 'GESTION LABORAL (2)', baseCent: 2000 },
    ], MES, titulos, null, new Map([['gestion_laboral', 'Nóminas y seguros sociales']]))
    expect(fs.map((f) => f.fila.explicacion)).toEqual(['Nóminas y seguros sociales', null, null])
    expect(fs.map((f) => `${f.fila.nombre} · ${f.fila.mes}`)).toEqual(['Gestión laboral · octubre 2026', 'Vigilancia de notificaciones · octubre 2026', 'Vigilancia de notificaciones · octubre 2026'])
    expect(fs.flatMap((f) => f.avisos.map((a) => [a.clave, a.tipo]))).toEqual([['c', 'sin_trabajador'], ['b', 'iguales']])
  })
})

describe('R22d · una línea de laboral con varios trabajadores, uno por línea', () => {
  const laboral = (texto: string, baseCent: number, clave = 'x') => ({ clave, concepto: '0008', texto, baseCent })
  const grupo = (fs: ReturnType<typeof filasDeFactura>) => fs.find((f) => f.fila.tipo === 'grupo')!
  const trabajadores = (fs: ReturnType<typeof filasDeFactura>) => { const g = grupo(fs).fila; return g.tipo === 'grupo' ? g.trabajadores : [] }

  it('dos personas con « Y », en partes iguales: dos líneas de 20,00 en el grupo de su mes, sin aviso', () => {
    const fs = filasDeFactura([laboral('GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS OCTUBRE', 4000, 'a'), laboral('GESTION LABORAL TRABAJADOR TRES', 2000, 'b')], MES, titulos, 'CLIENTE PRUEBA')
    expect(fs).toHaveLength(1)
    expect(grupo(fs).fila).toMatchObject({ tipo: 'grupo', nombre: 'Gestión laboral', mes: 'octubre 2026' })
    expect(trabajadores(fs)).toEqual([
      { nombre: 'Trabajador Uno', cantidad: 1, precioCent: 2000, importeCent: 2000 },
      { nombre: 'Trabajadora Dos', cantidad: 1, precioCent: 2000, importeCent: 2000 },
      { nombre: 'Trabajador Tres', cantidad: 1, precioCent: 2000, importeCent: 2000 }])
    expect(grupo(fs).claves).toEqual(['a', 'a', 'b'])
    expect(grupo(fs).partidas).toEqual({ a: 2 })
    expect(fs.flatMap((f) => f.avisos)).toEqual([])
  })
  it('tres personas con «,», « E » y «/»: tres líneas iguales; el total no cambia al céntimo', () => {
    for (const texto of ['GESTION LABORAL ANA UNO PRUEBA, LUIS DOS PRUEBA Y EVA TRES PRUEBA', 'GESTION LABORAL Ana Uno / Luis Dos / Eva Tres', 'GESTION LABORAL ANA UNO, LUIS DOS E IVAN TRES']) {
      const fs = filasDeFactura([laboral(texto, 6000)], MES, titulos, null)
      const ts = trabajadores(fs)
      expect(ts.map((t) => [t.cantidad, t.precioCent, t.importeCent])).toEqual([[1, 2000, 2000], [1, 2000, 2000], [1, 2000, 2000]])
      expect(ts.reduce((t, x) => t + x.importeCent, 0)).toBe(6000)
      expect(fs.flatMap((f) => f.avisos)).toEqual([])
    }
    expect(trabajadoresDe('Ana Uno Prueba, Luis Dos Prueba y Eva Tres Prueba', 6000, null)).toEqual(['Ana Uno Prueba', 'Luis Dos Prueba', 'Eva Tres Prueba'])
    expect(trabajadoresDe('Ana Uno / Luis Dos / Eva Tres', 6000, null)).toEqual(['Ana Uno', 'Luis Dos', 'Eva Tres'])
  })
  it('si no se reparte en partes iguales al céntimo: no se parte y va a «Para mirar»', () => {
    expect(trabajadoresDe('Ana Uno y Luis Dos', 4001, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno, Luis Dos y Eva Tres', 4000, null)).toBeNull()
    const fs = filasDeFactura([laboral('GESTION LABORAL ANA UNO, LUIS DOS Y EVA TRES', 4000)], MES, titulos, null)
    expect(trabajadores(fs)).toEqual([{ nombre: 'Ana Uno, Luis Dos y Eva Tres', cantidad: 1, precioCent: 4000, importeCent: 4000 }])
    expect(grupo(fs).partidas).toBeUndefined()
    expect(fs.flatMap((f) => f.avisos.map((a) => a.tipo))).toEqual(['dos_trabajadores'])
  })
  it('el troceo dudoso no se parte: un apellido con «Y», una sola palabra, un «-», una empresa o el cliente', () => {
    // «José Ortega y Gasset» es una persona: la «parte» de después es una sola palabra.
    expect(trabajadoresDe(trabajadorDe('GESTION LABORAL JOSE ORTEGA Y GASSET'), 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana y Luis', 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno Prueba-Luis Dos Prueba', 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno Prueba -luis Dos y Eva Tres', 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno y Logistica de Prueba SL', 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno y Talleres de Prueba', 4000, 'TALLERES DE PRUEBA')).toBeNull()
    expect(trabajadoresDe('Ana Uno y Hasta 15 Empleados', 4000, null)).toBeNull()
    expect(trabajadoresDe('Ana Uno (2) y Luis Dos', 4000, null)).toBeNull()
    expect(trabajadoresDe('Trabajador Uno', 2000, null)).toBeNull()
    const fs = filasDeFactura([laboral('GESTION LABORAL JOSE ORTEGA Y GASSET', 4000)], MES, titulos, null)
    expect(trabajadores(fs)).toHaveLength(1)
    expect(fs.flatMap((f) => f.avisos.map((a) => a.tipo))).toEqual(['dos_trabajadores'])
    // « E » también avisa si no se parte.
    expect(avisoDeTrabajador('Ana e Luis', null)).toBe('dos_trabajadores')
  })
})

describe('R22c · el pago', () => {
  it('el IBAN oculto con el país real de la cuenta del mandato', () => {
    expect(ibanOculto('ES', '34')).toBe('IBAN ES•• •••• •••• •••• •••• ••34')
    expect(ibanOculto('be', '0012')).toBe('IBAN BE•• •••• •••• •••• •••• 0012')
    expect(ibanOculto(null, '7')).toBe('IBAN •••• •••• •••• •••• •••• •••7')
    expect(ibanOculto('DE', null)).toBeNull()
  })
  it('el día de cada cobro (GoCardless, el banco, la tarjeta), la cuenta de su mandato y la dirección de la ficha', () => {
    const de = datosDeLaRevision({
      cobros: [{ gcId: 'PM1', estado: 'paid_out', fecha: '2026-11-04', importe: 12.1, suscripcionId: 'SB1', mandatoId: 'MD1', motivo: null, descripcion: null }],
      mandatos: [{ gcId: 'MD1', gcClienteId: 'CU1', final: '34', pais: 'BE' }],
      fichas: [{ partyId: 'p1', nombre: 'Cliente Prueba', nif: null, direccion: 'Calle Prueba 1 · 28000 Madrid' }],
      codigoCliente: new Map([['p1', 101]]),
    }, [{ clave: 'mov:m1', fecha: '2026-11-10' }])
    expect(de.fecha('PM1', null)).toBe('2026-11-04')
    expect(de.fecha('PM9', 'mov:m1')).toBe('2026-11-10')
    expect(de.fecha('tpv:2026-11-05T08:37:18Z|10.00', 'tpv:2026-11-05T08:37:18Z|10.00')).toBe('2026-11-05')
    expect(de.cuenta('PM1')).toEqual({ pais: 'BE', final: '34' })
    expect(de.cuenta('PM9')).toBeNull()
    expect(de.direcciones.get(101)).toEqual(['Calle Prueba 1', '28000 Madrid'])
    // El código postal que ya va en la calle no se repite.
    const otra = datosDeLaRevision({ cobros: [], mandatos: [], fichas: [{ partyId: 'p2', nombre: 'Otro', nif: null, direccion: 'CALLE PRUEBA 2, CP 28000 · 28000' }], codigoCliente: new Map([['p2', 102]]) }, [])
    expect(otra.direcciones.get(102)).toEqual(['CALLE PRUEBA 2, CP 28000'])
  })
})
