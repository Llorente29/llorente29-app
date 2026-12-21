// tests/conta/despacho/unionClientesContar.test.ts
//
// UC1 · El contador de la medición de la unión de clientes: solo números pasan la puerta, y las dudosas salen por su
// código del despacho o su número de Bitrix24, nunca por su nombre o su NIF. Datos inventados.
import { describe, expect, it } from 'vitest'
import { leerCsv, lineas } from '../../../scripts/conta/despacho/union-clientes/contar.mjs'
import { filtrar } from '../../../scripts/conta/lib/salidaSegura.mjs'

const CAB = 'desp,lado,clase,estado,solo_renta,contabilidad,renta,otra_cuenta,origen,registro,empresa,party,otro,nif,codigo,nombre'
const D = 'aaaaaaaa-0000-0000-0000-000000000001'
const csv = [
  CAB,
  `${D},sumied,casa,true,,,false,false,erp10,r1,,p1,p9,B00000001,1000,"Inventada, S.L."`,
  `${D},sumied,falta_en_crm,true,,,true,false,erp10,r2,,,,00000000T,1001,Persona Inventada`,
  `${D},sumied,casa_disputada,true,,general,false,false,erp10,r3,c1,,p9,B00000002,1002,Otra Inventada`,
  `${D},sumied,sin_nif,true,,,false,false,sumied,,c2,,,,,Sin Código Inventada`,
  `${D},crm,casa_ocupada,inactivo,false,,,,,,,p3,,B00000003,company:4321,Cliente Inventado`,
  `${D},crm,falta_en_sumied,activo,true,,,,,,,p4,,00000001R,contact:77,Renta Inventada`,
].join('\n') + '\n'

describe('UC1 · contar la unión de clientes', () => {
  const filas = leerCsv(csv)
  const salida = lineas(filas)

  it('lee el CSV con comas dentro de las comillas', () => {
    expect(filas).toHaveLength(6)
    expect(filas[0].nombre).toBe('Inventada, S.L.')
  })

  it('cuenta por lado y por clase', () => {
    expect(salida).toContain('@@ daaaaaaaa.sumied.total 4')
    expect(salida).toContain('@@ daaaaaaaa.sumied.falta_en_crm.solo_renta 1')
    expect(salida).toContain('@@ daaaaaaaa.crm.falta_en_sumied.solo_renta 1')
    expect(salida).toContain('@@ daaaaaaaa.crm.casa_ocupada.inactivo 1')
  })

  it('las dudosas, por su código o su número de Bitrix24; sin código, solo contadas', () => {
    expect(salida).toContain('@@ daaaaaaaa.sumied.dudosa.casa_disputada.codigo 1002')
    expect(salida).toContain('@@ daaaaaaaa.crm.dudosa.casa_ocupada.bitrix_company 4321')
    expect(salida).toContain('@@ daaaaaaaa.sumied.sin_nif.sin_codigo 1')
  })

  it('todo pasa la puerta y no sale ni un nombre ni un NIF', () => {
    const { retenidas } = filtrar(salida.join('\n'))
    expect(retenidas).toBe(0)
    const texto = salida.join('\n')
    for (const dato of ['Inventad', 'B0000000', '00000000T', '00000001R']) expect(texto).not.toContain(dato)
  })
})
