// 26/12 · El visto bueno del cliente en «Impuestos de tus clientes» (impuestos/despacho/vistoCliente.ts).
import { describe, expect, it } from 'vitest'
import type { ClienteDespacho, ModeloCliente } from '@/modules/conta/impuestos/despacho/despacho'
import { cifrasDe, correoResultado, estadoVisto, faltaSuRespuesta, haCambiado, lineaVisto, type Visto } from '@/modules/conta/impuestos/despacho/vistoCliente'

const modelo = (x: Partial<ModeloCliente>): ModeloCliente => ({
  modelo: '303', nombre: 'IVA', cadencia: 'quarterly', ejercicio: 2026, periodo: '4T', estado: 'listo', resultado: 'to_pay', importe: 1234.5,
  plazo_suyo: '2027-02-01', domicilia: false, ...x,
} as ModeloCliente)
const cliente = (modelos: ModeloCliente[]): ClienteDespacho => ({ empresa: 'e1', nombre: 'Empresa Inventada', razon_social: 'Empresa Inventada SL', modelos } as ClienteDespacho)
const visto = (c: ClienteDespacho, x: Partial<Visto> = {}): Visto => ({
  para: 'cliente@ejemplo.es', cifras: cifrasDe(c), pedido_at: '2027-01-10T09:00:00Z', pedido_nombre: null, respuesta: null, respuesta_at: null,
  respuesta_nombre: null, fallo: false, escribio_at: null, ...x,
})
const T = { ejercicio: 2026, periodo: '4T' }

describe('el correo del resultado', () => {
  it('solo lleva lo revisado, con lo que paga, cómo y hasta cuándo', () => {
    const { asunto, texto } = correoResultado(cliente([
      modelo({}), modelo({ modelo: '111', nombre: 'Retenciones', importe: 300, domicilia: true }), modelo({ modelo: '115', nombre: 'Alquileres', importe: 999, estado: 'revisar' }),
      modelo({ modelo: '349', nombre: null, importe: null, resultado: 'no_activity' }),
    ]), T)
    expect(asunto).toBe('Tus impuestos del 4.º trimestre 2026 (Empresa Inventada SL)')
    expect(texto).toMatch(/IVA \(modelo 303\): 1\.234,50 € a ingresar\. Se paga hasta el 01\/02\./)
    expect(texto).toMatch(/Retenciones \(modelo 111\): 300,00 € a ingresar\. Se cobra en tu cuenta\./)
    expect(texto).toContain('Modelo 349: sin nada que pagar.')
    expect(texto).not.toContain('115')
  })
})

describe('en qué está cada cliente', () => {
  const c = cliente([modelo({})])
  it('sin nada revisado no se ofrece; con algo, sí', () => {
    expect(lineaVisto(undefined, cliente([modelo({ estado: 'revisar' })]), '2027-01-12')).toBeNull()
    expect(estadoVisto(undefined, c)).toBe('sin_mandar')
  })
  it('sin contestar cuenta los días; haber escrito no es estar conforme', () => {
    expect(lineaVisto(visto(c), c, '2027-01-14')).toEqual({ texto: 'Sin contestar · 4 días', tono: 'duda' })
    expect(lineaVisto(visto(c), c, '2027-01-10')?.texto).toBe('Mandado hoy')
    expect(estadoVisto(visto(c, { escribio_at: '2027-01-11T09:00:00Z' }), c)).toBe('escribio')
    expect(faltaSuRespuesta(visto(c, { escribio_at: '2027-01-11T09:00:00Z' }), c)).toBe(true)
    expect(faltaSuRespuesta(visto(c, { respuesta: 'conforme', respuesta_at: '2027-01-11T09:00:00Z' }), c)).toBe(false)
  })
  it('si una cifra cambia o hay un modelo nuevo, su sí ya no vale; presentarlo no lo cambia', () => {
    const si = visto(c, { respuesta: 'conforme', respuesta_at: '2027-01-11T09:00:00Z' })
    expect(estadoVisto(si, c)).toBe('conforme')
    expect(estadoVisto(si, cliente([modelo({ estado: 'presentado' })]))).toBe('conforme')
    expect(estadoVisto(si, cliente([modelo({ importe: 1234.51 })]))).toBe('cambio')
    expect(haCambiado(si, cliente([modelo({}), modelo({ modelo: '111' })]))).toBe(true)
  })
  it('un correo que no salió se dice antes que nada', () => {
    expect(lineaVisto(visto(c, { fallo: true }), c, '2027-01-14')?.texto).toBe('El correo no ha salido')
  })
})
