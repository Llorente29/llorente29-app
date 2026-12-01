// R23t (01/12) · El paso 2 sin verde falso, la tarjeta sin abono del banco y los conceptos de QBO. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { avisoPasoDos, casosDelMes, cuadreDelMes, pasoCuatro, pasosDelMes, resultadoPasoDos,
  type CasoEntrada, type EstadoDelMes, type PendienteGuardado } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { buscarConceptos, conceptosParaElegir, enPalabrasDeQbo, ESPERANDO_AL_BANCO } from '@/modules/conta/gestoria/r21/armar'
import { conceptoAprobado, familia, proponerConcepto } from '../../../../../supabase/functions/_shared/cegidMandar'

const NOV = '2026-11'
const caso = (clave: string, x: Partial<CasoEntrada> = {}): CasoEntrada => ({
  clave, tipo: 'no_se_sabe_quien', cliente: null, importeCent: 12100, fecha: '2026-11-27', frase: 'GoCardless cobró 121,00 € a un cliente de prueba el 27/11.',
  propuesta: null, falta: 'Falta algo.', decidido: false, ...x,
})
const guardado = (clave: string, aProposito: boolean): PendienteGuardado => ({
  id: `p-${clave}`, clave, tipo: 'no_se_sabe_quien', mes: NOV, cliente: null, importeCent: 12100,
  motivo: aProposito ? 'Preguntado a QBO.' : 'GoCardless cobró 121,00 €. Quedó fuera de lo mandado a Cegid.', dejadoPor: 'Persona de prueba', dejadoAt: '2026-11-30T10:00:00Z', aProposito,
})
const cuadre0 = cuadreDelMes(NOV, { cobradoCent: 100000, noEsCobroCent: 0, mandadoCent: 100000, pagaFacturasCent: 0 }, [])
const p4 = pasoCuatro([{ cliente: 1001, nombre: 'Cliente de prueba', serie: '1', totalCent: 100000, estado: 'mandada' }])
const vb = { serie: '1', totalCent: 100000, facturas: 1, quien: 'Persona de prueba', at: '2026-11-30T10:00:00Z' }
const estado = (x: Partial<EstadoDelMes> = {}): EstadoDelMes => ({
  preparado: { cobradoCent: 100000, listos: 1, casos: 0 }, casos: [], cuadre: cuadre0, porMandar: 0, mandados: 1, paso4: p4, vistoBueno: vb, paso5: null,
  sumied: { emitido: false, emitidas: 0, sinPdf: 0 }, ...x,
})

describe('R23t · el paso 2 solo está en verde con todo resuelto o dejado a propósito', () => {
  it('como noviembre a las 06:00: dos tarjetas sin abono (dejadas) y un GoCardless nuevo guardado por Sumied → el paso 2 en ámbar, el 4 no se abre', () => {
    const casos = casosDelMes(NOV, [caso('gc:nuevo'), caso('tpv:a', { esperando: true }), caso('tpv:b', { esperando: true })],
      [guardado('gc:nuevo', false), guardado('tpv:a', true), guardado('tpv:b', true)])
    expect(casos.map((c) => [c.clave, c.estado])).toEqual([['gc:nuevo', 'nuevo'], ['tpv:a', 'esperando'], ['tpv:b', 'esperando']])
    const p = pasosDelMes(estado({ casos }))
    expect([p.actual, p.porResolver, p.nuevos, p.esperando, p.pasos[1].hecho, p.pasos[3].activo]).toEqual([2, 1, 1, 2, false, false])
    expect(avisoPasoDos(p.porResolver, p.nuevos)).toBe('1 caso nuevo desde que lo revisaste.')
  })
  it('dejado a propósito con «Dejar para después»: el paso 2 se pone en verde y dice aparte lo que espera al banco', () => {
    const casos = casosDelMes(NOV, [caso('gc:nuevo'), caso('tpv:a', { esperando: true }), caso('tpv:b', { esperando: true })],
      [guardado('gc:nuevo', true), guardado('tpv:a', true), guardado('tpv:b', true)])
    const p = pasosDelMes(estado({ casos }))
    expect([p.actual, p.pasos[1].hecho, p.porResolver]).toEqual([4, true, 0])
    expect(p.pasos[1].resultado).toBe('Revisado. 1 caso dejado para después, fuera de esta factura. 2 pagos con tarjeta esperan a que el banco los abone: aún no es cobrado.')
  })
  it('lo que espera al banco no cuenta como algo por resolver ni como dejado', () => {
    expect(resultadoPasoDos(0, 1)).toBe('Todo resuelto. Un pago con tarjeta espera a que el banco lo abone: aún no es cobrado.')
    expect(resultadoPasoDos(0, 0)).toBe('Todo resuelto.')
    expect(avisoPasoDos(0, 0)).toBeNull()
    expect(avisoPasoDos(3, 1)).toBe('Quedan 3 casos por resolver (1 nuevo desde que lo revisaste).')
  })
  it('ya emitido el mes, un caso nuevo reabre el paso 2 sin deshacer lo emitido', () => {
    const casos = casosDelMes(NOV, [caso('gc:nuevo')], [guardado('gc:nuevo', false)])
    const p = pasosDelMes(estado({ casos, sumied: { emitido: true, emitidas: 5, sinPdf: 0 } }))
    expect([p.actual, p.pasos.map((x) => x.hecho)]).toEqual([2, [true, false, true, true, true]])
  })
  it('un pendiente sin decir si es a propósito sigue siendo «pendiente» (lo de antes no cambia)', () => {
    const g = guardado('mov:1', true); delete (g as Partial<PendienteGuardado>).aProposito
    expect(casosDelMes(NOV, [caso('mov:1')], [g])[0].estado).toBe('pendiente')
  })
  it('la frase de la tarjeta que espera al banco', () => {
    expect(ESPERANDO_AL_BANCO).toBe('Esperando a que el banco abone este pago con tarjeta. Cuando entre, se decide aquí.')
  })
})

describe('R23t · los conceptos de QBO salen de los datos', () => {
  const conceptos = [
    { codigo: '0011', descripcion: 'TRAMITE CONTRATO LABORAL' }, { codigo: '00011', descripcion: 'SERVICIOS CONTABLES MES DE NOVIEMBRE' },
    { codigo: '0016', descripcion: 'CONTASIMPLE' }, { codigo: '00016', descripcion: 'TRÁMITE DE FISCALIZACION' }, { codigo: '0039', descripcion: 'OTROS TRÁMITES Y GESTIONES' },
  ]
  const l = (c: string) => ({ codigoConcepto: c, tituloConcepto: `Título ${c}` })
  const facturas = [{ serie: '1', lineas: [l('0011'), l('0011'), l('00011')] }, { serie: '3', lineas: [l('0016'), l('0016'), l('0016')] }, { serie: '1', lineas: [l('0016'), l('0099')] }]
  it('todos, los más usados primero; 0011 y 00011 son dos, cada uno con su nombre; la serie, de la tabla o de sus facturas', () => {
    const r = conceptosParaElegir(conceptos, facturas)
    expect(r.map((c) => [c.codigo, c.usos, c.serie])).toEqual([['0016', 4, '3'], ['0011', 2, '1'], ['00011', 1, '1'], ['0099', 1, '1'], ['00016', 0, '1'], ['0039', 0, '1']])
    expect(r.find((c) => c.codigo === '0011')?.nombre).toBe('TRAMITE CONTRATO LABORAL')
    expect(r.find((c) => c.codigo === '00011')?.nombre).toBe('SERVICIOS CONTABLES MES DE NOVIEMBRE')
    expect(r.find((c) => c.codigo === '0099')?.nombre).toBe('Título 0099')
  })
  it('la serie 3 sale de las facturas aunque no esté en la tabla', () => {
    expect(conceptosParaElegir([{ codigo: '0077', descripcion: 'X' }], [{ serie: '3', lineas: [l('0077')] }])[0].serie).toBe('3')
  })
  it('el buscador: por código o por palabras, sin tildes', () => {
    const r = conceptosParaElegir(conceptos, facturas)
    expect(buscarConceptos(r, 'contrato').map((c) => c.codigo)).toEqual(['0011'])
    expect(buscarConceptos(r, 'tramite fiscalizacion').map((c) => c.codigo)).toEqual(['00016'])
    expect(buscarConceptos(r, '00011').map((c) => c.codigo)).toEqual(['00011'])
    expect(buscarConceptos(r, '').length).toBe(r.length)
  })
  it('PRECONTRATO va al 0011 (tabla aprobada y propuesta)', () => {
    expect(familia('PRECONTRATO ESTEFANIA PRUEBA')).toBe('PRECONTRATO LABORAL')
    expect(conceptoAprobado('PRECONTRATO ESTEFANIA PRUEBA')?.codigo).toBe('0011')
    expect(proponerConcepto('Precontrato laboral de prueba').codigo).toBe('0011')
    expect(proponerConcepto('Gestión laboral').codigo).toBe('0008')
  })
})

describe('R23t · con «Facturar con Sumied», sin «Cegid»', () => {
  const frases = [
    'Cliente sin unir a Cegid', 'A la ficha de Cegid le falta un dato',
    'GoCardless cobró 121,00 € a Cliente de prueba, que no está unido a ningún cliente de Cegid.',
    'unirlo al cliente 750 de Cegid, «Cliente de prueba» (mismo correo).',
    'Motivo. Busca su cliente de Cegid; si no tiene, se pide a QBO que lo cree.',
    'Cliente de prueba (750) tiene en Cegid un NIF que no es válido (X).', 'Cliente de prueba (750) no tiene NIF en su ficha de Cegid.',
    'Sin un NIF válido, Verifactu no deja emitir su factura de 10,00 €. Sumied solo ve el NIF de la ficha de Cegid: la provincia, el periodo y la forma de pago no los ve.',
    'Ya lo he puesto en Cegid', 'facturarlo con el concepto 0039 Otros trámites y gestiones de Cegid.', 'Cliente de prueba: sin concepto de Cegid.',
    'Confirmado: va al concepto 0011 de Cegid.', 'Atada al cliente 750 de Cegid.', 'Apuntado: se factura al cliente 750 de Cegid con el concepto 0011.',
    'Cliente de prueba: sin unir a ningún cliente de Cegid.', 'En Pendientes: quedó fuera de lo mandado a Cegid.', 'Cliente (750): sin NIF válido en Cegid. Pedido a QBO.',
  ]
  it('ninguna frase que puede salir dice «Cegid»', () => {
    for (const f of frases) expect(enPalabrasDeQbo(f), f).not.toMatch(/Cegid/)
  })
  it('y se leen bien', () => {
    expect(enPalabrasDeQbo('Confirmado: va al concepto 0011 de Cegid.')).toBe('Confirmado: va al concepto 0011.')
    expect(enPalabrasDeQbo('facturarlo con el concepto 0039 Otros trámites y gestiones de Cegid.')).toBe('facturarlo con el concepto 0039 Otros trámites y gestiones.')
    expect(enPalabrasDeQbo('Cliente sin unir a Cegid')).toBe('Cliente sin código')
    expect(enPalabrasDeQbo(null)).toBeNull()
  })
})
