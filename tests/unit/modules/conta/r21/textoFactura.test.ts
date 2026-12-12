// R21t · «Texto en la factura» (src/modules/conta/gestoria/r21/textoFactura.ts) y su viaje: la propuesta en el caso del paso 2
// (armar.ts), la línea de la factura de Sumied (r22/lineas.ts) y lo que va a ERP10 (cuerpoIncidencia). Los textos son los de
// GoCardless tal como vienen (sacados de lo leído el 12/12, sin nombres de personas ni de clientes; los de empresa, inventados).
import { describe, expect, it } from 'vitest'
import { avisoErp10, fraseConcepto, MAX_TEXTO_FACTURA, textoAGuardar, textoFacturaDe, textoLimpio } from '../../../../../src/modules/conta/gestoria/r21/textoFactura'
import { armarCasos, type EntradaArmar } from '../../../../../src/modules/conta/gestoria/r21/armar'
import { filasDeFactura } from '../../../../../src/modules/conta/gestoria/r22/lineas'
import { CONCEPTOS_CEGID, cuerpoIncidencia, type NoSale, type PlanMandar } from '../../../../../supabase/functions/_shared/cegidMandar'

describe('R21t · el texto de GoCardless, legible', () => {
  it('el caso de Julio: de mayúsculas a frase, Seguridad Social con mayúsculas y la fecha «17 11 26» a «17/11/26»', () => {
    expect(textoLimpio('APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26')).toBe('Aplazamiento de deuda Seguridad Social 17/11/26')
  })
  it('textos reales en mayúsculas: siglas, modelos y tildes de siempre', () => {
    expect(textoLimpio('CAMBIO DE TRAMO SEGURIDAD SOCIAL')).toBe('Cambio de tramo Seguridad Social')
    expect(textoLimpio('IS + CUENTAS ANUALES 2025+LEGALIZACION DE LIBROS')).toBe('IS + cuentas anuales 2025+legalización de libros')
    expect(textoLimpio('PRESENTACION Y APORTACION  M180 2025')).toBe('Presentación y aportación M180 2025')
    expect(textoLimpio('RENTA ANUAL AÑO 2025')).toBe('Renta anual año 2025')
    expect(textoLimpio('TRAMITE DE TARIFA PLANA')).toBe('Trámite de tarifa plana')
    expect(textoLimpio('NOTA SIMPLE REGISTRO MERCANTIL')).toBe('Nota simple Registro Mercantil')
    expect(textoLimpio('ALTA VAT INTRACOMUNITARIO EMPRESA DE PRUEBA SL')).toBe('Alta VAT intracomunitario empresa de prueba SL')
    expect(textoLimpio('TRÁMITE AYUDA COMUNIDAD DE MADRID')).toBe('Trámite ayuda Comunidad de Madrid')
  })
  it('un texto que no viene en mayúsculas se queda como está (solo sin espacios de más)', () => {
    expect(textoLimpio('Tramite de Aplazamiento de Deuda IVA 2024')).toBe('Tramite de Aplazamiento de Deuda IVA 2024')
    expect(textoLimpio('  Renovacion de   Certificado digital ')).toBe('Renovacion de Certificado digital')
    expect(textoLimpio('Diferencia Mes de Junio (12,10)')).toBe('Diferencia Mes de Junio (12,10)')
  })
  it('las fechas, solo si son claras: día de 1 a 31 y mes de 1 a 12', () => {
    expect(textoLimpio('CUOTA 17-11-2026')).toBe('Cuota 17/11/2026')
    expect(textoLimpio('CUOTA 5.3.26')).toBe('Cuota 5/3/26')
    expect(textoLimpio('REFERENCIA 35 11 26')).toBe('Referencia 35 11 26')
    expect(textoLimpio('REFERENCIA 12 13 26')).toBe('Referencia 12 13 26')
  })
  it('sin texto, vacío (la línea lleva el nombre del concepto); nunca más de 250 letras', () => {
    expect(textoLimpio(null)).toBe('')
    expect(textoLimpio('   ')).toBe('')
    expect(textoLimpio('a'.repeat(400)).length).toBe(MAX_TEXTO_FACTURA)
    expect(textoAGuardar('  ')).toBeNull()
    expect(textoAGuardar(' Aplazamiento   de deuda ')).toBe('Aplazamiento de deuda')
  })
})

describe('R21t · la confirmación y el aviso de ERP10', () => {
  it('dice con qué concepto, con qué texto y cuánto (regla 8)', () => {
    expect(fraseConcepto('0039', 'Otros trámites y gestiones', 'Aplazamiento de deuda Seguridad Social 17/11/26', 6050))
      .toBe('Se facturará con el 0039 Otros trámites y gestiones: "Aplazamiento de deuda Seguridad Social 17/11/26", 60,50 €.')
    expect(fraseConcepto('0039', 'Otros trámites y gestiones', null, 6050)).toBe('Se facturará con el 0039 Otros trámites y gestiones, 60,50 € (la línea lleva el nombre del concepto).')
  })
  it('más de 45 letras: lo que se queda en el título de ERP10; si cabe, nada', () => {
    expect(avisoErp10('Aplazamiento de deuda Seguridad Social 17/11/26')).toBe(
      'En ERP10 el título de la línea se queda en las 45 primeras letras: «Aplazamiento de deuda Seguridad Social 17/11/». El texto entero va en su descripción.')
    expect(avisoErp10('Cambio de tramo Seguridad Social')).toBeNull()
    expect(avisoErp10('')).toBeNull()
  })
  it('una parte repartida a otro cliente lleva el texto de la línea de la que sale', () => {
    const ls = [{ gcCobroId: 'PM000A', textoFactura: 'Aplazamiento de deuda' }, { gcCobroId: 'PM000A:reparto', textoFactura: null }, { gcCobroId: 'PM000B' }]
    expect([textoFacturaDe(ls, 'PM000A'), textoFacturaDe(ls, 'PM000A:reparto'), textoFacturaDe(ls, 'PM000B')]).toEqual(['Aplazamiento de deuda', 'Aplazamiento de deuda', null])
  })
})

describe('R21t · en el caso del paso 2: el texto propuesto y el 0039 por defecto', () => {
  const NOV = '2026-11'
  const noSale = (x: Partial<NoSale>): NoSale => ({ gcId: 'PM000PRUEBA', nombre: 'Cliente de prueba', concepto: 'APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26', totalCent: 6050,
    porque: 'sin_concepto', frase: 'Su concepto no está en la tabla aprobada.', elegir: { que: 'cobro', gcId: 'PM000PRUEBA' }, ...x })
  const plan = (n: NoSale): PlanMandar => ({ mes: NOV, vueltas: { '1': { serie: '1', listos: [], cent: 0, lineas: 0, frase: '' }, '3': { serie: '3', listos: [], cent: 0, lineas: 0, frase: '' } }, noSalen: [n], yaMandados: 0 })
  const entrada = (n: NoSale): EntradaArmar => ({ mes: NOV, plan: plan(n), cobrosGc: [{ gcId: n.gcId, partyId: null, nombre: n.nombre, importe: n.totalCent / 100, fecha: `${NOV}-17`, estado: 'paid_out' }],
    sinCodigo: [], sinNif: [], clientesCegid: [], planesBanco: [], facturasCegid: [] })
  const efectos = (n: NoSale) => armarCasos(entrada(n)).find((c) => c.clave === `gc:${n.gcId}`)!.acciones.map((a) => a.efecto)
  it('sin propuesta: «Otro concepto» abre con el 0039 y el texto legible', () => {
    expect(efectos(noSale({}))[0]).toEqual({ que: 'concepto_a_mano', elegir: { que: 'cobro', gcId: 'PM000PRUEBA' }, texto: 'Aplazamiento de deuda Seguridad Social 17/11/26', porDefecto: '0039' })
  })
  it('con la propuesta 0039: «Sí, con el 0039» lleva el texto, y «Otro concepto» abre con el 0039', () => {
    const [si, otro] = efectos(noSale({ propuesta: CONCEPTOS_CEGID['0039'] }))
    expect(si).toEqual({ que: 'concepto', elegir: { que: 'cobro', gcId: 'PM000PRUEBA' }, concepto: '0039', texto: 'Aplazamiento de deuda Seguridad Social 17/11/26' })
    expect(otro).toMatchObject({ que: 'concepto_a_mano', porDefecto: '0039', texto: 'Aplazamiento de deuda Seguridad Social 17/11/26' })
  })
  it('con otra propuesta (la renta): «Otro concepto» abre sin concepto elegido', () => {
    const [, otro] = efectos(noSale({ concepto: 'RENTA ANUAL AÑO 2025', propuesta: CONCEPTOS_CEGID['0017'] }))
    expect(otro).toMatchObject({ que: 'concepto_a_mano', porDefecto: null, texto: 'Renta anual año 2025' })
  })
})

describe('R21t · la línea de la factura de Sumied y la de ERP10', () => {
  const titulos = new Map([['0039', 'OTROS TRAMITES Y GESTIONES']])
  it('con «Texto en la factura», la línea dice el texto y no el nombre del concepto; sin él, como hasta hoy', () => {
    const fs = filasDeFactura([
      { clave: 'a', concepto: '0039', texto: 'APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26', baseCent: 5000, textoFactura: 'Aplazamiento de deuda Seguridad Social 17/11/26' },
      { clave: 'b', concepto: '0039', texto: 'TRAMITE SIN TEXTO ELEGIDO', baseCent: 1000 },
    ], '2026-12', titulos, 'CLIENTE PRUEBA')
    expect(fs.map((f) => [f.fila.nombre, f.fila.mes])).toEqual([['Aplazamiento de deuda Seguridad Social 17/11/26', null], ['Otros trámites y gestiones', null]])
    expect(fs.flatMap((f) => f.avisos)).toEqual([])
  })
  it('un concepto con mes (la gestoría) lleva el texto y su mes detrás; una corrección de la revisión manda sobre el texto elegido', () => {
    const fs = filasDeFactura([
      { clave: 'a', concepto: '00001', texto: 'GESTORIA', baseCent: 5000, textoFactura: 'Gestoría de la sociedad' },
      { clave: 'b', concepto: '0039', texto: 'X', baseCent: 1000, textoFactura: 'Elegido', correccion: { texto: 'Corregido', enLugarDelNombre: true } },
    ], '2026-12', titulos, null)
    expect(fs.map((f) => [f.fila.nombre, f.fila.mes])).toEqual([['Gestoría de la sociedad', 'noviembre 2026'], ['Corregido', null]])
  })
  it('a ERP10: el título, las 45 primeras letras del texto elegido; la descripción, entero; sin texto, el de GoCardless', () => {
    const l = { gcId: 'PM000PRUEBA', concepto: CONCEPTOS_CEGID['0039'], texto: 'APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26', fecha: '2026-11-17', baseCent: 5000, totalCent: 6050 }
    const con = cuerpoIncidencia(1001, { ...l, textoFactura: 'Aplazamiento de deuda Seguridad Social 17/11/26' }, '2026-11')
    expect([con.titulo, con.textoConcepto]).toEqual(['Aplazamiento de deuda Seguridad Social 17/11/', 'Aplazamiento de deuda Seguridad Social 17/11/26'])
    const sin = cuerpoIncidencia(1001, l, '2026-11')
    expect([sin.titulo, sin.textoConcepto]).toEqual(['APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 ', 'APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26'])
  })
})
