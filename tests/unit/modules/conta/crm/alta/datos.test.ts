// Alta del cliente ganado · Lo que un cliente nuevo dice de sí mismo: se limpia, se dice lo primero que falta y se propone un riesgo.
import { describe, expect, it } from 'vitest'
import { esQuePapel, leerIdentificacion, loQueFalta, revisarEl, riesgoPropuesto } from '../../../../../../supabase/functions/_shared/identificacion/datos'

const HOY = '2026-12-26'
const yo = { nombre: ' Persona  Inventada ', nif: '00000000-t', nacimiento: '1980-01-01', lugar: 'Villa Inventada', nacionalidad: 'España', caduca: '2030-01-01' }
const persona = { tipo: 'persona', representante: yo, domicilio: 'Calle Inventada, 1', actividad: 'Un bar', cuenta_propia: true, cargo_publico: false }
const titular = { nombre: 'Persona Inventada', nif: '00000000T', porcentaje: 60, nacimiento: '1980-01-01', nacionalidad: 'España', residencia: 'España' }
const empresa = { ...persona, tipo: 'empresa', nombre: 'Empresa Inventada, S.L.', nif: 'b-00000000', representante: { ...yo, cargo: 'Administrador' }, titulares: [titular] }
const DNI = [{ que: 'dni_delante' }], TODO = [...DNI, { que: 'escrituras' }]

describe('identificación de un cliente', () => {
  it('limpia lo que llega y tira lo que no se pregunta', () => {
    const d = leerIdentificacion({ ...persona, inventado: 1, titulares: [titular], por_cuenta_de: 'nadie' })
    expect(d.nombre).toBe('Persona Inventada'); expect(d.nif).toBe('00000000T'); expect(d.representante.nombre).toBe('Persona Inventada')
    expect(d.titulares).toEqual([]); expect(d.por_cuenta_de).toBe(''); expect(d).not.toHaveProperty('inventado')
    for (const x of [null, 'x', [], { representante: 3, titulares: 'x' }]) expect(leerIdentificacion(x).tipo).toBe('persona')
  })
  it('a una persona no le falta nada', () => expect(loQueFalta(leerIdentificacion(persona), DNI, HOY)).toBeNull())
  it('a una empresa, tampoco', () => expect(loQueFalta(leerIdentificacion(empresa), TODO, HOY)).toBeNull())
  it.each([
    [{ representante: { ...yo, nif: '' } }, 'r.nif'], [{ representante: { ...yo, nacimiento: '2027-01-01' } }, 'r.nacimiento'], [{ representante: { ...yo, caduca: '2026-12-25' } }, 'r.caduca'], [{ representante: { ...yo, lugar: '' } }, 'r.lugar'],
    [{ domicilio: '' }, 'domicilio'], [{ actividad: '' }, 'actividad'], [{ cuenta_propia: null }, 'cuenta_propia'], [{ cuenta_propia: false }, 'cuenta_propia'], [{ cargo_publico: undefined }, 'cargo_publico'], [{ cargo_publico: true }, 'cargo_publico'],
  ])('dice lo que falta: %j', (cambio, donde) => expect(loQueFalta(leerIdentificacion({ ...persona, ...cambio }), DNI, HOY)?.donde).toBe(donde))
  it('sin su documento no vale; una empresa, tampoco sin escrituras', () => {
    expect(loQueFalta(leerIdentificacion(persona), [], HOY)?.donde).toBe('dni_delante'); expect(loQueFalta(leerIdentificacion(empresa), DNI, HOY)?.donde).toBe('escrituras')
  })
  it('los dueños: los que pasan del 25 %, sin sumar más de 100, o quién administra si no hay ninguno', () => {
    const con = (x: object) => loQueFalta(leerIdentificacion({ ...empresa, ...x }), TODO, HOY)?.donde
    expect(con({ titulares: [] })).toBe('titulares'); expect(con({ titulares: [{ ...titular, porcentaje: 25 }] })).toBe('titular-0'); expect(con({ titulares: [titular, titular] })).toBe('titulares')
    expect(con({ titulares: [], sin_titulares: true })).toBe('administradores'); expect(con({ titulares: [], sin_titulares: true, administradores: 'Persona Inventada' })).toBeUndefined()
  })
  it('propone riesgo alto con un cargo público, por cuenta de otro o con un dueño fuera', () => {
    const r = (x: object, de: object = persona) => riesgoPropuesto(leerIdentificacion({ ...de, ...x })).riesgo
    expect(r({})).toBe('normal'); expect(r({ cargo_publico: true })).toBe('alto'); expect(r({ cuenta_propia: false })).toBe('alto')
    expect(r({ titulares: [{ ...titular, residencia: 'Panamá' }] }, empresa)).toBe('alto'); expect(r({ titulares: [{ ...titular, residencia: 'espana' }] }, empresa)).toBe('normal')
  })
  it('con riesgo alto se revisa al año', () => { expect(revisarEl('alto', HOY)).toBe('2027-12-26'); expect(revisarEl('normal', '2028-02-29')).toBe('2031-02-28') })
  it('solo los documentos que se piden', () => { expect(esQuePapel('dni_delante')).toBe(true); expect(esQuePapel('toString')).toBe(false) })
})
