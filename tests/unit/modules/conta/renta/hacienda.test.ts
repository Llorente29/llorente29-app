// tests/unit/modules/conta/renta/hacienda.test.ts
//
// REN22 · Pedir los datos fiscales a Hacienda, y pasarlos a la ficha sin pisar lo escrito a mano. Todo inventado.
import { describe, expect, it } from 'vitest'
import { fiscalesDePrueba, leerTexto, pedirFiscales } from '../../../../../supabase/functions/conta-renta-hacienda/hacienda'
import { datosDeHacienda, type DatosFiscales } from '@/modules/conta/renta/fiscales/aRenta'
import { leerFichero } from '@/modules/conta/renta/fiscales/leer'
import { pasarALaFamilia, pasarIngresos, resumenDe } from '@/modules/conta/renta/fiscales/pasar'
import { SIN_INGRESOS, todoVisto, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'

const FICHERO = '0DDFF2025\r\n1\r\n999', NIF = '12345678Z'
const aeat = (cuerpo: string, status = 200) => {
  const urls: string[] = []
  return { urls, pide: (ejercicio = 2025) => pedirFiscales({ cert: 'c', key: 'k' }, { nif: NIF, ejercicio }, { crearCliente: () => ({ close() {} }), pedir: async (url) => { urls.push(url); return new Response(cuerpo, { status }) } }) }
}

describe('pedirlos', () => {
  it('los de esa persona, con los personales', async () => {
    const a = aeat(FICHERO)
    expect(await a.pide()).toEqual({ ok: true, fichero: FICHERO })
    expect(a.urls).toEqual(['https://www1.agenciatributaria.gob.es/wlpl/DFPA-D182/SvDesDF25Pei?nif=12345678Z&pdp=S'])
  })
  it('cada error de Hacienda, con lo que hay que hacer', async () => {
    const motivo = async (t: string, s?: number) => { const r = await aeat(t, s).pide(); return r.ok ? 'ok' : r.motivo }
    expect(await motivo('Error 5001 Contribuyente no ha ratificado su domicilio fiscal.')).toBe('domicilio')
    expect(await motivo('No está autorizado a este Trámite.')).toBe('sin_permiso')
    expect(await motivo('', 403)).toBe('sin_permiso')
    expect(await motivo('Existen problemas en la Identificación del Contribuyente.')).toBe('no_identificado')
    expect(await motivo('<html>', 500)).toBe('no_disponible')
    expect(await motivo('<html>Otra cosa</html>')).toBe('no_disponible')
  })
  it('un ejercicio sin publicar no se pide', async () => {
    const a = aeat(FICHERO)
    expect(await a.pide(2026)).toMatchObject({ ok: false, motivo: 'no_disponible' })
    expect(a.urls).toEqual([])
  })
  it('las eñes, venga en UTF-8 o en Latin-1', () => {
    expect(leerTexto(new TextEncoder().encode('MUÑOZ'))).toBe('MUÑOZ')
    expect(leerTexto(Uint8Array.from([77, 85, 0xD1, 79, 90]))).toBe('MUÑOZ')
  })
})

const inventados = (): DatosFiscales => { const r = fiscalesDePrueba({ nif: NIF, ejercicio: 2025 }); if (!r.ok) throw new Error(r.mensaje); return datosDeHacienda(leerFichero(r.fichero)) }
const con = (ingresos: Partial<Ingresos>, mas: Partial<DatosFiscales> = {}): DatosFiscales => { const d = inventados(); return { ...d, ...mas, ingresos: { ...SIN_INGRESOS, ...ingresos } } }
const yo = (ingresos?: Partial<Ingresos>): PersonaRenta => ({ id: 'yo', papel: 'declarante', nombre: 'Persona de Prueba', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '', ...(ingresos ? { ingresos: { ...SIN_INGRESOS, ...ingresos } } : {}) })

describe('pasarlos a la ficha', () => {
  it('a una vacía, todo; y si no queda nada por aclarar, está todo mirado', () => {
    const r = pasarIngresos(yo(), inventados(), null, false)
    expect(r.persona.ingresos!.listas.pagadores).toEqual([{ clase: 'sueldo', integro: 2_400_000, retencion: 360_000, seguridadSocial: 152_400 }])
    expect(todoVisto(r.persona.ingresos)).toBe(true)
    expect(r.distintos).toEqual([])
  })
  it('lo escrito a mano manda, y se avisa si Hacienda dice otra cosa', () => {
    const r = pasarIngresos(yo({ sueltos: { intereses: 500 }, visto: { ventas: true } }), con({ sueltos: { intereses: 900, donativos: 5_000 }, listas: { ventas: [{ clase: 'fondo', venta: 10, compra: 5 }] } }), null, false)
    expect(r.persona.ingresos!.sueltos).toEqual({ intereses: 500, donativos: 5_000 })
    expect(r.persona.ingresos!.listas.ventas).toBeUndefined()
    expect(r.distintos).toEqual(['bancos', 'ventas'])
  })
  it('lo que ya vino de Hacienda se pone al día', () => {
    const antes = con({ sueltos: { intereses: 500, dividendos: 100 } }), ahora = con({ sueltos: { intereses: 900 } }), p = pasarIngresos(yo(), antes, null, false).persona
    const r = pasarIngresos(p, ahora, antes, false)
    expect(r.persona.ingresos!.sueltos).toEqual({ intereses: 900 })
    expect([r.puestos, r.distintos]).toEqual([['bancos'], []])
  })
  it('un apartado con algo por aclarar no queda mirado; lo desconocido deja abierto «otros»', () => {
    const v = pasarIngresos(yo(), con({}, { mirar: [{ titulo: 'Casa alquilada', que: 'x' }, { titulo: 'Dato nuevo de Hacienda', que: 'y' }] }), null, false).persona.ingresos!.visto
    expect([v.casas, v.otros, v.trabajo]).toEqual([undefined, undefined, true])
  })
  it('las pérdidas de hace más de cuatro años no pasan', () => {
    const r = pasarIngresos(yo(), con({ listas: { pendientes: [{ clase: 'perdida_ahorro', ano: 2020, importe: 1 }, { clase: 'perdida_ahorro', ano: 2021, importe: 2 }] } }), null, false)
    expect(r.persona.ingresos!.listas.pendientes).toEqual([{ clase: 'perdida_ahorro', ano: 2021, importe: 2 }])
  })
  it('añade a los hijos que falten, sin repetir a los que están ni quitar a nadie', () => {
    const hijo = (nombre: string, nacimiento: string) => ({ nif: '', nombre, nacimiento, sexo: null, fallecimiento: null, discapacidad: null, ayuda: false, deLosDos: true, otro: null, recienNacido: false })
    const datos = con({}, { hijos: [hijo('PRUEBA NÚÑEZ ANA', '2015-03-01'), hijo('PRUEBA NUÑEZ LUIS', '2018-05-05')] })
    const ps: PersonaRenta[] = [yo(), { id: 'h', papel: 'descendiente', nombre: 'Ana Prueba Núñez', nacimiento: '', fallecimiento: '', discapacidad: null, comunidad: '' }]
    const r = pasarALaFamilia(ps, new Map([['yo', { datos, antes: null }]]))
    expect(r.personas.map((p) => p.nombre)).toEqual(['Persona de Prueba', 'Ana Prueba Núñez', 'PRUEBA NUÑEZ LUIS'])
    expect(r.personas[0].nacimiento).toBe('1985-01-01')
    expect(r.nuevos).toEqual(['PRUEBA NUÑEZ LUIS'])
    expect(resumenDe({ ...r, distintos: ['bancos'] }, 1)).toBe('Datos de Hacienda traídos. Añadidos a su familia: PRUEBA NUÑEZ LUIS. No se ha tocado lo escrito en «Bancos, dividendos y seguros»: compáralo. Queda 1 cosa por aclarar.')
  })
})
