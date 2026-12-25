// DEH1 · La pregunta a la DEHú va bien firmada, la respuesta se lee entera y nada de lo que hay aquí puede abrir una notificación. Todo inventado (T11).
import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { abrirLlave, FalloDehu, leerRespuesta, localizar, peticion, type Llave } from '../../../../../supabase/functions/conta-dehu/lema'

let llave: Llave, publica: KeyObject
beforeAll(async () => {
  const par = generateKeyPairSync('rsa', { modulusLength: 2048 })
  publica = par.publicKey
  llave = await abrirLlave(par.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, '-----BEGIN CERTIFICATE-----\nSU5WRU5UQURP\n-----END CERTIFICATE-----')
})

const item = (id: string, titular = '00000000T', puesta = '2026-12-21T11:20:31+01:00') => `<ns1:item><ns1:identificador>${id}</ns1:identificador><ns1:codigoOrigen>2</ns1:codigoOrigen><ns1:concepto>Requerimiento &amp; aviso inventado</ns1:concepto>
  <ns1:organismoEmisor><ns1:codigoOrganismo>E0</ns1:codigoOrganismo><ns1:nombreOrganismo>Delegación inventada</ns1:nombreOrganismo></ns1:organismoEmisor>
  <ns1:organismoEmisorRaiz><ns1:codigoOrganismo>E1</ns1:codigoOrganismo><ns1:nombreOrganismo>Ministerio inventado</ns1:nombreOrganismo></ns1:organismoEmisorRaiz>
  <ns1:fechaPuestaDisposicion>${puesta}</ns1:fechaPuestaDisposicion><ns1:tipoEnvio>2</ns1:tipoEnvio><ns1:vinculo>1</ns1:vinculo><ns1:titular><ns1:nombreTitular>Nadie</ns1:nombreTitular><ns1:nifTitular>${titular}</ns1:nifTitular></ns1:titular></ns1:item>`
const respuesta = (items: string, mas = '0', codigo = '200') => `<SOAP-ENV:Envelope xmlns:SOAP-ENV="x" xmlns:ns1="y"><SOAP-ENV:Body wsu:Id="b"><ns1:RespuestaLocaliza><ns1:codigoRespuesta>${codigo}</ns1:codigoRespuesta><ns1:descripcionRespuesta>dicho</ns1:descripcionRespuesta>
  <ns1:nifPeticion>00000000T</ns1:nifPeticion>${items && `<ns1:envios>${items}</ns1:envios>`}<ns1:hayMasResultados>${mas}</ns1:hayMasResultados><ns1:opcionesRespuestaLocaliza><ns1:opcion tipo="dehu.paginador.totalResultados">2</ns1:opcion></ns1:opcionesRespuestaLocaliza></ns1:RespuestaLocaliza></SOAP-ENV:Body></SOAP-ENV:Envelope>`
const fault = (t: string) => `<S:Envelope xmlns:S="x"><S:Body><S:Fault><faultcode>Receiver</faultcode><faultstring>${t}</faultstring></S:Fault></S:Body></S:Envelope>`

describe('la pregunta', () => {
  it('va firmada con RSA-SHA512 y pregunta solo por notificaciones de ese titular', async () => {
    const xml = await peticion('00000000T', 2, llave, new Date('2026-12-24T10:00:00Z'), 'uno')
    const firmado = /<ds:SignedInfo.*<\/ds:SignedInfo>/.exec(xml)![0], firma = /<ds:SignatureValue>(.*)<\/ds:SignatureValue>/.exec(xml)![1]
    expect(verify('RSA-SHA512', Buffer.from(firmado), publica, Buffer.from(firma, 'base64'))).toBe(true)
    expect(xml).toContain('<loc:nifTitular>00000000T</loc:nifTitular><loc:tipoEnvio>2</loc:tipoEnvio>')
    expect(xml).toContain('tipo="dehu.paginador.pagina">2<')
    expect(xml).toContain('<wsu:Expires>2026-12-24T10:05:00.000Z</wsu:Expires>')
  })
  it('un NIF raro no llega al XML', async () => {
    await expect(peticion('<x/>00000', 1, llave)).rejects.toThrow('NIF')
  })
  it('en la función no está la operación que abre una notificación', () => {
    const dir = 'supabase/functions/conta-dehu'
    for (const f of readdirSync(dir)) expect(readFileSync(`${dir}/${f}`, 'utf8')).not.toMatch(/peticion-?acceso|consulta-?(anexos|acuse|realizadas)/i)
  })
})

describe('la respuesta', () => {
  it('se lee con sus letras y sin confundir el organismo con su raíz', () => {
    const r = leerRespuesta(respuesta(item('a')))
    expect(r).toMatchObject({ total: 2, hayMas: false })
    expect(r.envios[0]).toMatchObject({ id: 'a', origen: '2', concepto: 'Requerimiento & aviso inventado', organismo: 'Delegación inventada', raiz: 'Ministerio inventado', titular: '00000000T' })
    expect(leerRespuesta(respuesta('')).envios).toEqual([])
  })
  it('un error se dice con su código, y el del certificado o el cupo para la pasada', () => {
    const de = (x: string) => { try { leerRespuesta(x); return null } catch (e) { return e as FalloDehu } }
    expect(de(fault('4102 No está dado de alta en nuestro sistema'))).toMatchObject({ codigo: '4102', parar: false })
    expect(de(fault('1104 El certificado se encuentra revocado'))).toMatchObject({ codigo: '1104', parar: true })
    expect(de(respuesta('', '0', '4303'))).toMatchObject({ codigo: '4303', parar: true })
    expect(de('<html>mantenimiento</html>')).toBeInstanceOf(FalloDehu)
  })
  it('recorre las páginas, y a medias no devuelve nada', async () => {
    const paginas = [respuesta(item('a'), '1'), respuesta(item('b'))]
    expect((await localizar('00000000T', async () => paginas.shift()!, llave)).map((e) => e.id)).toEqual(['a', 'b'])
    const corta = [respuesta(item('a'), '1'), fault('3009 fallo')]
    await expect(localizar('00000000T', async () => corta.shift()!, llave)).rejects.toThrow('3009')
  })
  it('lo de otro titular o una notificación sin fecha se rechaza entero', async () => {
    await expect(localizar('00000000T', async () => respuesta(item('a', '11111111H')), llave)).rejects.toThrow('otro titular')
    expect(() => leerRespuesta(respuesta(item('a', '00000000T', 'ayer')))).toThrow('incompleta')
  })
})
