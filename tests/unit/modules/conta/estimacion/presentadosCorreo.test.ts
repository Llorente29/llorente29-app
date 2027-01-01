// T130 (1/01) · Los 130 presentados desde el correo del despacho: separar el 130 del resumen de declaraciones, de quién es y qué adjuntos se miran.
// Datos INVENTADOS, con la forma del PDF de verdad (la hoja de presentación, el modelo, y detrás los demás modelos del trimestre).
import { describe, expect, it } from 'vitest'
import type { PaginaTexto, Trozo } from '@/modules/conta/estimacion/justificante130'
import { leerJustificante130 } from '@/modules/conta/estimacion/justificante130'
import { busquedas, elegirAdjuntos, leerPdf, loMandaElDespacho, paraGuardar } from '../../../../../supabase/functions/conta-presentados-correo/correo'

const tz = (x: number, y: number, str: string): Trozo => ({ x, y, str })
const pag = (...trozos: Trozo[]): PaginaTexto => ({ trozos })

const portada = pag(tz(50, 800, 'Resumen de declaraciones'), tz(50, 700, '130'), tz(90, 700, '2030 3T'), tz(300, 700, '303'), tz(50, 690, '12345678Z'))
const hoja = (modelo: string, csv: string, fecha = '20-10-2030 a las 17:42:06') => pag(
  tz(60, 800, 'INFORMACIÓN DE LA PRESENTACIÓN DE LA DECLARACIÓN'), tz(300, 790, `Modelo ${modelo}`),
  tz(62, 683, 'Presentación realizada el:'), tz(185, 683, fecha),
  tz(62, 643, 'Código Seguro de Verificación:'), tz(211, 643, csv), tz(62, 623, 'Número de justificante:'), tz(173, 623, '1300000000001'),
  // Quien lo presenta no es quien declara: el colaborador social sale en la hoja.
  tz(62, 553, 'NIF Presentador:'), tz(143, 553, '00000000T'))
const modelo130 = (periodo = '3T') => pag(
  tz(206, 777, 'Pago fraccionado'), tz(524, 778, '130'), tz(55, 732, '12345678Z'), tz(427, 730, '2030'), tz(535, 730, periodo),
  tz(464, 606, '01'), tz(522, 604, '1.000,00'), tz(464, 594, '02'), tz(522, 592, '400,10'), tz(464, 582, '03'), tz(522, 580, '599,90'),
  tz(464, 570, '04'), tz(522, 568, '119,98'), tz(464, 546, '05'), tz(522, 545, '20,00'), tz(464, 498, '07'), tz(522, 496, '99,98'),
  tz(464, 389, '12'), tz(522, 388, '99,98'), tz(464, 365, '14'), tz(522, 365, '99,98'), tz(464, 305, '17'), tz(522, 305, '99,98'), tz(464, 269, '19'), tz(522, 269, '99,98'))
const modelo303 = pag(tz(50, 700, 'Impuesto sobre el Valor Añadido'), tz(400, 600, '01'), tz(450, 600, '7.000,00'), tz(55, 590, '12345678Z'), tz(427, 730, '2030'), tz(535, 730, '3T'))

describe('leerPdf', () => {
  it('del resumen, solo el 130, con sus páginas y el NIF de quien declara', () => {
    const { leidos, malos } = leerPdf([portada, hoja('303', 'PRUEBA0000000303'), modelo303, hoja('130', 'PRUEBA0000000130'), modelo130(), hoja('111', 'PRUEBA0000000111'), pag(tz(50, 700, 'Retenciones'))])
    expect(malos).toEqual([])
    expect(leidos).toHaveLength(1)
    expect(leidos[0].paginas).toEqual([3, 4])
    expect(leidos[0].j).toMatchObject({ csv: 'PRUEBA0000000130', nifDeclarante: '12345678Z', ejercicio: 2030, trimestre: 3, presentadoEl: '2030-10-20', hora: '17:42:06' })
  })

  it('dos 130 en el mismo PDF son dos', () => {
    const { leidos } = leerPdf([hoja('130', 'PRUEBA0000000001', '20-07-2030 a las 10:00:00'), modelo130('2T'), hoja('130', 'PRUEBA0000000002'), modelo130('3T')])
    expect(leidos.map((x) => [x.j.csv, x.j.trimestre, x.paginas])).toEqual([['PRUEBA0000000001', 2, [0, 1]], ['PRUEBA0000000002', 3, [2, 3]]])
  })

  it('un borrador no es un presentado, y una hoja sin su modelo se dice', () => {
    expect(leerPdf([modelo130()])).toEqual({ leidos: [], malos: [] })
    expect(leerPdf([hoja('130', 'PRUEBA0000000001'), hoja('303', 'PRUEBA0000000303'), modelo303]).malos).toHaveLength(1)
  })

  it('la pantalla lee el 130 aunque el 303 vaya delante', () => {
    expect(leerJustificante130([hoja('303', 'PRUEBA0000000303'), modelo303, hoja('130', 'PRUEBA0000000130'), modelo130()]).casillas['01']).toBe(100000)
  })

  it('una cifra escrita de otra forma no pasa por casilla vacía', () => {
    const con = (...t: Trozo[]) => leerPdf([hoja('130', 'PRUEBA0000000130'), { trozos: [...modelo130().trozos, ...t] }])
    expect(con(tz(464, 522, '06'), tz(522, 521, '−12,00')).malos).toHaveLength(1)
    expect(con(tz(464, 522, '06'), tz(522, 521, '12,00-')).malos).toHaveLength(1)
    expect(con(tz(464, 522, '06'), tz(515, 521, '-'), tz(522, 521, '0,00')).malos).toHaveLength(1)
    expect(con(tz(464, 377, '13'), tz(522, 377, '5,00')).malos[0]).toContain('14 ≠ 12 − 13')
    expect(con(tz(70, 560, 'máximo: 999,99 euros')).leidos).toHaveLength(1)
  })

  it('la hoja de uno y el modelo de otro no se mezclan', () => {
    const conNumero = (n: string) => ({ trozos: [...modelo130().trozos, tz(398, 675, `Número justificante: ${n}`)] })
    expect(leerPdf([hoja('130', 'PRUEBA0000000130'), conNumero('1300000000001')]).leidos).toHaveLength(1)
    expect(leerPdf([hoja('130', 'PRUEBA0000000130'), conNumero('1300000000002')]).malos[0]).toContain('no son del mismo 130')
    expect(leerPdf([hoja('130', 'PRUEBA0000000130'), modelo130(), modelo130('2T')]).malos[0]).toContain('más de una página')
  })

  it('se entrega en euros, con las 19 casillas', () => {
    const d = paraGuardar(leerPdf([hoja('130', 'PRUEBA0000000130'), modelo130()]).leidos[0].j) as { nif: string; casillas: Record<string, number> }
    expect(d.nif).toBe('12345678Z')
    expect(Object.keys(d.casillas)).toHaveLength(19)
    expect(d.casillas).toMatchObject({ '02': 400.1, '03': 599.9, '05': 20, '06': 0, '19': 99.98 })
  })
})

describe('elegirAdjuntos', () => {
  const a = (nombre: string, tamano = 1000) => ({ id: nombre, nombre, tipo: 'type/subtype', tamano })
  it('primero el resumen y los que dicen 130; los demás PDF, solo por si acaso', () => {
    const r = elegirAdjuntos([a('logo.png'), a('Modelo 303 2030.pdf'), a('Modelo 130 2030.pdf'), a('Resumen_de_declaraciones_2030_X.PDF'), a('Factura 2130.pdf'), a('enorme 130.pdf', 99_000_000)])
    expect(r.primero.map((x) => x.nombre)).toEqual(['Modelo 130 2030.pdf', 'Resumen_de_declaraciones_2030_X.PDF'])
    expect(r.despues.map((x) => x.nombre)).toEqual(['Modelo 303 2030.pdf', 'Factura 2130.pdf'])
  })
  it('busca desde la fecha que se le dice, y solo lo que manda el despacho', () => {
    for (const q of busquedas('2026-04-01', 'Contacto@ejemplo.invalid')) expect(q).toMatch(/from:ejemplo\.invalid after:2026\/04\/01$/)
    // Gmail busca por palabras enteras: «130» no encuentra «M130 3T 2026.pdf».
    expect(busquedas('2026-04-01', 'Contacto@ejemplo.invalid').some((q) => q.startsWith('filename:M130 '))).toBe(true)
  })
  it('un correo de otro no vale, aunque se parezca', () => {
    const b = 'contacto@ejemplo.invalid'
    expect(loMandaElDespacho('Fiscal <fiscal@ejemplo.invalid>', b)).toBe(true)
    expect(loMandaElDespacho('fiscal@ejemplo.invalid', b)).toBe(true)
    expect(loMandaElDespacho('"fiscal@ejemplo.invalid" <otro@fuera.invalid>', b)).toBe(false)
    expect(loMandaElDespacho('Otro <otro@noejemplo.invalid>', b)).toBe(false)
    expect(loMandaElDespacho('Otro <otro@gmail.com>', 'despacho@gmail.com')).toBe(false)
    expect(loMandaElDespacho(null, b)).toBe(false)
  })
})
