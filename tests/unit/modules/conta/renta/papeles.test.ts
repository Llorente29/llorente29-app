// REN14 · Lo que contesta el cliente en el enlace de su renta: qué se pasa a la renta, el mensaje y lo que toca. Lo del servidor, en preguntas.test.ts.
import { describe, expect, it } from 'vitest'
import { SIN_INGRESOS } from '@/modules/conta/renta/prerenta/ingresos'
import { siguienteDe } from '@/modules/conta/renta/mesa/guia'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import { loContestado, mensajeParaCliente, pasarALaRenta, porRevisar, urlPapeles } from '@/modules/conta/renta/mesa/papeles'
import { PREGUNTAS } from '../../../../../supabase/functions/_shared/renta/papeles.ts'

const todoNo = Object.fromEntries(PREGUNTAS.map((p) => [p.clave, { quien: 'no', detalle: '' }]))
const bien = { nacimiento: '1980-05-01', comunidad: 'madrid', vivienda: 'propia', civil: 'soltero', hijos: [], mayores: [], discapacidad: '', apartados: todoNo, aparte: '' }
const persona = (x: Partial<PersonaRenta>): PersonaRenta => ({ papel: 'declarante', nombre: 'Ana Inventada', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '', ...x })

describe('REN14 · a la renta', () => {
  it('rellena lo vacío, añade la familia y da por mirado lo que no tiene', () => {
    const p = pasarALaRenta([persona({})], { ...bien, civil: 'casado', conyuge: { nombre: 'Luis Supuesto', nacimiento: '1979-01-02' }, hijos: [{ nombre: 'Leo Supuesto', nacimiento: '2015-06-07' }], apartados: { ...todoNo, trabajo: { quien: 'yo', detalle: 'Dos empresas' }, bancos: { quien: 'nose', detalle: '' } } }, 2026)
    expect(p.personas.map((x) => [x.papel, x.nombre, x.nacimiento])).toEqual([['declarante', 'Ana Inventada', '1980-05-01'], ['conyuge', 'Luis Supuesto', '1979-01-02'], ['descendiente', 'Leo Supuesto', '2015-06-07']])
    expect(p.personas[0].comunidad).toBe('madrid')
    expect(p.personas[0].ingresos?.visto).toEqual({ casas: true, ventas: true, planes: true, otros: true })
    expect(p.personas[1].ingresos?.visto).toEqual({ trabajo: true, casas: true, ventas: true, planes: true, otros: true })
    expect(p.aMano).toEqual(['Sueldo, pensión o paro: apúntalo con sus documentos, en «Ingresos». Dice: Dos empresas', 'Bancos y seguros: no lo sabe, compruébalo con los datos de Hacienda.'])
  })
  it('lo apuntado manda: no lo pisa, y dice lo que no cuadra', () => {
    const antes = [persona({ nacimiento: '1980-01-01', comunidad: 'galicia', ingresos: { ...SIN_INGRESOS, sueltos: { intereses: 500 } } }), persona({ papel: 'conyuge', nombre: 'Otro Inventado' }), persona({ papel: 'descendiente', nombre: 'SUPUESTO GIL LEO', nacimiento: '2015-06-07' })]
    const copia = structuredClone(antes), p = pasarALaRenta(antes, { ...bien, hijos: [{ nombre: 'Leo Supuesto', nacimiento: '2015-06-07' }, { nombre: 'Eva Supuesto', nacimiento: '2015-06-07' }] }, 2026)
    expect(antes).toEqual(copia)
    expect(p.personas.map((x) => x.nombre)).toEqual(['Ana Inventada', 'Otro Inventado', 'SUPUESTO GIL LEO', 'Eva Supuesto'])
    expect(p.personas[0]).toMatchObject({ nacimiento: '1980-01-01', comunidad: 'galicia' })
    expect(p.personas[0].ingresos?.visto.bancos).toBeUndefined()
    expect(p.aMano.join(' ')).toMatch(/01\/05\/1980.*Galicia.*Otro Inventado.*Tiene hijos y no está casado.*algo apuntado/)
  })
  it('pasarlo dos veces no cambia nada más', () => {
    const uno = pasarALaRenta([persona({})], { ...bien, hijos: [{ nombre: 'Leo Supuesto', nacimiento: '2015-06-07' }] }, 2026)
    expect(pasarALaRenta(uno.personas, { ...bien, hijos: [{ nombre: 'Leo Supuesto', nacimiento: '2015-06-07' }] }, 2026).cambios).toEqual([])
  })
  it('foral no se apunta como comunidad', () => {
    const p = pasarALaRenta([persona({})], { ...bien, comunidad: 'foral' }, 2026)
    expect(p.personas[0].comunidad).toBe('')
    expect(p.aMano[0]).toContain('hacienda foral')
  })
  it('el mensaje lleva la llave detrás de la almohadilla, y lo contestado se lee', () => {
    const url = urlPapeles('https://ejemplo.invalid', 'a'.repeat(32))
    expect(new URL(url).search).toBe('')
    expect(mensajeParaCliente(url, 2026, '2027-02-10T10:00:00Z')).toContain('10 de febrero')
    expect(loContestado(bien)).toContainEqual({ que: 'Ventas', dice: 'No' })
  })
  it('lo que toca: revisar va lo primero, hasta que se revisa', () => {
    const e = { declaracion_id: 'd', caduca_at: null, abierto_at: null, bloqueado: false, enviado_at: '2027-01-01', revisado_at: null as string | null, papeles: 2, sin_ver: 2 }
    const x = { paso: { id: 'p', clave: 'pedidos', nombre: 'Papeles pedidos', orden: 20, dias_max: null, cierre: null }, dias: 1, situacion: 'confirmado' as const, libros: true, pre: null, personal: { faltan: [], propone: { nacimiento: null, comunidad: null } }, empezada: false, empieza: null }
    expect(siguienteDe({ ...x, enlace: e })?.accion).toBe('revisar')
    expect(siguienteDe({ ...x, enlace: { ...e, revisado_at: '2027-01-02' } })?.accion).toBe('calcular')
    expect(porRevisar(undefined)).toBe(false)
  })
})
