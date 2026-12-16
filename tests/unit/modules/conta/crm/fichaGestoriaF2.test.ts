// tests/unit/modules/conta/crm/fichaGestoriaF2.test.ts
//
// CRM28 · Ficha de gestoría F2 · Lo puro de «Datos» por secciones (ficha/modeloDatos.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { direccionFiscal, filasVisibles, seccionesDatos, type EntradaDatos } from '@/modules/conta/crm/clientes/ficha/modeloDatos'
import { esSeccionDatos, SECCIONES_DATOS, type Campo } from '@/modules/conta/crm/clientes/campos/modelo'
import type { FiscalCliente } from '@/modules/conta/crm/clientes/ficha/api'

const campo = (clave: string, nombre: string, tipo: Campo['tipo'], seccion: string | null, extra: Partial<Campo> = {}): Campo =>
  ({ id: `id-${clave}`, clave, nombre, tipo, opciones: [], sensible: false, oculto: false, orden: 0, seccion, ...extra })
const fiscal = (p: Partial<FiscalCliente> = {}): FiscalCliente => ({
  legal_name: 'Cliente Inventado SL', trade_name: null, tax_id_type: null, tax_id_check_status: null, entity_kind: null,
  fiscal_street: 'Calle Inventada 1', fiscal_postal_code: '28001', fiscal_city: 'Madrid', fiscal_province: 'Madrid',
  phone: '600000001', email: 'a@ejemplo.invalid', website: null, ...p,
})
const entrada = (p: Partial<EntradaDatos> = {}): EntradaDatos => ({
  nombre: 'Cliente Inventado SL', nif: 'B00000000', fiscal: fiscal(), telefonosBitrix: [], correosBitrix: [], campos: [], valores: {}, tapados: [], ...p,
})
const ids = (e: EntradaDatos) => seccionesDatos(e).map((s) => s.id)

describe('secciones de «Datos»', () => {
  it('las 7 secciones de la maqueta están en su orden y «otros» va aparte', () => {
    expect(SECCIONES_DATOS.map((s) => s.id)).toEqual(['empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta'])
    expect(esSeccionDatos('fiscal')).toBe(true)
    expect(esSeccionDatos('otros')).toBe(false)
    expect(esSeccionDatos(null)).toBe(false)
  })
  it('sin campos del sector salen las siete secciones (regla 7), sin «Otros datos»', () => {
    expect(ids(entrada())).toEqual(['empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta'])
  })
  it('cada campo cae en su sección y los que no tienen van a «Otros datos», al final', () => {
    const e = entrada({
      campos: [campo('iban', 'IBAN', 'texto', 'cobro'), campo('regimen_iva', 'Régimen de IVA', 'texto', 'fiscal'), campo('propio', 'Dato propio', 'texto', null),
        campo('raro', 'Raro', 'texto', 'inventada'), campo('trabajadores', 'Trabajadores', 'numero', 'laboral'), campo('tipo', 'Tipo', 'texto', 'alta')],
      valores: { regimen_iva: 'General', propio: 'algo' },
    })
    expect(ids(e)).toEqual(['empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta', 'otros'])
    const otros = seccionesDatos(e).find((s) => s.id === 'otros')!
    expect(otros.filas.map((f) => f.nombre)).toEqual(['Dato propio', 'Raro'])
  })
  it('un campo oculto no sale', () => {
    expect(ids(entrada({ campos: [campo('x', 'X', 'texto', 'fiscal', { oculto: true })] }))).toEqual(['empresa', 'fiscal', 'contacto', 'cobro', 'socios', 'laboral', 'alta'])
  })
  it('cuenta los vacíos y los esconde hasta que se piden', () => {
    const s = seccionesDatos(entrada({ campos: [campo('a', 'A', 'texto', 'fiscal'), campo('b', 'B', 'texto', 'fiscal')], valores: { a: 'hola' } }))
    const fis = s.find((x) => x.id === 'fiscal')!
    expect(fis.vacios).toBe(1)
    expect(filasVisibles(fis, false).map((f) => f.nombre)).toEqual(['A'])
    expect(filasVisibles(fis, true).map((f) => f.nombre)).toEqual(['A', 'B'])
  })
  it('cada fila lleva su origen y solo se cambia en el sitio lo de Sumied', () => {
    const e = entrada({ telefonosBitrix: ['600000001', '600000002'], correosBitrix: ['b@ejemplo.invalid'] })
    const con = seccionesDatos(e).find((s) => s.id === 'contacto')!
    const tel = con.filas.filter((f) => f.nombre === 'Teléfono')
    expect(tel.map((f) => [f.valor, f.origen, !!f.edicion])).toEqual([['600000001', 'sumied', true], ['600000002', 'bitrix', false]])
    expect(con.filas.find((f) => f.valor === 'b@ejemplo.invalid')).toMatchObject({ origen: 'bitrix', edicion: null, enlace: 'mail' })
    const emp = seccionesDatos(e).find((s) => s.id === 'empresa')!
    expect(emp.filas.find((f) => f.nombre === 'NIF')).toMatchObject({ valor: 'B00000000', edicion: { tipo: 'fiscal', campo: 'nif' } })
    expect(emp.filas.find((f) => f.nombre === 'Web')!.edicion).toBeNull()
  })
  it('lo delicado con valor sale tapado, sin valor, y vacío si no hay nada guardado', () => {
    const iban = campo('iban', 'IBAN', 'texto', 'cobro', { sensible: true })
    const con = seccionesDatos(entrada({ campos: [iban], tapados: ['iban'] })).find((s) => s.id === 'cobro')!
    expect(con.filas[0]).toMatchObject({ valor: null, delicado: { clave: 'iban' } })
    expect(con.vacios).toBe(0)
    const sin = seccionesDatos(entrada({ campos: [iban] })).find((s) => s.id === 'cobro')!
    expect(sin.filas[0].delicado).toBeUndefined()
    expect(sin.vacios).toBe(1)
  })
  it('una ficha sin datos fiscales sigue saliendo, con el nombre de la ficha', () => {
    const emp = seccionesDatos(entrada({ fiscal: null, nif: null })).find((s) => s.id === 'empresa')!
    expect(emp.filas.find((f) => f.nombre === 'Razón social')!.valor).toBe('Cliente Inventado SL')
    expect(emp.filas.find((f) => f.nombre === 'NIF')!.valor).toBeNull()
  })
  it('la dirección se une y vacía es nula', () => {
    expect(direccionFiscal(fiscal())).toBe('Calle Inventada 1, 28001 Madrid, Madrid')
    expect(direccionFiscal(fiscal({ fiscal_street: null, fiscal_postal_code: null, fiscal_city: null, fiscal_province: null }))).toBeNull()
    expect(direccionFiscal(null)).toBeNull()
  })
})
