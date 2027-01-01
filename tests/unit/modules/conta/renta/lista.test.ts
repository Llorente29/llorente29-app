// tests/unit/modules/conta/renta/lista.test.ts
//
// REN24 · Qué aprobada está lista para presentar y qué se dice de las demás. Todo inventado.
import { describe, expect, it } from 'vitest'
import { fiscalesDePrueba } from '../../../../../supabase/functions/conta-renta-hacienda/hacienda'
import { leerXml } from '../../../../../supabase/functions/conta-renta-hacienda/leerXml'
import { datosDeHacienda } from '@/modules/conta/renta/fiscales/aRenta'
import type { FiscalGuardado } from '@/modules/conta/renta/fiscales/api'
import { leerFichero } from '@/modules/conta/renta/fiscales/leer'
import { pasarALaFamilia } from '@/modules/conta/renta/fiscales/pasar'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import { fraseDePresentar, revisar, type Envio, type Presentada } from '@/modules/conta/renta/presentar/lista'
import { calcularPrerenta, type HechaPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import type { Visto } from '@/modules/conta/renta/visto/modelo'

const f = fiscalesDePrueba({ nif: '12345678Z', ejercicio: 2025 })
if (!f.ok) throw new Error(f.mensaje)
const datos = datosDeHacienda(leerFichero(f.fichero))
Object.assign(datos.titular!, { estadoCivil: 'soltero', comunidad: 'madrid', iban: 'ES9121000418450200051332' })
const yo: PersonaRenta = { id: 'yo', papel: 'declarante', nombre: 'Prueba Persona', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '' }
const { personas: familia } = pasarALaFamilia([yo], new Map([['yo', { datos, antes: null }]]))
const r = calcularPrerenta({ ejercicio: 2025, modalidad: 'individual', codigoPostal: null, provincia: null, hoy: '2026-04-10', familia, casasAntes: null, empresas: [] } as Parameters<typeof calcularPrerenta>[0])
const hecha: HechaPrerenta = { cliente: 'c', nombre: 'N', declaracion: 'd', creada: false, resultado: r.resultado, sin130: false, completa: r.detalle.completa, porque: r.detalle.porque, calculo: r.calculo, epigrafes: [] }
const visto = { declaracion_id: 'd', resultado_cents: r.resultado, modalidad: 'individual', aprobado_at: '2026-04-10' } as Visto
const envio = (estado: Envio['estado'], errores: Envio['errores'] = null): Envio => ({ id: 'e', declaracion_id: 'd', estado, csv: null, errores, ruta_pdf: null, enviado_por: 'u', enviado_at: '', cerrado_at: null })
const mirar = (o: Partial<Parameters<typeof revisar>[0]> = {}) => revisar({ nombre: 'N', ejercicio: 2025, visto, hecha, familia, fiscales: [{ papel: 'declarante', datos } as FiscalGuardado], ...o })

describe('las aprobadas', () => {
  it('completa y con lo que aprobó: lista, y el servidor lee en su fichero lo mismo', () => {
    const x = mirar()
    expect(x.faltan).toEqual([])
    expect(leerXml(x.xml!)).toEqual({ nif: '12345678Z', nombre: 'PERSONA DE PRUEBA', ejercicio: 2025, resultadoCents: r.resultado, modalidad: 'individual' })
  })
  it('la que no, con su porqué', () => {
    const porque = (o: Parameters<typeof mirar>[0]) => { const x = mirar(o); expect(x.xml).toBeNull(); return x.faltan.join(' ') }
    expect(porque({ visto: { ...visto, resultado_cents: 1 } })).toMatch(/^Ahora sale otra cosa: a (devolver|ingresar|pagar) .+ Enséñasela otra vez\.$/)
    expect(porque({ hecha: { ...hecha, completa: undefined } })).toContain('aproximada')
    expect(porque({ hecha: { ...hecha, resultado: null, porque: 'Falta algo.' } })).toBe('Falta algo.')
    expect(porque({ ejercicio: 2026 })).toBe('Hacienda aún no ha publicado el formato de la renta de 2026.')
    expect(porque({ fiscales: [] })).toContain('Traer sus datos de Hacienda')
  })
  it('lo que pasó la última vez se dice; una a medias se puede comprobar aunque la cifra haya cambiado', () => {
    expect(mirar({ envio: envio('rechazada', [{ codigo: 'E1', texto: 'No cuadra.' }]) }).antes).toBe('La última vez no salió: No cuadra.')
    const x = mirar({ envio: envio('sin_saber'), visto: { ...visto, resultado_cents: 1 } })
    expect(x.pendiente).toBe(true); expect(x.xml).not.toBeNull()
  })
})

it('lo que se dice al acabar', () => {
  const l = (...e: Presentada['estado'][]) => fraseDePresentar(e.map((estado) => ({ declaracion: '', nombre: '', estado, mensaje: '' })))
  expect(l('presentada')).toBe('Presentada 1 renta.')
  expect(l('presentada', 'presentada', 'rechazada', 'sin_saber')).toBe('Presentadas 2 rentas. Una no ha salido: mira el porqué. De una no se sabe: vuelve a pulsar en unos minutos.')
  expect(l('no_enviada', 'rechazada')).toBe('Ninguna renta presentada. 2 no han salido: mira el porqué.')
})
