// I01a · 6 · Las llamadas a Hacienda, contra el DOBLE: ninguna llamada de
// verdad. Probar, presentar el 303 y «ya lo presenté fuera», con lo que puede
// salir mal en cada paso; y el freno de la puerta.
//
// Todo inventado: el certificado se genera al vuelo (NIF 00000000T, la empresa
// B00000000), y la cuenta y la declaración son ids de mentira.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import forge from 'node-forge'
import { createHash } from 'node:crypto'
import { firmanteDelPem } from '../../../supabase/functions/_shared/certificados/leerP12'
import { AlmacenNoDeja, type Almacen, type ClienteBase } from '../../../supabase/functions/_shared/certificados/almacen'
import { HaciendaDoble } from '../../../supabase/functions/_shared/hacienda/doble'
import {
  CERRADA, comprobarPuerta, modelosAutorizados, cuerpoConsultar, cuerpoPresentar, HaciendaAeat, HaciendaCerrada, leerConsulta, leerPresentacion, nombreLegible, PuertaCerrada, RespuestaRara,
} from '../../../supabase/functions/_shared/hacienda/puerta'
import { DR_RETENCIONES } from '../../../supabase/functions/_shared/impuestos/drRetenciones'
import { contabilizarTrasPresentar, type Dependencias, fichero303, horaDeEspana, presentar, probar, yaPresentadoFuera } from '../../../supabase/functions/_shared/hacienda/acciones'

const CUENTA = 'c0000000-0000-4000-8000-00000000000a'
const DECL = 'd0000000-0000-4000-8000-0000000000d1'
const CONF = 'f0000000-0000-4000-8000-0000000000f1'

let pemPersona = ''
let pemRepresentante = ''
beforeAll(() => {
  const k = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 })
  const hacer = (sujeto: { name?: string; type?: string; value: string }[]) => {
    const c = forge.pki.createCertificate()
    c.publicKey = k.publicKey
    c.serialNumber = '01'
    c.validity.notBefore = new Date('2025-01-01T00:00:00Z')
    c.validity.notAfter = new Date('2028-01-01T00:00:00Z')
    c.setSubject(sujeto)
    c.setIssuer([{ name: 'commonName', value: 'AC DE PRUEBA' }])
    c.sign(k.privateKey, forge.md.sha256.create())
    return forge.pki.certificateToPem(c)
  }
  pemPersona = hacer([{ name: 'commonName', value: 'PERSONA DE PRUEBA' }, { type: '2.5.4.5', value: 'IDCES-00000000T' }])
  pemRepresentante = hacer([
    { name: 'commonName', value: '00000000T PERSONA DE PRUEBA (R: B00000000)' }, { type: '2.5.4.5', value: 'IDCES-00000000T' },
    { type: '2.5.4.42', value: 'PERSONA' }, { type: '2.5.4.4', value: 'DE PRUEBA' }, { type: '2.5.4.97', value: 'VATES-B00000000' },
  ])
})

// Lo que la base devuelve para preparar el fichero: un 3T a compensar (como dr303.test).
const DATOS = {
  modelo: '303', ejercicio: 2026, periodo: '3T', nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', tipo: 'C', redeme: false, sii: false,
  iban: null, sin_actividad: false, declaracion: DECL, cuenta: CUENTA,
  casillas: { '04': 100, '06': 10, '27': 10, '28': 500, '29': 50, '45': 50, '46': -40, '64': -40, '65': 100, '66': -40, '69': -40, '71': -40 },
}

type Llamada = { fn: string; params: Record<string, unknown> }
function entorno(o: { hacienda?: HaciendaDoble | HaciendaCerrada; datos?: Record<string, unknown>; preparar?: { message: string; code?: string }; noApunta?: boolean } = {}) {
  const rpcs: Llamada[] = []
  const usos: { usoId: string; resultado: string; mensaje: string; referencia?: string | null }[] = []
  const abiertos: string[] = []
  const pdfs: { ruta: string; pdf: Uint8Array }[] = []
  const base: ClienteBase = {
    rpc(fn, params) {
      rpcs.push({ fn, params })
      if (fn === 'conta_impuesto_envio_preparar') {
        return Promise.resolve(o.preparar ? { data: null, error: o.preparar } : { data: { ...DATOS, ...o.datos }, error: null })
      }
      if (fn === 'conta_impuesto_presentada' && o.noApunta) return Promise.resolve({ data: null, error: { message: 'canceling statement due to statement timeout' } })
      if (fn === 'conta_impuesto_presentada') return Promise.resolve({ data: { mensaje: `Presentado el 303 del 3T/2026. Justificante ${params.p_justificante}, CSV ${params.p_csv}.` }, error: null })
      if (fn === 'conta_impuesto_fuera') return Promise.resolve({ data: { mensaje: params.p_comprobada ? 'Apuntado como presentado fuera: Hacienda lo confirma.' : 'Apuntado como presentado fuera, con el CSV que has pegado. No se ha podido comprobar con Hacienda.' }, error: null })
      return Promise.resolve({ data: null, error: null })
    },
  }
  const almacen: Almacen = {
    almacenamiento: 'vault',
    guardar: () => Promise.reject(new Error('no')),
    abrir: ({ confirmacion }) => {
      abiertos.push(confirmacion)
      return Promise.resolve({ material: { cert: pemPersona, key: 'CLAVE-INVENTADA' }, usoId: 'uso-1', certificadoId: 'cert-1' })
    },
    terminarUso: (u) => { usos.push(u); return Promise.resolve() },
  }
  const hacienda = o.hacienda ?? new HaciendaDoble({ ahora: () => new Date('2026-10-19T08:30:00Z') })
  const d: Dependencias = {
    base, almacen, hacienda, forge,
    guardarPdf: (ruta, pdf) => { pdfs.push({ ruta, pdf }); return Promise.resolve() },
    sha256: (x) => Promise.resolve(createHash('sha256').update(typeof x === 'string' ? x : Buffer.from(x)).digest('hex')),
    programa: { version: '0001', nifDesarrollo: 'B11111111' },
  }
  return { d, rpcs, usos, abiertos, pdfs, hacienda, fns: () => rpcs.map((r) => r.fn) }
}

const espias = () => [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error'), vi.spyOn(console, 'info')]
afterEach(() => vi.restoreAllMocks())

describe('presentar el 303', () => {
  it('bien: comprueba el fichero, consulta antes, presenta, apunta «Presentado» y guarda el justificante; nada al registro', async () => {
    const e = entorno()
    const consola = espias()
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s.ok).toBe(true)
    expect(s.mensaje).toMatch(/^Presentado el 303 del 3T\/2026\. Justificante 30326\d{8}, CSV DOBLE[A-Z0-9]{11}\. Justificante guardado\.$/)
    expect(e.fns()).toEqual(['conta_impuesto_envio_preparar', 'conta_impuesto_envio_fichero', 'conta_impuesto_presentada',
      'conta_impuesto_justificante_guardar', 'conta_impuesto_hacienda_apunte'])
    const comprobado = e.rpcs[1].params
    expect(comprobado.p_ok).toBe(true)
    expect(comprobado.p_huella).toMatch(/^[0-9a-f]{64}$/)
    // Lo que se le manda a Hacienda: primero la consulta, después la presentación con el fichero y el firmante.
    const doble = e.hacienda as HaciendaDoble
    expect(doble.llamadas.map((l) => l.servicio)).toEqual(['consultar', 'presentar', 'pdf'])
    expect(doble.llamadas[0].peticion).toEqual({ NIF: 'B00000000', ANR: 'Empresa de Prueba, S.L.', MOD: '303', EJF: '2026', PER: '3T' })
    expect(doble.llamadas[1].peticion).toMatchObject({ MODELO: '303', EJERCICIO: '2026', PERIODO: '3T', NRC: '', FIR: 'FirmaBasica', FIRNIF: '00000000T', FIRNOMBRE: 'PERSONA DE PRUEBA' })
    expect(String(doble.llamadas[1].peticion.F01)).toMatch(/^<T303020263T0000><AUX>/)
    // «Presentado» solo con el uso del certificado de esa persona.
    const presentada = e.rpcs[2].params
    // La hora de Hacienda es la de España (10:30 en octubre = 8:30 UTC): se guarda con su desfase.
    expect(presentada).toMatchObject({ p_return: DECL, p_user: 'u-1', p_use: 'uso-1', p_fecha: '2026-10-19T10:30+02:00' })
    const csv = String(presentada.p_csv)
    // El uso se cierra con el CSV enmascarado, nunca entero.
    expect(e.usos).toHaveLength(1)
    expect(e.usos[0]).toMatchObject({ usoId: 'uso-1', resultado: 'ok' })
    expect(e.usos[0].referencia).toBe(`${'*'.repeat(12)}${csv.slice(-4)}`)
    // El PDF, en la carpeta de la declaración, con su huella de nombre.
    expect(e.pdfs).toHaveLength(1)
    expect(e.pdfs[0].ruta).toMatch(new RegExp(`^${CUENTA}/impuestos/${DECL}/[0-9a-f]{64}\\.pdf$`))
    expect(e.rpcs[3].params).toMatchObject({ p_return: DECL, p_ruta: e.pdfs[0].ruta, p_tamano: e.pdfs[0].pdf.length })
    for (const c of consola) expect(c).not.toHaveBeenCalled()
  })

  it('si Hacienda ya tiene ese 303 no se presenta otra vez (sería complementaria), y se dice', async () => {
    const doble = new HaciendaDoble({ presentadas: [{ ejercicio: '2026', modelo: '303', periodo: '3T', nif: 'B00000000', csv: 'ABCDEFGHIJKL1234', expediente: null, justificante: '3032600000099', justificanteAnterior: null, fechaHora: '2026-10-15T10:00:00' }] })
    const e = entorno({ hacienda: doble })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'ya_presentada' })
    expect(s.mensaje).toBe('No se ha presentado: Hacienda ya tiene el 303 del 3T/2026 de esta empresa (presentado el 15/10/2026, justificante 3032600000099). Si es el tuyo, apúntalo con «Ya lo presenté» y su CSV; otra presentación sería complementaria.')
    expect(doble.llamadas.map((l) => l.servicio)).toEqual(['consultar'])
    expect(e.fns()).not.toContain('conta_impuesto_presentada')
    expect(e.usos[0].resultado).toBe('error')
  })

  it('con errores de Hacienda: no se ha presentado nada, se enseñan con su código y se apuntan', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ escenario: 'errores' }) })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'errores' })
    expect(s.mensaje).toBe('Hacienda no lo ha aceptado: no se ha presentado nada. E00099: La casilla [71] no coincide con el resultado de la liquidación.')
    expect(e.fns()).not.toContain('conta_impuesto_presentada')
    const apunte = e.rpcs.find((r) => r.fn === 'conta_impuesto_hacienda_apunte')!.params
    expect(apunte).toMatchObject({ p_service: 'present', p_result: 'error', p_codes: ['E00099'] })
    expect(e.usos[0].resultado).toBe('error')
  })

  it('sin respuesta a tiempo: NO se sabe si llegó, y así se dice; no se apunta como presentada', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ escenario: 'tiempo', falla: 'presentar' }) })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'tiempo', incierto: true })
    expect(s.mensaje).toBe('Hacienda no ha contestado en 30 segundos. No sabemos si ha llegado: compruébalo antes de repetir. Si al comprobarlo ya está presentado, apúntalo con «Ya lo presenté» y su CSV.')
    expect(e.fns()).not.toContain('conta_impuesto_presentada')
    expect(e.usos).toEqual([expect.objectContaining({ resultado: 'error' })])
  })

  it('si no se puede preguntar antes, no se presenta nada, y no se dice que «puede que haya llegado»', async () => {
    for (const [escenario, motivo, dice] of [
      ['tiempo', 'tiempo', 'Hacienda no ha contestado a tiempo.'],
      // Una página de acceso en vez de la respuesta: antes se leía como «no lo tiene» y se presentaba.
      ['rara', 'rara', 'Hacienda ha contestado a la consulta algo que no se entiende.'],
    ] as const) {
      const doble = new HaciendaDoble({ escenario, falla: 'consultar' })
      const e = entorno({ hacienda: doble })
      const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
      expect(s).toEqual({ ok: false, motivo, incierto: false, mensaje: `No se ha presentado nada: antes se le pregunta a Hacienda si ya lo tiene, y no se ha podido. ${dice}` })
      expect(doble.llamadas.map((l) => l.servicio)).toEqual(['consultar'])
      expect(e.rpcs.find((r) => r.fn === 'conta_impuesto_hacienda_apunte')!.params).toMatchObject({ p_service: 'query', p_result: 'error' })
      expect(e.usos[0].resultado).toBe('error')
    }
  })

  it('una respuesta que no se entiende tampoco se da por presentada', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ escenario: 'rara', falla: 'presentar' }) })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'rara', incierto: true })
    expect(e.fns()).not.toContain('conta_impuesto_presentada')
  })

  it('si el fichero no cumple el diseño, se apunta y NO se abre el certificado ni se llama a Hacienda', async () => {
    const e = entorno({ datos: { tipo: 'U' } }) // domiciliar sin cuenta
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'fichero' })
    expect(s.mensaje).toContain('No se presenta: el fichero no cumple el diseño de Hacienda.')
    expect(e.rpcs[1]).toMatchObject({ fn: 'conta_impuesto_envio_fichero', params: { p_ok: false } })
    expect(e.abiertos).toEqual([])
    expect((e.hacienda as HaciendaDoble).llamadas).toEqual([])
  })

  it('si la base no deja (token de otro, sin revisar…), ni fichero, ni certificado, ni Hacienda', async () => {
    const e = entorno({ preparar: { message: 'Esa confirmación no es para presentar esta declaración. Vuelve a pulsar y confirmar.', code: '42501' } })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toEqual({ ok: false, motivo: 'no_deja', mensaje: 'Esa confirmación no es para presentar esta declaración. Vuelve a pulsar y confirmar.' })
    expect(e.fns()).toEqual(['conta_impuesto_envio_preparar'])
    expect(e.abiertos).toEqual([])
  })

  it('presentado pero sin PDF: se dice que está presentado y se pide subir el justificante', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ escenario: 'pdf_no_responde' }) })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: true, pide_pdf: true })
    expect(s.mensaje).toMatch(/El justificante no se ha podido bajar de Hacienda: súbelo en PDF\.$/)
    expect(e.fns()).toContain('conta_impuesto_presentada')
    expect(e.fns()).not.toContain('conta_impuesto_justificante_guardar')
  })

  it('con la puerta cerrada no sale nada: se dice, y el uso del certificado queda cerrado', async () => {
    const e = entorno({ hacienda: new HaciendaCerrada() })
    const s = await presentar(e.d, { usuario: 'u-1', confirmacion: CONF, declaracion: DECL })
    expect(s).toMatchObject({ ok: false, motivo: 'cerrada', mensaje: CERRADA })
    expect(e.usos[0].resultado).toBe('error')
  })
})

describe('probar con Hacienda', () => {
  it('si la consulta contesta, funciona, y queda dicho en el uso', async () => {
    const e = entorno()
    const s = await probar(e.d, { usuario: 'u-1', confirmacion: CONF })
    expect(s.ok).toBe(true)
    expect(s.mensaje).toMatch(/^Funciona · probado con Hacienda el \d{2}\/\d{2}\/\d{4}\.$/)
    expect((e.hacienda as HaciendaDoble).llamadas).toEqual([expect.objectContaining({ servicio: 'consultar', peticion: { NIF: '00000000T', ANR: 'PERSONA DE PRUEBA', MOD: '303', EJF: String(new Date().getFullYear() - 1) } })])
    expect(e.usos[0]).toMatchObject({ resultado: 'ok', mensaje: s.mensaje })
  })

  it('el nombre va con los apellidos delante, y el de la entidad con su Ñ', async () => {
    const k = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 })
    const con = (...campos: { name?: string; type?: string; value: string }[]) => {
      const c = forge.pki.createCertificate()
      c.publicKey = k.publicKey
      c.serialNumber = '01'
      // UTF8String, como los de verdad.
      c.setSubject([{ type: '2.5.4.5', value: 'IDCES-00000000T' }, { type: '2.5.4.42', value: 'BEGOÑA' }, { type: '2.5.4.4', value: 'DE PRUEBA' }, ...campos]
        .map((x) => ({ ...x, valueTagClass: forge.asn1.Type.UTF8 })) as never)
      c.setIssuer([{ name: 'commonName', value: 'AC DE PRUEBA' }])
      c.sign(k.privateKey, forge.md.sha256.create())
      return forge.pki.certificateToPem(c)
    }
    const nombres: unknown[] = []
    for (const cert of [con(), con({ name: 'organizationName', value: 'PEÑA DE PRUEBA SL' }, { type: '2.5.4.97', value: 'VATES-B00000000' })]) {
      const e = entorno()
      e.d.almacen.abrir = () => Promise.resolve({ material: { cert, key: 'CLAVE-INVENTADA' }, usoId: 'uso-1', certificadoId: 'cert-1' })
      expect((await probar(e.d, { usuario: 'u-1', confirmacion: CONF })).ok).toBe(true)
      nombres.push((e.hacienda as HaciendaDoble).llamadas[0].peticion.ANR)
    }
    expect(nombres).toEqual(['DE PRUEBA BEGOÑA', 'PEÑA DE PRUEBA SL'])
    expect(nombreLegible('PEÑA')).toBe('PEÑA')
    expect(nombreLegible('IÑIGO ÁÇ')).toBe('IÑIGO ÁÇ')
  })

  it('si Hacienda no acepta el certificado, «No funciona» con el motivo', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ escenario: 'certificado' }) })
    const s = await probar(e.d, { usuario: 'u-1', confirmacion: CONF })
    expect(s).toMatchObject({ ok: false, motivo: 'certificado' })
    expect(s.mensaje).toMatch(/^No funciona: No se ha podido preparar la conexión con este certificado/)
    expect(e.usos[0].resultado).toBe('error')
  })
})

describe('«Ya lo presenté fuera»', () => {
  const fuera = { usuario: 'u-1', declaracion: DECL, nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', modelo: '303', ejercicio: 2026, periodo: '3T', cuenta: CUENTA }
  const presentada = { ejercicio: '2026', modelo: '303', periodo: '3T', nif: 'B00000000', csv: 'ABCDEFGHIJKL1234', expediente: null, justificante: '3032600000099', justificanteAnterior: null, fechaHora: '2026-10-15T10:00:00' }

  it('con certificado: la consulta lo confirma, se apunta comprobado con su justificante y se trae el PDF del CSV', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ presentadas: [presentada] }) })
    const s = await yaPresentadoFuera(e.d, { ...fuera, csv: 'abcd efgh ijkl 1234', confirmacion: CONF })
    expect(s).toMatchObject({ ok: true, comprobada: true, pide_pdf: false })
    expect(e.rpcs.find((r) => r.fn === 'conta_impuesto_fuera')!.params).toMatchObject({
      p_csv: 'ABCDEFGHIJKL1234', p_comprobada: true, p_justificante: '3032600000099', p_fecha: '2026-10-15T10:00:00+02:00', p_use: 'uso-1',
    })
    expect(e.pdfs).toHaveLength(1)
    expect(e.usos[0]).toMatchObject({ resultado: 'ok', referencia: '************1234' })
  })

  it('si el CSV no es el de Hacienda, no se apunta nada y se dice', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ presentadas: [presentada] }) })
    const s = await yaPresentadoFuera(e.d, { ...fuera, csv: 'ZZZZZZZZZZZZ9999', confirmacion: CONF })
    expect(s).toEqual({ ok: false, motivo: 'no_coincide', mensaje: 'Hacienda tiene el 303 del 3T/2026 de esta empresa, pero con otro CSV. Revisa el que has pegado.' })
    expect(e.fns()).not.toContain('conta_impuesto_fuera')
  })

  it('sin certificado (y con la puerta cerrada): se apunta diciendo que no está comprobado, y se pide el PDF', async () => {
    const e = entorno({ hacienda: new HaciendaCerrada() })
    const s = await yaPresentadoFuera(e.d, { ...fuera, csv: 'ABCDEFGHIJKL1234' })
    expect(s).toMatchObject({ ok: true, comprobada: false, pide_pdf: true })
    expect(s.mensaje).toBe('Apuntado como presentado fuera, con el CSV que has pegado. No se ha podido comprobar con Hacienda. Hacienda no nos da el justificante desde aquí: súbelo en PDF.')
    expect(e.abiertos).toEqual([])
  })

  it('si el PDF del CSV no responde, se pide subirlo', async () => {
    const e = entorno({ hacienda: new HaciendaDoble({ presentadas: [presentada], escenario: 'pdf_no_responde' }) })
    const s = await yaPresentadoFuera(e.d, { ...fuera, csv: 'ABCDEFGHIJKL1234', confirmacion: CONF })
    expect(s).toMatchObject({ ok: true, comprobada: true, pide_pdf: true })
    expect(s.mensaje).toMatch(/súbelo en PDF\.$/)
  })

  it('un CSV con otra forma no llega ni a la base', async () => {
    const e = entorno()
    const s = await yaPresentadoFuera(e.d, { ...fuera, csv: '1234' })
    expect(s).toMatchObject({ ok: false, motivo: 'csv' })
    expect(e.rpcs).toEqual([])
  })
})

describe('presentar el 111 y el 115: los mismos pasos que el 303', () => {
  const RET = {
    modelo: '111', ejercicio: 2026, periodo: '4T', nif: '00000000T', nombre: 'APELLIDO INVENTADO', nombre_pila: 'NOMBRE', tipo: 'U', iban: 'ES0000000000000000000000',
    casillas: { '07': 1, '08': 1000, '09': 150, '28': 150, '30': 150 },
  }
  const quien = { usuario: 'u-1', confirmacion: CONF, declaracion: DECL }

  it('el 111: pregunta por el nombre entero, presenta con su fichero, queda «Presentado» y con su justificante', async () => {
    const e = entorno({ datos: RET })
    const s = await presentar(e.d, quien)
    expect(s).toMatchObject({ ok: true, modelo: '111', pide_pdf: false })
    const [consulta, envio] = (e.hacienda as HaciendaDoble).llamadas
    expect(consulta.peticion).toMatchObject({ NIF: '00000000T', ANR: 'APELLIDO INVENTADO NOMBRE', MOD: '111', EJF: '2026' })
    expect(envio.peticion).toMatchObject({ MODELO: '111', EJERCICIO: '2026', PERIODO: '4T' })
    expect((e.hacienda as HaciendaDoble).presentadas).toMatchObject([{ nif: '00000000T', modelo: '111', periodo: '4T' }])
    expect(e.fns()).toEqual(['conta_impuesto_envio_preparar', 'conta_impuesto_envio_fichero', 'conta_impuesto_presentada', 'conta_impuesto_justificante_guardar', 'conta_impuesto_hacienda_apunte'])
    expect(e.rpcs[1].params).toMatchObject({ p_ok: true, p_diseno: DR_RETENCIONES['111'].version })
  })
  it('el 115, igual; y si se repite, Hacienda ya lo tiene y no se manda otra vez', async () => {
    const hacienda = new HaciendaDoble()
    const datos = { ...RET, modelo: '115', casillas: { '01': 1, '02': 1000, '03': 190, '05': 190 } }
    expect((await presentar(entorno({ hacienda, datos }).d, quien)).ok).toBe(true)
    expect(await presentar(entorno({ hacienda, datos }).d, quien)).toMatchObject({ ok: false, motivo: 'ya_presentada' })
    expect(hacienda.llamadas.filter((l) => l.servicio === 'presentar')).toHaveLength(1)
  })
  it('sin el NIF de quien hace el programa, no sale ni se abre el certificado', async () => {
    const e = entorno({ datos: RET })
    const s = await presentar({ ...e.d, programa: { version: '0001', nifDesarrollo: '' } }, quien)
    expect(s).toMatchObject({ ok: false, motivo: 'fichero' })
    expect(s.mensaje).toContain('Falta el NIF de la empresa que hace el programa')
    expect(e.abiertos).toEqual([])
  })
  it('de verdad, solo los modelos que Julio ha autorizado', async () => {
    const e = entorno({ datos: RET })
    expect(await presentar({ ...e.d, modelos: ['303'] }, quien)).toMatchObject({ ok: false, motivo: 'modelo', mensaje: 'El 111 todavía no se presenta desde Sumied. No se ha enviado nada.' })
    expect(e.abiertos).toEqual([])
    expect((e.hacienda as HaciendaDoble).llamadas).toEqual([])
  })
})

describe('presentar el 130, el 131 y el 390: los mismos pasos que los demás', () => {
  const quien = { usuario: 'u-1', confirmacion: CONF, declaracion: DECL }
  const PERSONA = { ejercicio: 2026, periodo: '4T', nif: '00000000T', nombre: 'APELLIDO INVENTADO', nombre_pila: 'NOMBRE', tipo: 'U', iban: 'ES0000000000000000000000', detalle: null }
  const ceros = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1).padStart(2, '0'), 0]))
  const C130 = { ...PERSONA, modelo: '130', casillas: { ...ceros(19), '01': 10000, '02': 4000, '03': 6000, '04': 1200, '05': 300, '06': 100, '07': 800, '12': 800, '14': 800, '17': 800, '19': 800 } }
  const C390 = {
    ...PERSONA, modelo: '390', periodo: '0A', nif: 'B00000000', nombre: 'EMPRESA INVENTADA SL', nombre_pila: null, tipo: null, iban: null, redeme: false, caja: false,
    actividades: [{ descripcion: 'COMERCIO DE PRUEBA', codigo: '471', epigrafe: '647' }], casillas: {},
  }

  it('el 130: domiciliado, con su fichero y el NIF de quien hace el programa; queda «Presentado» con su justificante', async () => {
    const e = entorno({ datos: C130 })
    expect(await presentar(e.d, quien)).toMatchObject({ ok: true, modelo: '130', pide_pdf: false })
    const [consulta, envio] = (e.hacienda as HaciendaDoble).llamadas
    expect(consulta.peticion).toMatchObject({ ANR: 'APELLIDO INVENTADO NOMBRE', MOD: '130', EJF: '2026' })
    expect(envio.peticion).toMatchObject({ MODELO: '130', EJERCICIO: '2026', PERIODO: '4T' })
    expect(e.rpcs[1].params).toMatchObject({ p_ok: true, p_diseno: 'DR130e15v12' })
    expect(e.fns()).toContain('conta_impuesto_presentada')
  })
  it('un 130 que Hacienda rechazaría (las sumas no dan, sin cuenta) no abre el certificado, y dice cómo presentarlo a mano', async () => {
    for (const malo of [{ casillas: { ...C130.casillas, '07': 900 } }, { iban: null }]) {
      const e = entorno({ datos: { ...C130, ...malo } })
      expect(await presentar(e.d, quien)).toMatchObject({ ok: false, motivo: 'fichero' })
      expect(e.abiertos).toEqual([])
      expect((e.hacienda as HaciendaDoble).llamadas).toEqual([])
    }
  })
  it('el 131 sin el detalle de sus actividades no sale', async () => {
    const e = entorno({ datos: { ...PERSONA, modelo: '131', casillas: { ...ceros(15), '01': 5000, '02': 200, '07': 200, '10': 200, '13': 200, '15': 200 } } })
    expect(await presentar(e.d, quien)).toMatchObject({ ok: false, motivo: 'fichero' })
    expect(e.abiertos).toEqual([])
  })
  it('sin el NIF de quien hace el programa, ni el 130 ni el 390', async () => {
    for (const datos of [C130, C390]) {
      const e = entorno({ datos })
      expect(await presentar({ ...e.d, programa: { version: '0001', nifDesarrollo: '' } }, quien)).toMatchObject({ ok: false, motivo: 'fichero' })
      expect(e.abiertos).toEqual([])
    }
  })
  it('de verdad, solo si Julio ha autorizado ese modelo', async () => {
    for (const datos of [C130, C390]) {
      const e = entorno({ datos })
      expect(await presentar({ ...e.d, modelos: ['111', '115'] }, quien)).toMatchObject({ ok: false, motivo: 'modelo' })
      expect((e.hacienda as HaciendaDoble).llamadas).toEqual([])
    }
  })
  it('el 390: por la empresa, del año entero (0A) y con su diseño', async () => {
    const e = entorno({ datos: C390 })
    const s = await presentar(e.d, quien)
    expect(s).toMatchObject({ ok: true, modelo: '390' })
    expect((e.hacienda as HaciendaDoble).llamadas[1].peticion).toMatchObject({ MODELO: '390', EJERCICIO: '2026', PERIODO: '0A' })
  })
})

describe('lo que nunca puede pasar al presentar', () => {
  const quien = { usuario: 'u-1', confirmacion: CONF, declaracion: DECL }

  it('en el entorno de pruebas de Hacienda no queda «Presentado» ni se guarda su justificante: se dice que es una prueba', async () => {
    const e = entorno({ hacienda: Object.defineProperty(new HaciendaDoble(), 'entorno', { value: 'pruebas' }) })
    const s = await presentar(e.d, quien)
    expect(s).toMatchObject({ ok: true, prueba: true })
    expect(s.mensaje).toMatch(/^PRUEBA, no es una presentación\..*La declaración sigue sin presentar\.$/)
    expect(e.fns()).not.toContain('conta_impuesto_presentada')
    expect(e.fns()).not.toContain('conta_impuesto_justificante_guardar')
    expect(e.pdfs).toEqual([])
    expect(e.rpcs.at(-1)?.params).toMatchObject({ p_service: 'present', p_result: 'ok', p_detail: { prueba: true } })
  })
  it('si Hacienda lo acepta y la base no lo apunta, no se pierde el CSV ni se dice que no se ha enviado', async () => {
    const e = entorno({ noApunta: true })
    const s = await presentar(e.d, quien)
    expect(s).toMatchObject({ ok: false, motivo: 'sin_apuntar' })
    expect(s.csv).toMatch(/^DOBLE/)
    expect(s.mensaje).toContain('ESTÁ PRESENTADO: no lo mandes otra vez.')
    expect(s.mensaje).toContain(String(s.csv))
    expect(e.fns().filter((f) => f === 'conta_impuesto_presentada')).toHaveLength(3)
    // Ni en el registro de la declaración ni en el uso del certificado va el CSV entero.
    expect(JSON.stringify(e.rpcs.filter((x) => x.fn === 'conta_impuesto_hacienda_apunte'))).not.toContain(String(s.csv))
    expect(JSON.stringify(e.usos)).not.toContain(String(s.csv))
  })
  it('si falla guardar el PDF, sigue presentado y se pide subirlo', async () => {
    const e = entorno()
    const s = await presentar({ ...e.d, guardarPdf: () => Promise.reject(new Error('almacén')) }, quien)
    expect(s).toMatchObject({ ok: true, pide_pdf: true })
  })
  it('si se corta al enviarlo por algo que no se reconoce, no se sabe si ha llegado', async () => {
    const hacienda = new HaciendaDoble()
    hacienda.presentar = () => Promise.reject(new TypeError('red'))
    const s = await presentar(entorno({ hacienda }).d, quien)
    expect(s).toMatchObject({ ok: false, incierto: true })
    expect(s.mensaje).toContain('no sabemos si ha llegado a Hacienda')
  })
})

describe('la puerta: cerrada salvo que Julio la abra', () => {
  const lunes10 = new Date('2026-10-19T08:00:00Z') // lunes, 10:00 en Madrid
  it('sin nada, cerrada; y cerrada se niega a todo con su mensaje', async () => {
    expect(comprobarPuerta({ entorno: undefined, autorizacion: undefined, ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toBe('cerrada')
    await expect(new HaciendaCerrada().consultar()).rejects.toThrow(CERRADA)
  })
  it('el doble, nunca contra producción', () => {
    expect(comprobarPuerta({ entorno: 'doble', autorizacion: undefined, ahora: lunes10, esProduccion: false, usuario: 'u-1' })).toBe('doble')
    expect(() => comprobarPuerta({ entorno: 'doble', autorizacion: undefined, ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toThrow(PuertaCerrada)
  })
  it('el entorno de pruebas: con la autorización de ESE día, y en laborable de 8 a 15 (Madrid)', () => {
    const p = (ahora: Date, autorizacion?: string) => () => comprobarPuerta({ entorno: 'pruebas', autorizacion, ahora, esProduccion: false, usuario: 'U-1' })
    expect(p(lunes10, 'pruebas:2026-10-19:u-1')()).toBe('pruebas')
    expect(p(lunes10, 'pruebas:2026-10-19:otra')()).toBe('cerrada') // solo la persona que prueba
    expect(p(lunes10, 'pruebas:2026-10-19')).toThrow(PuertaCerrada) // sin decir quién, nadie
    expect(p(lunes10)).toThrow('El entorno de pruebas de Hacienda no está autorizado para hoy (2026-10-19). No se ha enviado nada.')
    expect(p(lunes10, 'pruebas:2026-10-16:u-1')).toThrow(PuertaCerrada)
    expect(p(new Date('2026-10-19T13:00:00Z'), 'pruebas:2026-10-19:u-1')).toThrow('El entorno de pruebas de Hacienda solo se usa en laborable, de 8:00 a 15:00. No se ha enviado nada.')
    expect(p(new Date('2026-10-19T05:30:00Z'), 'pruebas:2026-10-19:u-1')).toThrow(PuertaCerrada) // 7:30
    expect(p(new Date('2026-10-17T08:00:00Z'), 'pruebas:2026-10-17:u-1')).toThrow(PuertaCerrada) // sábado
  })
  it('producción: solo con su autorización', () => {
    expect(() => comprobarPuerta({ entorno: 'produccion', autorizacion: undefined, ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toThrow('Presentar en Hacienda de verdad no está autorizado. No se ha enviado nada.')
    expect(comprobarPuerta({ entorno: 'produccion', autorizacion: 'produccion:111', ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toBe('produccion')
    expect(() => comprobarPuerta({ entorno: 'produccion', autorizacion: 'produccion', ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toThrow(PuertaCerrada)
    expect(modelosAutorizados('produccion:303,111')).toEqual(['303', '111'])
    expect(modelosAutorizados('produccion')).toEqual([])
    expect(() => comprobarPuerta({ entorno: 'www1', autorizacion: 'produccion', ahora: lunes10, esProduccion: true, usuario: 'u-1' })).toThrow(PuertaCerrada)
  })
})

// Los ejemplos de las Especificaciones de Presentación Directa, Consulta y
// Validación v3.0 (§1.3), tal cual, con sus datos de relleno. El PDF trae
// comillas tipográficas y le falta una coma detrás del NRE: aquí, JSON válido.
const CORRECTA_OFICIAL = {
  'CodigoSeguroVerificacion ': 'AAAAAAAAAAAAAAAA', Fecha: '2020-09-03', Hora: '14:04', Expediente: '2020111111111111',
  NIFPresentador: '999999999', ApellidosNombrePresentador: 'XXXXXXXXXXXX', TipoRepresentacion: 'Colaborador',
  NIFDeclarante: '88888888', ApellidosNombreDeclarante: 'YYYYYYYYYYY', Modelo: '111', Ejercicio: '2020', Periodo: '01',
  Justificante: '9999999999999', Idioma: 'ES', urlPdf: 'https://www2.agenciatributaria.gob.es/wlpl/...', NRE: ' VEG4910000646BGFKQJ1LW',
  avisos: ['20932 - Verifique el contenido de las claves 00634 (pág. 42)', '20933 - Verifique el contenido de las claves 00635 (pág. 42) y 00211 (pág. 37)'],
  advertencias: ['16412 - No puede aplicarse la clave [00583] mientras existan saldos pendientes de aplicación de deducciones por doble imposición',
    '16413 - No puede aplicarse la clave [00585] mientras existan saldos pendientes'],
}
const ERROR_OFICIAL = 'E00 - Error.  Código de error: E00000000000C Ejemplo 23/10/2020 08:49:12'

// La consulta, con los campos y las longitudes de consultas.xsd.
const declaracion = (o: { csv?: string } = {}) =>
  '<respuestaCorrecta><ejercicio>2026</ejercicio><modelo>303</modelo><periodo>3T</periodo><nif>B00000000</nif>' +
  `<csv>${o.csv ?? 'ABCDEFGHIJKL1234'}</csv><expediente>202630300000000A</expediente><justificante>3032600000001</justificante>` +
  '<fechaYHoraPresentacion>2026-10-15T10:00:00</fechaYHoraPresentacion></respuestaCorrecta>'
const consulta = (dentro: string) => `<?xml version="1.0" encoding="UTF-8"?><servicioConsultasDirectas>${dentro}</servicioConsultasDirectas>`

describe('leer lo que contesta Hacienda', () => {
  it('una presentación correcta: el ejemplo oficial', () => {
    const esperado = {
      ok: true, csv: 'AAAAAAAAAAAAAAAA', fecha: '2020-09-03', hora: '14:04', expediente: '2020111111111111', justificante: '9999999999999',
      nifPresentador: '999999999', tipoRepresentacion: 'Colaborador', nifDeclarante: '88888888', nrc: null, importe: null,
      urlPdf: 'https://www2.agenciatributaria.gob.es/wlpl/...', avisos: CORRECTA_OFICIAL.avisos, advertencias: CORRECTA_OFICIAL.advertencias,
    }
    expect(leerPresentacion(JSON.stringify({ respuesta: { correcta: CORRECTA_OFICIAL } }))).toEqual(esperado)
    // El nombre del CSV lleva un espacio en el ejemplo; sin él, igual.
    const { 'CodigoSeguroVerificacion ': csv, ...resto } = CORRECTA_OFICIAL
    expect(leerPresentacion(JSON.stringify({ respuesta: { correcta: { CodigoSeguroVerificacion: csv, ...resto } } }))).toEqual(esperado)
  })
  it('con errores: el ejemplo oficial, cada uno con su código, y sin CSV', () => {
    expect(leerPresentacion(JSON.stringify({ respuesta: { errores: [ERROR_OFICIAL, 'El servicio no está disponible'] } })))
      .toEqual({ ok: false, errores: [{ codigo: 'E00000000000C', texto: 'Ejemplo 23/10/2020 08:49:12' }, { codigo: 'SIN_CODIGO', texto: 'El servicio no está disponible' }] })
  })
  it('lo que no se entiende es «no sabemos si se ha presentado», nunca un sí ni un no', () => {
    expect(() => leerPresentacion('<html>error</html>')).toThrow(RespuestaRara)
    for (const x of ['{}', 'null', '[]', '{"respuesta":{}}', '{"respuesta":{"correcta":{"Justificante":"9999999999999"}}}', '{"respuesta":{"errores":[]}}']) {
      expect(() => leerPresentacion(x)).toThrow('Hacienda ha contestado sin CSV y sin errores. No sabemos si se ha presentado: compruébalo antes de repetir.')
    }
  })
  it('la consulta (consultas.xsd): las declaraciones con su CSV', () => {
    const una = { ejercicio: '2026', modelo: '303', periodo: '3T', nif: 'B00000000', csv: 'ABCDEFGHIJKL1234', expediente: '202630300000000A',
      justificante: '3032600000001', justificanteAnterior: null, fechaHora: '2026-10-15T10:00:00' }
    expect(leerConsulta(consulta(declaracion()))).toEqual([una])
    expect(leerConsulta(consulta(declaracion() + declaracion({ csv: 'ZZZZZZZZZZZZ9999' })))).toEqual([una, { ...una, csv: 'ZZZZZZZZZZZZ9999' }])
    expect(leerConsulta(consulta(declaracion()).replace(/<(\/?)([a-zA-Z_]+)>/g, '<$1ns:$2>'))).toEqual([una])
  })
  it('«no hay ninguna» solo lo dice la respuesta entera del servicio, vacía', () => {
    expect(leerConsulta(consulta(''))).toEqual([])
    expect(leerConsulta('<servicioConsultasDirectas/>')).toEqual([])
  })
  it('un <error> de Hacienda no es «no hay ninguna»: se para y se enseña lo que dice', () => {
    expect(() => leerConsulta(consulta('<error><descripcionError>El par&#225;metro ANR es obligatorio</descripcionError></error>')))
      .toThrow('Hacienda no ha dado la consulta: «El parámetro ANR es obligatorio».')
  })
  it('una página, una respuesta cortada o una declaración a medias tampoco', () => {
    for (const x of ['no es xml', '', '<!DOCTYPE html><html><body>Identificación</body></html>', consulta(declaracion()).slice(0, -20),
      consulta('<otraCosa/>'), consulta(declaracion().replace(/<csv>.*<\/csv>/, ''))]) {
      expect(() => leerConsulta(x)).toThrow(RespuestaRara)
    }
  })
})

describe('lo que se le manda a Hacienda', () => {
  const red = (cuerpo: string) => {
    const pedidas: { url: string; init: RequestInit }[] = []
    const h = new HaciendaAeat('pruebas', {
      crearCliente: () => ({ close: () => {} }),
      pedir: (url, init) => { pedidas.push({ url, init }); return Promise.resolve(new Response(cuerpo)) },
    }, () => Promise.reject(new Error('no')))
    return { h, pedidas }
  }
  const material = { cert: 'c', key: 'k' }

  it('la consulta lleva el NIF, el nombre, el modelo y el ejercicio, que son obligatorios, y en su orden', async () => {
    const { h, pedidas } = red(consulta(''))
    expect(await h.consultar(material, { nif: 'B00000000', nombre: 'Peña & Prueba, S.L.', modelo: '303', ejercicio: 2026, periodo: '3T' })).toEqual([])
    expect(pedidas[0].init.body).toBe('NIF=B00000000&ANR=Pe%C3%B1a+%26+Prueba%2C+S.L.&MOD=303&EJF=2026&PER=3T')
    expect(cuerpoConsultar({ nif: 'B00000000', nombre: 'X', modelo: '303', ejercicio: 2026 })).toEqual({ NIF: 'B00000000', ANR: 'X', MOD: '303', EJF: '2026' })
  })
  it('sin el nombre no se pregunta: ni sale', async () => {
    const { h, pedidas } = red(consulta(''))
    await expect(h.consultar(material, { nif: 'B00000000', nombre: ' ', modelo: '303', ejercicio: 2026 })).rejects.toThrow('Para preguntar a Hacienda hacen falta el NIF, el nombre, el modelo y el ejercicio.')
    expect(pedidas).toEqual([])
  })
  it('la presentación: todos los parámetros, con el NRC vacío si no se paga con él', async () => {
    const p = { modelo: '303', ejercicio: 2026, periodo: '3T', fichero: '<T3030>', firmante: { nif: '00000000T', nombre: 'PERSONA DE PRUEBA', nifEntidad: null } }
    const { h, pedidas } = red(JSON.stringify({ respuesta: { correcta: CORRECTA_OFICIAL } }))
    expect(await h.presentar(material, p)).toMatchObject({ ok: true, csv: 'AAAAAAAAAAAAAAAA' })
    expect(JSON.parse(String(pedidas[0].init.body))).toEqual({ MODELO: '303', EJERCICIO: '2026', PERIODO: '3T', NRC: '', IDI: 'ES', F01: '<T3030>', FIR: 'FirmaBasica', FIRNIF: '00000000T', FIRNOMBRE: 'PERSONA DE PRUEBA' })
    expect(cuerpoPresentar({ ...p, nrc: 'NRC-DE-PRUEBA' }).NRC).toBe('NRC-DE-PRUEBA')
  })
  it('la hora de Hacienda es la de España: +02:00 en verano y +01:00 en invierno', () => {
    expect(horaDeEspana('2026-07-15T10:00:00')).toBe('2026-07-15T10:00:00+02:00')
    expect(horaDeEspana('2027-01-20T09:15')).toBe('2027-01-20T09:15+01:00')
    expect(horaDeEspana('2026-10-15T10:00:00Z')).toBe('2026-10-15T10:00:00Z')
    expect(horaDeEspana('ayer')).toBeNull()
    expect(horaDeEspana(null)).toBeNull()
  })
})

describe('quién firma (FIRNIF, FIRNOMBRE)', () => {
  it('el titular del certificado; si es de representante, la entidad aparte', () => {
    expect(firmanteDelPem(forge, pemPersona)).toEqual({ nif: '00000000T', nombre: 'PERSONA DE PRUEBA', nifEntidad: null })
    expect(firmanteDelPem(forge, pemRepresentante)).toEqual({ nif: '00000000T', nombre: 'PERSONA DE PRUEBA', nifEntidad: 'B00000000' })
  })
  it('el almacén que no deja abrir: se dice con su texto', async () => {
    const e = entorno()
    e.d.almacen.abrir = () => Promise.reject(new AlmacenNoDeja('Esa confirmación ya se usó. Vuelve a pulsar y confirmar.', '42501'))
    expect(await probar(e.d, { usuario: 'u-1', confirmacion: CONF })).toEqual({ ok: false, motivo: 'no_deja', mensaje: 'Esa confirmación ya se usó. Vuelve a pulsar y confirmar.' })
  })
})

describe('I01b · contabilizar después de presentar', () => {
  const persona = (r: { data?: unknown; error?: { message: string } | null; lanza?: boolean }): ClienteBase & { llamadas: unknown[] } => {
    const llamadas: unknown[] = []
    return {
      llamadas,
      rpc(fn, params) {
        llamadas.push([fn, params])
        if (r.lanza) return Promise.reject(new Error('red'))
        return Promise.resolve({ data: r.data ?? null, error: r.error ?? null })
      },
    }
  }
  it('llama a contabilizar con la declaración y devuelve su mensaje', async () => {
    const p = persona({ data: { ok: true, mensaje: 'Contabilizado: asiento 4/12 del 30/09/2026, 477 contra 472 y 6.360,00 € a la 4750.' } })
    const r = await contabilizarTrasPresentar(p, 'd-1')
    expect(p.llamadas).toEqual([['conta_impuesto_303_contabilizar', { p_return: 'd-1' }]])
    expect(r).toEqual({ ok: true, mensaje: 'Contabilizado: asiento 4/12 del 30/09/2026, 477 contra 472 y 6.360,00 € a la 4750.' })
  })
  it('si la base no deja, queda presentado y dice por qué', async () => {
    const r = await contabilizarTrasPresentar(persona({ error: { message: 'El asiento de liquidación lo hace un administrador o un encargado de la empresa.' } }), 'd-1')
    expect(r.ok).toBe(false)
    expect(r.mensaje).toBe('Queda «Presentado» sin contabilizar: El asiento de liquidación lo hace un administrador o un encargado de la empresa.')
  })
  it('si la red falla, no lanza: lo dice', async () => {
    const r = await contabilizarTrasPresentar(persona({ lanza: true }), 'd-1')
    expect(r).toEqual({ ok: false, mensaje: 'Queda «Presentado» sin contabilizar: no se ha podido hablar con la base. Contabilízalo desde la declaración.' })
  })
})

describe('I01b · el fichero oficial, sin llamar a Hacienda', () => {
  const base = (o: { gestiona?: boolean; datos?: Record<string, unknown> } = {}): { b: ClienteBase; fns: string[] } => {
    const fns: string[] = []
    return {
      fns,
      b: {
        rpc(fn) {
          fns.push(fn)
          if (fn === 'conta_impuesto_gestiona') return Promise.resolve({ data: o.gestiona ?? true, error: null })
          if (fn === 'conta_impuesto_303_fichero') return Promise.resolve({ data: { ...DATOS, ...o.datos }, error: null })
          return Promise.resolve({ data: null, error: null })
        },
      },
    }
  }
  const PROGRAMA = { version: '0001', nifDesarrollo: 'B11111111' }
  it('quien gestiona la empresa lo baja, comprobado contra el diseño; no abre ningún certificado', async () => {
    const { b, fns } = base()
    const r = await fichero303(b, PROGRAMA, { usuario: 'u', declaracion: DECL, empresa: 'e' })
    expect(r.ok).toBe(true)
    expect(r).toMatchObject({ nombre: '303_2026_3T.txt' })
    expect(String((r as { fichero: string }).fichero)).toMatch(/^<T3030/)
    expect(fns).toEqual(['conta_impuesto_gestiona', 'conta_impuesto_303_fichero'])
  })
  it('quien no gestiona la empresa, no: ni se piden los datos', async () => {
    const { b, fns } = base({ gestiona: false })
    const r = await fichero303(b, PROGRAMA, { usuario: 'u', declaracion: DECL, empresa: 'e' })
    expect(r).toMatchObject({ ok: false, motivo: 'no_deja' })
    expect(fns).toEqual(['conta_impuesto_gestiona'])
  })
  it('sin el NIF de quien hace el programa (Julio no lo ha puesto), dice qué falta en vez de dar un fichero que Hacienda rechazaría', async () => {
    const r = await fichero303(base().b, { version: '0001', nifDesarrollo: '' }, { usuario: 'u', declaracion: DECL, empresa: 'e' })
    expect(r.ok).toBe(false)
    expect(r.mensaje).toContain('Falta el NIF de la empresa que hace el programa')
  })
})
