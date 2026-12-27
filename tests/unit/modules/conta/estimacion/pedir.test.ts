// tests/unit/modules/conta/estimacion/pedir.test.ts
// PED1 · «Pedir la factura»: qué falta para enviar, cómo va cada correo y qué se hace con lo que contestan.
import { describe, expect, it } from 'vitest'
import { comoVa, esCorreo, loQueFalta, pasosParaEnviar, resultadoEnvio, type PedirComo, type PeticionComo } from '@/modules/conta/estimacion/pedir'
import { correoPedir, lineaPedida, quePasa } from '@/modules/conta/estimacion/banco'
import { nombreDeFichero, repartirAdjuntos, respuestasDelHilo, resumenPapeles } from '../../../../../supabase/functions/_shared/banco/respuesta'

const listo: PedirComo = { encendido: true, puedoEncender: true, desde: 'despacho@ejemplo.test', delDespacho: ['despacho@ejemplo.test'], peticiones: [] }
const pet = (x: Partial<PeticionComo> = {}): PeticionComo => ({ id: 'p', para: 'titular@ejemplo.test', movimientos: ['a'], creadaEn: '2026-12-27T09:00:00Z', estado: 'enviada', enviadaEn: '2026-12-27T09:12:00Z', fallo: null,
  recordatorioEl: '2027-01-03', recordadaEn: null, recordatorioFallo: null, contestoEn: null, respuesta: null, ...x })

describe('lo que falta antes de enviar', () => {
  it('con todo, no falta nada', () => expect(loQueFalta(pasosParaEnviar(listo, 'titular@ejemplo.test', true))).toBeNull())
  it('dice cada cosa que falta, y no deja enviar sin saber', () => {
    expect(loQueFalta(pasosParaEnviar(listo, '', true))).toBe('Falta 1 cosa: el correo del cliente.')
    expect(loQueFalta(pasosParaEnviar({ ...listo, desde: null, encendido: false }, 'x@ejemplo.test', true))).toBe('Faltan 2 cosas: conectar el correo del despacho y encender el envío.')
    expect(loQueFalta(pasosParaEnviar(null, 'x@ejemplo.test', true))).toContain('Falta 1 cosa')
  })
  it('un correo del propio despacho se avisa, pero no impide enviar', () => {
    const p = pasosParaEnviar(listo, ' Despacho@ejemplo.test ', true)
    expect(p.find((x) => x.clave === 'aviso')?.tono).toBe('ojo')
    expect(loQueFalta(p)).toBeNull()
  })
  it('un correo mal escrito no vale', () => { expect(esCorreo('a@b')).toBe(false); expect(esCorreo('a@b.es, c@d.es')).toBe(false); expect(esCorreo('a@b.es')).toBe(true) })
})

describe('cómo va cada correo', () => {
  it('lo guardado no parece pedido', () => {
    expect(comoVa(pet({ estado: 'sin_enviar', enviadaEn: null }))).toMatchObject({ etiqueta: 'Sin enviar', texto: 'el cliente no ha recibido nada', boton: 'Revisar y enviar' })
    expect(quePasa('pedir', 'x@ejemplo.test')).toContain('NO se envía')
    expect(quePasa('pedir', 'x@ejemplo.test', true)).toContain('Sale al procesar')
  })
  it('enviada, con su hora de Madrid y su recordatorio; si contesta, eso', () => {
    expect(comoVa(pet())).toMatchObject({ etiqueta: 'Enviada 27/12 10:12', texto: 'recordatorio el 03/01/2027 si no contesta' })
    expect(comoVa(pet({ contestoEn: '2026-12-28T09:00:00Z' })).texto).toContain('contestó el 28/12 10:00')
    expect(comoVa(pet({ respuesta: { estado: 'hecho', texto: 'Ha contestado: 1 factura.' } })).texto).toBe('Ha contestado: 1 factura.')
  })
  it('el aviso de arriba solo dice «Enviado» cuando lo está', () => {
    expect(resultadoEnvio(pet({ estado: 'saliendo', enviadaEn: null }), 2)?.texto).toContain('aún no está enviado')
    expect(resultadoEnvio(pet({ estado: 'fallida', fallo: 'Gmail: no existe.' }), 2)).toMatchObject({ tono: 'mal', texto: 'No ha salido. Gmail: no existe. No se ha perdido nada: está en «Facturas pedidas».' })
    expect(resultadoEnvio(pet(), 2)).toMatchObject({ tono: 'ok', texto: 'Enviado a titular@ejemplo.test. 2 facturas pedidas. Si no contesta, el 03/01/2027 sale un recordatorio.' })
  })
  it('la línea que se guarda para el recordatorio es la del correo', () => {
    const c = { fecha: '2026-10-05', proveedor: 'TELEFONIA DE MUESTRA SA', importe: -7850 }
    expect(correoPedir({ razonSocial: null, cuenta: 'cuenta', despacho: 'D', cargos: [c] }).cuerpo).toContain(lineaPedida(c))
  })
})

describe('lo que contestan', () => {
  const a = (nombre: string, tipo: string, tamano = 100_000) => ({ id: nombre, nombre, tipo, tamano, enLinea: null })
  it('lee PDF y fotos; calla los logos de la firma y dice lo que no lee', () => {
    const r = repartirAdjuntos([a('luz.pdf', 'application/pdf', 900), a('foto.jpg', 'image/jpeg'), a('logo.png', 'image/png', 4_000), a('hoja.xlsx', 'application/x'), a('gorda.pdf', 'application/pdf', 30 * 1024 * 1024)])
    expect(r.leer.map((x) => x.nombre)).toEqual(['luz.pdf', 'foto.jpg'])
    expect(r.fuera.map((x) => x.nombre)).toEqual(['hoja.xlsx', 'gorda.pdf'])
  })
  it('resume sin esconder lo que ha fallado', () => {
    expect(resumenPapeles([])).toContain('no trae ninguna factura adjunta')
    expect(resumenPapeles([{ nombre: 'a', estado: 'factura', texto: '' }, { nombre: 'b', estado: 'repetida', texto: '' }, { nombre: 'c', estado: 'no_es_factura', texto: '' }]))
      .toBe('Ha contestado: 1 factura ha entrado en Facturas recibidas; 1 ya estaba; 1 fichero no se ha podido leer: míralo en su correo.')
  })
  it('en un correo a uno mismo, separa la respuesta de lo que mandó Sumied', () => {
    const m = (id: string, ts: string, borrador = false) => ({ id, gmailId: id, ts, borrador })
    const envio = '2026-12-27T09:12:00Z'
    const xs = [m('nuestro', envio), m('cambiado', '2026-12-27T09:12:20Z'), m('respuesta', '2026-12-27T11:00:00Z'), m('borrador', '2026-12-27T11:05:00Z', true), m('vieja', '2026-12-20T09:00:00Z')]
    expect(respuestasDelHilo(xs, ['nuestro'], [envio]).map((x) => x.id)).toEqual(['respuesta'])
  })
  it('el nombre del fichero no puede salirse de su carpeta', () => expect(nombreDeFichero('../Factura de la luz ñ.pdf')).toBe('Factura_de_la_luz_n.pdf'))
})
