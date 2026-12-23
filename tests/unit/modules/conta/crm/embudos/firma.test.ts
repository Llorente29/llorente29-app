// tests/unit/modules/conta/crm/embudos/firma.test.ts · EMB7 · Un documento de la ficha que se manda a firmar. Datos inventados.
import { describe, expect, it } from 'vitest'
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import { comoVaFirma, etiquetaFirma, filasConstancia, llaveDe, mensajeFirma, pasoAlFirmar, tituloDe, urlFirma, type Firma } from '@/modules/conta/crm/embudos/clientes/firma'
import { historialDe } from '@/modules/conta/crm/embudos/clientes/modelo'

const paso = (nombre: string, orden: number, cierre: PasoEmbudo['cierre'] = null): PasoEmbudo => ({ id: nombre, clave: nombre, nombre, orden, dias_max: null, cierre })
const ENCARGOS = [paso('Enviado', 10), paso('Firmado', 20), paso('En marcha', 30), paso('Entregado', 40, 'ganado')]
const f: Firma = {
  id: 'f1', archivo_id: 'a', ruta: 'x', archivo_nombre: 'Hoja.pdf', titulo: 'Hoja de encargo', huella: 'ab'.repeat(32), empresa: 'Asesoría Inventada SL', estado: 'enviado', canales: ['correo'],
  enviado_at: '2026-12-23T10:00:00Z', caduca_at: '2027-02-21T10:00:00Z', token: 't', aperturas: 0, abierto_at: null, firmado_at: null, nombre: null, documento: null, cargo: null, ip: null, navegador: null,
}
const firmada: Firma = { ...f, estado: 'firmado', firmado_at: '2026-12-23T18:05:09Z', nombre: 'Persona Inventada', documento: '00000000T', cargo: 'Administradora', ip: '203.0.113.7' }
const HOY = new Date('2026-12-24T10:00:00Z')

describe('mandarlo', () => {
  it('el nombre sale del archivo', () => {
    expect(tituloDe('Encargo_Inventado_2026.PDF')).toBe('Encargo Inventado 2026')
  })
  it('al firmar pasa a «Firmado» solo si está más adelante', () => {
    expect(pasoAlFirmar(ENCARGOS, ENCARGOS[0])).toBe('Firmado')
    expect(pasoAlFirmar(ENCARGOS, ENCARGOS[1])).toBe('')
    expect(pasoAlFirmar([paso('Nuevos', 10), paso('Sin firmar', 20)], paso('Nuevos', 10))).toBe('')
  })
  it('del almacén solo se guarda la llave', () => {
    expect(llaveDe('https://ejemplo.invalid/storage/v1/object/sign/conta-crm/x.pdf?token=a.b.c')).toBe('a.b.c')
    expect(() => llaveDe('https://ejemplo.invalid/x.pdf')).toThrow('Vuelve a intentarlo')
  })
  it('el mensaje lleva el enlace y hasta cuándo vale', () => {
    const m = mensajeFirma({ titulo: 'Hoja de encargo', empresa: 'Asesoría Inventada', url: urlFirma('https://ejemplo.invalid/', 't'), caduca: f.caduca_at })
    expect(m.asunto).toBe('Para firmar: Hoja de encargo')
    expect(m.texto).toContain('\nhttps://ejemplo.invalid/firmar.html?t=t\n')
    expect(m.texto).toContain('vale hasta el 21 de febrero de 2027.')
  })
})

describe('cómo va', () => {
  it('sin abrir, abierto, caducado, sin valor y firmado', () => {
    expect(comoVaFirma(f, HOY)).toMatch(/Aún no ha abierto el enlace$/)
    expect(comoVaFirma({ ...f, aperturas: 2, abierto_at: '2026-12-23T11:00:00Z' }, HOY)).toContain('Ha abierto el enlace 2 veces')
    expect(comoVaFirma(f, new Date('2027-03-01T10:00:00Z'))).toMatch(/Caducó el 21 de febrero de 2027: vuelve a mandarlo$/)
    expect(comoVaFirma(firmada, HOY)).toMatch(/^Lo firmó Persona Inventada \(Administradora\) el /)
    expect([f, firmada, { ...f, estado: 'anulado' as const }].map((x) => etiquetaFirma(x, HOY).texto)).toEqual(['Sin firmar', 'Firmado', 'Sin valor'])
    expect(etiquetaFirma(f, new Date('2027-03-01T10:00:00Z')).texto).toBe('Caducado')
  })
  it('la constancia dice quién, cuándo, desde dónde y qué documento', () => {
    const c = Object.fromEntries(filasConstancia(firmada))
    expect(c['Fecha y hora']).toBe('23 de diciembre de 2026, a las 19:05:09, hora de Madrid')
    expect(c).toMatchObject({ 'Firmado por': 'Persona Inventada', 'DNI, NIE o pasaporte': '00000000T', 'En calidad de': 'Administradora', 'Dirección de internet': '203.0.113.7', Navegador: 'No consta', 'Huella del documento (SHA-256)': f.huella })
    expect(Object.fromEntries(filasConstancia({ ...firmada, cargo: null }))).not.toHaveProperty('En calidad de')
  })
  it('la firma sale en el historial', () => {
    const [h] = historialDe([{ id: 'h', tipo: 'sistema', datos: { firma: 'f1', texto: 'Persona Inventada ha firmado «Hoja».' }, origen: 'firma', autor_id: null, at: '2026-12-23T11:00:00Z' } as never], { pasos: [], campos: [], persona: () => '' })
    expect(h).toMatchObject({ icono: 'firma', titulo: 'Documento firmado', texto: 'Persona Inventada ha firmado «Hoja».' })
  })
})
