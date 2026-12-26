// tests/unit/modules/conta/renta/deLaFicha.test.ts
//
// REN23 · De la ficha y lo que dijo Hacienda, al fichero oficial, con la misma cifra. Todo inventado.
import { describe, expect, it } from 'vitest'
import { fiscalesDePrueba } from '../../../../../supabase/functions/conta-renta-hacienda/hacienda'
import { datosDeHacienda, type DatosFiscales } from '@/modules/conta/renta/fiscales/aRenta'
import { leerFichero } from '@/modules/conta/renta/fiscales/leer'
import { pasarALaFamilia } from '@/modules/conta/renta/fiscales/pasar'
import { calcularPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import { declaracionDeLaFicha } from '@/modules/conta/renta/presentar/deLaFicha'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'

const RC = '9872023VH5797S0001WX', IBAN = 'ES9121000418450200051332'
const hacienda = (mas: (d: DatosFiscales) => void = () => {}): DatosFiscales => {
  const r = fiscalesDePrueba({ nif: '12345678Z', ejercicio: 2025 })
  if (!r.ok) throw new Error(r.mensaje)
  const d = datosDeHacienda(leerFichero(r.fichero))
  Object.assign(d.titular!, { estadoCivil: 'soltero', comunidad: 'madrid', iban: IBAN })
  mas(d)
  return d
}
const yo: PersonaRenta = { id: 'yo', papel: 'declarante', nombre: 'Prueba Persona', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '' }
function deTodo(h: DatosFiscales, familia: PersonaRenta[] = [yo], modalidad: 'individual' | 'conjunta' = 'individual') {
  const { personas } = pasarALaFamilia(familia, new Map([['yo', { datos: h, antes: null }]]))
  const r = calcularPrerenta({ ejercicio: 2025, modalidad, codigoPostal: null, provincia: null, hoy: '2026-04-10', familia: personas, casasAntes: null, empresas: [] } as Parameters<typeof calcularPrerenta>[0])
  return { r, d: declaracionDeLaFicha({ ejercicio: 2025, calculo: r.calculo!, yo: personas[0], conyuge: personas.find((p) => p.papel === 'conyuge') ?? null, nif: '12345678Z', deHacienda: h, delConyuge: null, epigrafes: [] }) }
}

describe('de la ficha al fichero', () => {
  it('un sueldo: sale el fichero, con la cifra que se le enseña', () => {
    const { r, d } = deTodo(hacienda())
    expect([d.faltan, d.noCabe]).toEqual([[], []])
    expect(d.xml).toContain('12345678Z')
    expect(d.xml).toContain(`<RESINGDEV>${(r.resultado! / 100).toFixed(2)}</RESINGDEV>`)
    expect(d.xml).toContain(IBAN)
  })
  it('casas y donativos, con lo que tiene Hacienda', () => {
    const { d } = deTodo(hacienda((h) => {
      h.casas = [{ referencia: RC, direccion: 'CL INVENTADA 1', municipio: 'MADRID', uso: 'disposicion', catastral: 8_000_000, construccion: 4_000_000, revisado: true, propiedad: 50, dias: 365 }]
      h.ingresos.listas.casas = [{ uso: 'disposicion', dias: 365, catastral: 8_000_000, parte: 50 }]
      h.ingresos.sueltos.donativos = 30_000
    }))
    expect([d.faltan, d.noCabe]).toEqual([[], []])
    expect(d.xml).toContain(RC)
    expect(d.xml).toContain('<IMP1L49>300.00</IMP1L49>')
  })
  it('una casa que no es la de Hacienda se pide: no se le pone otra referencia', () => {
    const { d } = deTodo(hacienda((h) => { h.ingresos.listas.casas = [{ uso: 'disposicion', dias: 365, catastral: 5_000_000 }] }))
    expect(d.xml).toBeNull()
    expect(d.faltan).toEqual(['La referencia catastral y la dirección de su casa 1'])
  })
  it('sin los datos de Hacienda no hay fichero, y se dice qué falta', () => {
    const { r } = deTodo(hacienda()), d = declaracionDeLaFicha({ ejercicio: 2025, calculo: r.calculo!, yo, conyuge: null, nif: '12345678Z', deHacienda: null, delConyuge: null, epigrafes: [] })
    expect(d.xml).toBeNull()
    expect(d.faltan[0]).toBe('Traer sus datos de Hacienda')
  })
  it('con cónyuge en la familia y soltero para Hacienda, se aclara antes', () => {
    const { d } = deTodo(hacienda(), [yo, { ...yo, id: 'c', papel: 'conyuge', nombre: 'Otra Inventada' }])
    expect(d.faltan).toContain('Aclarar si está casado: en su familia hay cónyuge y Hacienda no lo tiene como casado')
  })
})
