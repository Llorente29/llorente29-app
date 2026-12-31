// tests/unit/modules/conta/notificaciones/correo.test.ts
//
// COR1 · Qué correos de contacto@ se leen, qué se acepta de lo que dice la IA y que la recogida no manda nada a nadie. Todo inventado.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sinSaldo } from '../../../../../supabase/functions/_shared/limiteIa'
import { aceptar, conCalma, diaMadrid, esCandidato, fechaDelTitulo, fechaValida, ruta, soloDelTitulo, tituloSinFecha } from '../../../../../supabase/functions/conta-cyn-correo/lectura'
import { plazoInicial, type Notificacion } from '@/modules/conta/notificaciones/modelo'

const correo = (asunto: string, texto = '', ...ficheros: string[]) => ({ asunto, texto, ficheros: ficheros.length ? ficheros : ['documento.pdf'] })

describe('qué correos se leen', () => {
  it('los que el despacho titula con la fecha delante, y los que nombran un organismo y un acto', () => {
    expect(esCandidato(correo('2026 12 29 ACUERDO DE DEVOLUCIÓN BAR INVENTADO SL'))).toBe(true)
    expect(esCandidato(correo('Documento', '', '2026-12-29 Requerimiento Bar Inventado.pdf'))).toBe(true)
    expect(esCandidato(correo('Notificación', 'Te informamos que la Agencia Tributaria ha emitido una resolución'))).toBe(true)
    expect(esCandidato(correo('Providencia de apremio', 'De la TGSS'))).toBe(true)
  })
  it('lo de cada mes, no', () => {
    expect(esCandidato(correo('Recibos de liquidación de cotizaciones 2026 - Noviembre 2026', 'Seguridad Social'))).toBe(false)
    expect(esCandidato(correo('2026 12 Nóminas Bar Inventado SL'))).toBe(false)
    expect(esCandidato(correo('Modelo 303 presentado', 'Justificante de la Agencia Tributaria'))).toBe(false)
    expect(esCandidato(correo('Factura de diciembre', 'Gracias'))).toBe(false)
    expect(esCandidato(correo('Buenos días', 'Te mando el documento'))).toBe(false)
  })
  it('un requerimiento sobre un modelo o unas nóminas, sí', () => {
    expect(esCandidato(correo('2026 12 29 REQUERIMIENTO MODELO 303 BAR INVENTADO SL'))).toBe(true)
  })
})

describe('lo que se acepta de la lectura', () => {
  const at = '2026-12-29T23:30:00Z' // el 30 en Madrid
  const crudo = { es_notificacion: true, organismo: 'Agencia Tributaria', tipo: 'requerimiento', asunto: 'Requerimiento de IVA', referencia: 'INV-1', nif: 'es b-00000000', nombre: 'BAR INVENTADO SL', puesta: '2026-12-20', notificada: '2026-12-28', hasta: '2027-01-14', plazo: '10 días hábiles', resumen: 'Piden las facturas.' }
  it('una notificación, con su NIF limpio y sus fechas', () => {
    expect(aceptar(crudo, { asunto: 'x', at })).toMatchObject({ nif: 'B00000000', notificada: '2026-12-28', hasta: '2027-01-14', tipo: 'requerimiento' })
    expect(aceptar({ ...crudo, es_notificacion: false }, { asunto: 'x', at })).toBeNull()
    expect(aceptar(null, { asunto: 'x', at })).toBeNull()
  })
  it('una fecha imposible o posterior al correo no se propone; sin fecha, la del título', () => {
    const l = aceptar({ ...crudo, notificada: '2027-02-01', puesta: '2026-02-31', hasta: '2026-01-01', nif: '123', tipo: 'inventado' }, { asunto: '2026 12 29 Requerimiento', at })!
    expect(l).toMatchObject({ notificada: '2026-12-29', puesta: null, hasta: null, nif: null, tipo: 'otra' })
    expect(aceptar({ ...crudo, notificada: null }, { asunto: 'Requerimiento', at })!.notificada).toBeNull()
    // LEC1 · El día del título es el del reenvío: no hace segura la fecha. Y la Seguridad Social escribe el NIF con un cero delante.
    expect(aceptar(crudo, { asunto: 'x', at })!.segura).toBe(true)
    expect(aceptar({ ...crudo, notificada: null, nif: '0B00000000' }, { asunto: '2026 12 29 REQUERIMIENTO', at })).toMatchObject({ segura: false, notificada: '2026-12-29', nif: 'B00000000' })
  })
  it('las fechas del título y la del día en Madrid', () => {
    expect(fechaDelTitulo('RV: 2026.1.9 Embargo')).toBe('2026-01-09')
    expect(fechaDelTitulo('2026 13 40 Embargo')).toBeNull()
    expect(tituloSinFecha('2026 12 29 - Embargo de cuentas')).toBe('Embargo de cuentas')
    expect(fechaValida('2026-02-30')).toBeNull()
    expect(diaMadrid(at)).toBe('2026-12-30')
  })
  it('si no se deja leer, entra con el título, o no entra', () => {
    expect(soloDelTitulo({ asunto: '2026 12 29 EMBARGO BAR INVENTADO SL', at })).toMatchObject({ asunto: 'EMBARGO BAR INVENTADO SL', notificada: '2026-12-29', nif: null })
    expect(soloDelTitulo({ asunto: 'Embargo', at })).toBeNull()
  })
  it('la ruta no lleva letras raras y empieza por la cuenta', () => {
    expect(ruta('c', 'h', 1, 'Acción nº 1/2.pdf')).toBe('c/correo/h/1-Accion-n-1-2.pdf')
  })
})

describe('no manda nada', () => {
  const codigo = readFileSync('supabase/functions/conta-cyn-correo/index.ts', 'utf8').replace(/^\s*\/\/.*$/gm, '')
  it('de Gmail solo lee, y no llama a nada que escriba a alguien', () => {
    expect(codigo).not.toMatch(/\/send|\/drafts|\/modify|\/trash|resend|whatsapp|sendEmail|conta_crm_correo_poner|conta_crm_mandar/i)
    for (const l of codigo.match(/gmail<[^\n]*/g) ?? []) expect(l).not.toMatch(/method/)
  })
})

describe('el plazo propuesto', () => {
  const n = (x: Partial<Notificacion>) => ({ estado: 'por_revisar', abierta_at: null, plazo_hasta: null, puesta_at: '2026-12-29T09:00:00Z', abrir_hasta: '2026-12-30T08:00:00Z', ...x }) as Notificacion
  it('lo leído, si lo hay; lo que puso una persona manda', () => {
    expect(plazoInicial(n({ propuesta: { abierta: '2026-12-28', hasta: '2027-01-14' } }), '2026-12-30')).toEqual({ abierta: '2026-12-28', hasta: '2027-01-14', sin: false, origen: 'leido' })
    expect(plazoInicial(n({}), '2026-12-30')).toMatchObject({ abierta: '2026-12-29', hasta: '' })
    expect(plazoInicial(n({ estado: 'abierta', abierta_at: '2026-12-20T10:00:00Z', propuesta: { hasta: '2027-01-14' } }), '2026-12-30')).toMatchObject({ abierta: '2026-12-20', hasta: '', sin: true })
  })
})

describe('el límite de Google', () => {
  const limite = new Error('limite'), es = (e: unknown) => e === limite
  const probar = async (fallos: number, queda = 60_000) => {
    const esperas: number[] = []; let n = 0
    const r = await conCalma(async () => { if (n++ < fallos) throw limite; return 'bien' }, es, () => queda, async (ms) => { esperas.push(ms) }).catch((e: Error) => e.message)
    return { r, esperas }
  }
  it('espera y repite, y se rinde a la cuarta o si no da tiempo', async () => {
    expect(await probar(0)).toEqual({ r: 'bien', esperas: [] })
    expect(await probar(2)).toEqual({ r: 'bien', esperas: [5_000, 12_000] })
    expect(await probar(9)).toEqual({ r: 'limite', esperas: [5_000, 12_000, 25_000] })
    expect(await probar(2, 6_000)).toEqual({ r: 'limite', esperas: [5_000] })
  })
  it('otro fallo sale a la primera', async () => {
    let n = 0
    await expect(conCalma(async () => { n++; throw new Error('permiso') }, es, () => 60_000, async () => {})).rejects.toThrow('permiso')
    expect(n).toBe(1)
  })
})

describe('la IA sin saldo no es un documento ilegible (LEC3)', () => {
  it('distingue el límite de gasto de un 400 del documento', () => {
    expect(sinSaldo('400 You have reached your specified API usage limits. You will regain access on 2027-01-01')).toBe(true)
    expect(sinSaldo('Your credit balance is too low')).toBe(true)
    expect(sinSaldo('400 Could not process PDF')).toBe(false)
  })
})
