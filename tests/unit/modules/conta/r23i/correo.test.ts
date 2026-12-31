// tests/unit/modules/conta/r23i/correo.test.ts
//
// R23i · El correo de cada factura emitida: el borrador, las marcas, el remitente (el de Sumied o uno verificado) y lo que
// decide la pantalla (qué se puede enviar, cómo se dice el estado, la confirmación).

import { describe, expect, it } from 'vitest'
import { ASUNTO_BORRADOR, CUERPO_BORRADOR, correoFacturaQbo, dominiosVerificados, marcaQueNoVale, mesEnPalabras, nombreAdjunto, rellenar, remitenteEnvio, textoDelCobro } from '../../../../../supabase/functions/_shared/facturaQboCorreo'
import { estadoEnPalabras, fraseConfirmar, porEnviar, situacion } from '@/modules/conta/gestoria/r23i/enviar'
import type { FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'

const D = { cliente: 'Cliente de Prueba, S.L.', numero: '2026/1/2750', mes: '2026-11', empresa: 'Gestoría de Prueba' }

describe('R23i · el texto', () => {
  it('el mes en palabras', () => {
    expect(mesEnPalabras('2026-11')).toBe('noviembre de 2026')
    expect(mesEnPalabras('2027-01')).toBe('enero de 2027')
  })
  it('rellena las cuatro marcas y deja lo demás', () => {
    expect(rellenar('{cliente} · {numero} · {mes} · {empresa} · {otra}', D)).toBe('Cliente de Prueba, S.L. · 2026/1/2750 · noviembre de 2026 · Gestoría de Prueba · {otra}')
  })
  it('CB4 · emisor, marca, servicios y cobro; sin dato, su párrafo se quita', () => {
    const d = { ...D, emisor: 'Anny Zerpa SL (B00000000)', marca: 'QBO · Anny Zerpa', servicios: 'Gestoría mensual', cobro: 'Cargo de 59,00 € el 3 de diciembre de 2026.' }
    const c = correoFacturaQbo({ asunto: null, cuerpo: null }, d)
    expect(c.asunto).toBe('Factura 2026/1/2750 · noviembre de 2026')
    expect(c.texto).toContain('que Anny Zerpa SL (B00000000) emite a su nombre, por su cuota mensual por los servicios de octubre de 2026: Gestoría mensual.')
    expect(c.texto).toContain('\n\nCargo de 59,00 € el 3 de diciembre de 2026.\n\n')
    expect(c.texto.trim().endsWith('QBO · Anny Zerpa')).toBe(true)
    expect(rellenar('A\n\n{cobro}\n\nB', D)).toBe('A\n\nB')
    expect(rellenar('Servicios: {servicios}. Fin', D)).toBe('Servicios. Fin')
    expect(rellenar('{emisor}|{marca}', D)).toBe('Gestoría de Prueba|Gestoría de Prueba')
    expect(marcaQueNoVale('{emisor} {marca} {servicios} {cobro}')).toBeNull()
  })
  it('CB4 · el texto del cobro', () => {
    expect(textoDelCobro({ confirmado_el: '2026-12-03', total_cent: 5900, estado: 'facturado', gc_cobro_id: 'PM1' })).toBe('Esta factura corresponde al cargo de 59,00 € que se hizo el 3 de diciembre de 2026 por domiciliación bancaria: no tiene que pagar nada más.')
    expect(textoDelCobro(null)).toBeNull()
    expect(textoDelCobro({ confirmado_el: '2026-12-03', total_cent: 5900, estado: 'devuelto', gc_cobro_id: 'PM1' })).toBeNull()
    expect(textoDelCobro({ confirmado_el: '2026-12-03', total_cent: 5900, estado: 'facturado', gc_cobro_id: null })).toBeNull()
    expect(textoDelCobro({ confirmado_el: '2026-12-03', total_cent: 5900, estado: 'facturado', gc_cobro_id: 'PM1', asiento_devolucion: 'x' })).toBeNull()
    expect(textoDelCobro({ total_cent: 5900, estado: 'facturado', gc_cobro_id: 'PM1' })).toBeNull()
  })
  it('dice la marca que no vale', () => {
    expect(marcaQueNoVale('Factura {numero} por {importe}')).toBe('importe')
    expect(marcaQueNoVale('Factura {numero} de {mes}')).toBeNull()
  })
  it('sin texto propio, el borrador; con él, el suyo', () => {
    const b = correoFacturaQbo({ asunto: null, cuerpo: null }, D)
    expect(b.asunto).toBe('Factura 2026/1/2750 · noviembre de 2026')
    expect(b.texto).toContain('Buenos días, Cliente de Prueba, S.L.:')
    expect(b.texto).toContain('Le enviamos adjunta la factura 2026/1/2750 que Gestoría de Prueba emite a su nombre, por su cuota mensual por los servicios de octubre de 2026.')
    expect(b.texto).not.toMatch(/\{|: \.|\n\n\n/)
    expect(b.texto.trim().endsWith('Gestoría de Prueba')).toBe(true)
    const p = correoFacturaQbo({ asunto: 'Tu factura {numero}', cuerpo: 'Hola <b>{cliente}</b>' }, D)
    expect(p.asunto).toBe('Tu factura 2026/1/2750')
    expect(p.html).toContain('Hola &lt;b&gt;Cliente de Prueba, S.L.&lt;/b&gt;')
    expect(ASUNTO_BORRADOR).toContain('{numero}')
  })
  it('el asunto no lleva saltos de línea (cabecera)', () => {
    expect(correoFacturaQbo({ asunto: 'A\r\nBcc: x@y.z {numero}', cuerpo: null }, D).asunto).toBe('A Bcc: x@y.z 2026/1/2750')
  })
  it('el adjunto se llama por su número', () => {
    expect(nombreAdjunto('2026/1/2750')).toBe('Factura 2026-1-2750.pdf')
  })
})

describe('R23i · el remitente', () => {
  const v = dominiosVerificados('')
  it('sin remitente propio, el de Sumied con el nombre de la empresa; las respuestas, al de la empresa', () => {
    const r = remitenteEnvio('Gestoría de Prueba', null, 'Contacto@Ejemplo.test', v)
    expect(r).toEqual({ ok: true, from: '"Gestoría de Prueba vía Sumied" <facturas@sumied.com>', correo: 'facturas@sumied.com', replyTo: 'contacto@ejemplo.test' })
  })
  it('uno propio de un dominio sin verificar: no se manda, y se dice', () => {
    const r = remitenteEnvio('Gestoría de Prueba', 'facturas@ejemplo.test', null, v)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.porque).toContain('ejemplo.test aún no está verificado')
  })
  it('uno propio de un dominio verificado: sale de él', () => {
    const r = remitenteEnvio('Gestoría de Prueba', 'facturas@ejemplo.test', null, dominiosVerificados('ejemplo.test'))
    expect(r).toEqual({ ok: true, from: '"Gestoría de Prueba" <facturas@ejemplo.test>', correo: 'facturas@ejemplo.test', replyTo: null })
  })
  it('sumied.com siempre está verificado', () => {
    expect(dominiosVerificados(' Ejemplo.test , ')).toEqual(['sumied.com', 'ejemplo.test'])
  })
})

const f = (x: Partial<FacturaParaEnviar> = {}): FacturaParaEnviar => ({
  invoiceId: 'i1', serie: '1', clienteCodigo: 1, prueba: false, numero: '2026/1/1', fecha: '2026-11-30', totalCent: 12100, partyId: 'p1',
  cliente: 'Cliente Uno', correo: 'uno@ejemplo.test', correoVale: true, pdfPath: 'a/ventas/i1/x.pdf', conPdf: true, envios: 0, yaEnviada: false, ultimo: null, ...x,
})

describe('R23i · la pantalla', () => {
  it('qué se puede enviar', () => {
    expect(situacion(f()).tipo).toBe('lista')
    expect(situacion(f({ correo: null, correoVale: false })).tipo).toBe('sin_correo')
    expect(situacion(f({ correo: 'mal', correoVale: false })).tipo).toBe('correo_malo')
    expect(situacion(f({ conPdf: false })).tipo).toBe('sin_pdf')
    expect(situacion(f({ yaEnviada: true, ultimo: { estado: 'enviada', para: 'uno@ejemplo.test', at: '2026-12-01T08:30:00Z', enviadaAt: '2026-12-01T08:30:00Z', motivo: null, quien: 'A' } })).tipo).toBe('enviada')
    expect(situacion(f({ ultimo: { estado: 'rebotada', para: 'x', at: '2026-12-01T08:30:00Z', enviadaAt: null, motivo: 'no existe', quien: null } })).tipo).toBe('rebotada')
    // Un fallo vuelve a la tanda; un rebote, no (antes, la ficha).
    const fallo = f({ invoiceId: 'i2', ultimo: { estado: 'fallo', para: 'x', at: '2026-12-01T08:30:00Z', enviadaAt: null, motivo: 'cerrado', quien: null } })
    const rebote = f({ invoiceId: 'i3', ultimo: { estado: 'rebotada', para: 'x', at: '2026-12-01T08:30:00Z', enviadaAt: null, motivo: null, quien: null } })
    expect(porEnviar([f(), fallo, rebote, f({ invoiceId: 'i4', correo: null, correoVale: false })]).map((x) => x.invoiceId)).toEqual(['i1', 'i2'])
  })
  it('el estado en palabras, con la hora de Madrid', () => {
    expect(estadoEnPalabras(f()).texto).toBe('Sin enviar')
    expect(estadoEnPalabras(f({ ultimo: { estado: 'enviada', para: 'uno@ejemplo.test', at: '2026-12-01T08:30:00Z', enviadaAt: '2026-12-01T08:30:00Z', motivo: null, quien: null } })))
      .toEqual({ texto: 'Enviada el 01/12/2026 a las 09:30 a uno@ejemplo.test', tono: 'bien' })
    expect(estadoEnPalabras(f({ ultimo: { estado: 'fallo', para: 'x', at: '2026-12-01T08:30:00Z', enviadaAt: null, motivo: 'los correos de facturas aún están cerrados', quien: null } })))
      .toEqual({ texto: 'No se envió: los correos de facturas aún están cerrados', tono: 'mal' })
  })
  it('la confirmación cuenta facturas y clientes', () => {
    expect(fraseConfirmar([f(), f({ invoiceId: 'i2', partyId: 'p2' }), f({ invoiceId: 'i3' })], 'Gestoría vía Sumied <facturas@sumied.com>'))
      .toBe('Vas a enviar 3 facturas a 2 clientes desde Gestoría vía Sumied <facturas@sumied.com>. ¿Enviar?')
    expect(fraseConfirmar([f()], 'X')).toBe('Vas a enviar 1 factura a 1 cliente desde X. ¿Enviar?')
  })
})

describe('Firma con logo', () => {
  const F = { activa: true, nombre: 'Anny Zerpa', empresa: 'QBO INTEGRITY, S.L.', lema: 'Tu asesoría online de confianza', direccion: 'Avenida Ensanche de Vallecas\nMadrid, Madrid',
    telefonos: '654713843 - 633010460', correo: 'contacto@asesoriaqbo.es', aviso: null, conLogo: true }
  it('sin firma o apagada, el correo es el de siempre', () => {
    const a = correoFacturaQbo({ asunto: null, cuerpo: null }, D)
    expect(correoFacturaQbo({ asunto: null, cuerpo: null }, D, { ...F, activa: false }).html).toBe(a.html)
    expect(a.logoCid).toBeNull()
  })
  it('con firma: texto, HTML con el logo incrustado y el aviso con el nombre de la empresa', () => {
    const c = correoFacturaQbo({ asunto: null, cuerpo: null }, D, F)
    expect(c.logoCid).toBe('firma-logo')
    expect(c.html).toContain('src="cid:firma-logo"')
    expect(c.html).toContain('Anny Zerpa')
    expect(c.html).toContain('mailto:contacto@asesoriaqbo.es')
    expect(c.html).toContain('autorización escrita de QBO INTEGRITY, S.L., en virtud')
    expect(c.texto).toContain('Teléfono: 654713843 - 633010460')
    expect(c.texto).toContain('autorización escrita de QBO INTEGRITY, S.L., en virtud')
  })
  it('sin logo (o sin dónde ponerlo) no hay imagen', () => {
    expect(correoFacturaQbo({ asunto: null, cuerpo: null }, D, F, null).html).not.toContain('<img')
    expect(correoFacturaQbo({ asunto: null, cuerpo: null }, D, { ...F, conLogo: false }).logoCid).toBeNull()
  })
  it('escapa lo que escribe la empresa', () => {
    const c = correoFacturaQbo({ asunto: null, cuerpo: null }, D, { ...F, nombre: '<script>x</script>', aviso: 'Hola <b>{empresa}</b>' })
    expect(c.html).not.toContain('<script>')
    expect(c.html).toContain('Hola &lt;b&gt;QBO INTEGRITY, S.L.&lt;/b&gt;')
  })
})

describe('R23i · cuota frente a suelto (Julio, 22/12)', () => {
  const guardado = 'Le enviamos adjunta la factura {numero}, de los servicios de {mes}.'
  const datos = { cliente: 'Cliente de Prueba', numero: '2027/1/1', mes: '2027-01', empresa: 'Gestoría de Prueba' }
  it('una cuota: los servicios del mes anterior, con el texto ya guardado', () => {
    expect(correoFacturaQbo({ asunto: null, cuerpo: guardado }, { ...datos, mesDeCuota: '2027-01' }).texto)
      .toContain('la factura 2027/1/1, de su cuota mensual por los servicios de diciembre de 2026.')
  })
  it('un atrasado facturado después conserva el mes de su cargo', () => {
    expect(correoFacturaQbo({ asunto: null, cuerpo: guardado }, { ...datos, mesDeCuota: '2026-12' }).texto).toContain('servicios de noviembre de 2026.')
  })
  it('un suelto o un extra: sin la frase del mes', () => {
    expect(correoFacturaQbo({ asunto: null, cuerpo: guardado }, { ...datos, mesDeCuota: null }).texto).toContain('la factura 2027/1/1.')
    const serie = correoFacturaQbo({ asunto: null, cuerpo: null }, { ...datos, mesDeCuota: null, servicios: 'Alta de autónomo' }).texto
    expect(serie).toContain('emite a su nombre, por estos conceptos: Alta de autónomo.')
    expect(serie).not.toContain('servicios de')
  })
})

describe('Julio, 22/12 · el texto del correo de factura, de tú o de vosotros', () => {
  const texto = 'Buenos días, {cliente}:\n\nTe enviamos adjunta la factura {numero}, de los servicios de {mes}.\n\nSi tienes cualquier duda sobre ella, puedes responder a este mismo correo.\n\nUn saludo,\nQBO Integrity, S.L.'
  const d = { cliente: 'Cliente Inventado', numero: '2027/1/1', mes: '2027-01', empresa: 'Empresa Inventada', mesDeCuota: '2027-01' }

  it('a una persona, de tú y por los servicios del mes anterior; se despide con el nombre', () => {
    const t = rellenar(texto, { ...d, trato: 'tu' })
    expect(t).toContain('Te enviamos adjunta la factura 2027/1/1, de tu cuota mensual por los servicios de diciembre de 2026.')
    expect(t.endsWith('Un saludo,\nQBO Integrity, S.L.')).toBe(true)
  })
  it('a una sociedad, de vosotros', () => {
    const t = rellenar(texto, { ...d, trato: 'vosotros' })
    expect(t).toContain('Os enviamos adjunta la factura 2027/1/1, de vuestra cuota mensual por los servicios de diciembre de 2026.')
    expect(t).toContain('Si tenéis cualquier duda sobre ella, podéis responder a este mismo correo.')
  })
  it('lo que no es cuota no habla de ningún mes', () => {
    expect(rellenar(texto, { ...d, mesDeCuota: null, trato: 'tu' })).toContain('Te enviamos adjunta la factura 2027/1/1.')
  })
})

describe('Julio, 22/12 · texto de serie sin mes ni conceptos', () => {
  it('no deja una coma suelta', () => {
    const t = rellenar(CUERPO_BORRADOR, { ...D, emisor: 'Emisor Inventado', mesDeCuota: null })
    expect(t).toContain('que Emisor Inventado emite a su nombre.')
  })
})

describe('Julio, 31/12 · el asunto dice el mes de los servicios', () => {
  const d = { cliente: 'Cliente Inventado', numero: '2027/1/1', mes: '2027-01', empresa: 'Empresa Inventada' }
  it('cobro de enero de 2027: diciembre de 2026, sea o no cuota pura', () => {
    expect(rellenar(ASUNTO_BORRADOR, { ...d, mesDelCobro: '2027-01' })).toBe('Factura 2027/1/1 · diciembre de 2026')
    expect(rellenar(ASUNTO_BORRADOR, { ...d, mesDelCobro: '2027-01', mesDeCuota: null })).toBe('Factura 2027/1/1 · diciembre de 2026')
  })
  it('sin cobro o anterior a 2027, como siempre', () => {
    expect(rellenar(ASUNTO_BORRADOR, d)).toBe('Factura 2027/1/1 · enero de 2027')
    expect(rellenar(ASUNTO_BORRADOR, { ...d, mes: '2026-12', mesDelCobro: '2026-12' })).toBe('Factura 2027/1/1 · diciembre de 2026')
  })
})
