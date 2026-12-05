// tests/conta/a01/empresasInactivas.test.ts
//
// A01b · Las empresas inactivas se ven (Julio, 05/12 22:15: «¿y dónde puedo verlo?»): el estado de cada importada, la
// franja, el selector (una inactiva abierta sigue abierta; si no, la primera activa), «Eliminar» apagado hasta que A02
// esté en main, y la ventana de Importación empresa centrada en la zona de trabajo.

import { describe, expect, it } from 'vitest'
import { diaMes, fraseInactiva, rutaEliminar, textoEstado, unirImportadas } from '@/modules/conta/services/empresasInactivasService'
import { empresaQueQuedaActiva, type EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { centrada } from '@/modules/conta/nucleo/ventanas/estado'
import { CONTA } from '@/config/navegacion'

const reg = (codigo: number, company_id: string | null, estado: string, creado_en: string, nombre = `EMPRESA ${codigo}`) =>
  ({ codigo, company_id, nombre, nif: null, aplicacion: 'contabilidad', estado, texto: estado === 'fallida' ? 'No es un .zip' : null, creado_en })

describe('A01b · las importadas, con su estado', () => {
  const regs = [
    reg(1455, 'ca61', 'importada', '2026-12-05T21:05:00Z', 'SIHANA LAEL SL'),
    reg(949, 'e949', 'importada', '2026-12-05T20:00:00Z'),
    reg(77, null, 'fallida', '2026-12-05T20:10:00Z'),
    reg(77, 'e77', 'importada', '2026-12-05T20:30:00Z'),
    reg(88, 'e88', 'importando', '2026-12-05T21:10:00Z'),
  ]
  const empresas = [{ id: 'ca61', is_active: false }, { id: 'e949', is_active: true }, { id: 'e77', is_active: false }, { id: 'e88', is_active: false }]
  const act = [{ company_id: 'e949', activada_en: '2026-12-05T22:30:00Z', activada_por_nombre: 'Julio' }]
  const filas = unirImportadas(regs, empresas, act)

  it('una fila por código (el intento bueno pesa más que el fallido), primero las inactivas', () => {
    expect(filas.map((f) => [f.codigo, f.estado])).toEqual([[1455, 'inactiva'], [77, 'inactiva'], [88, 'importando'], [949, 'activa']])
  })
  it('en palabras', () => {
    expect(filas.map(textoEstado)).toEqual(['Inactiva', 'Inactiva', 'Importándose', 'Activa · activada el 05/12 por Julio'])
    expect(textoEstado({ ...filas[0], estado: 'fallida', texto: 'No es un .zip' })).toBe('No se importó: No es un .zip')
  })
  it('una empresa que ya no está (eliminada) no se puede abrir', () => {
    const [f] = unirImportadas([reg(5, 'borrada', 'importada', '2026-12-05T20:00:00Z')], [], [])
    expect([f.estado, f.companyId]).toEqual(['sin_empresa', null])
  })
})

describe('A01b · la franja y las fechas', () => {
  it('«Empresa inactiva · importada de ERP10 el 05/12», en la hora de Madrid', () => {
    expect(fraseInactiva('2026-12-05T21:05:00Z')).toBe('Empresa inactiva · importada de ERP10 el 05/12')
    expect(diaMes('2026-12-05T23:30:00Z')).toBe('06/12')
    expect(fraseInactiva(null)).toBe('Empresa inactiva')
  })
})

describe('A01b · qué empresa queda abierta', () => {
  const e = (id: string, inactiva = false): EmpresaResumen => ({ id, nombre: id, razonSocial: null, nif: null, completa: true, pasoAlta: null, tieneDireccion: true, inactiva })
  const activas = [e('a'), e('b')]
  const inactivas = [e('ca61', true)]
  it('una inactiva elegida para mirarla sigue abierta', () => {
    expect(empresaQueQuedaActiva(activas, 'ca61', inactivas)?.id).toBe('ca61')
  })
  it('si no está (ya activada o eliminada), la recordada activa o la primera', () => {
    expect(empresaQueQuedaActiva(activas, 'b', inactivas)?.id).toBe('b')
    expect(empresaQueQuedaActiva(activas, 'nada', inactivas)?.id).toBe('a')
    expect(empresaQueQuedaActiva(activas, 'ca61')?.id).toBe('a')
  })
})

describe('A01b · «Eliminar» lo hace A02', () => {
  it('sin la ruta de «Eliminar empresa» en main, apagado; con ella, lleva a la empresa elegida', () => {
    const r = (CONTA.rutas as Record<string, string>).eliminarEmpresa
    if (r) expect(rutaEliminar('ca61')).toMatch(/eliminar-empresa\?empresa=ca61$/)
    else expect(rutaEliminar('ca61')).toBeNull()
  })
})

describe('A01b · la ventana de Importación empresa, centrada', () => {
  it('de su tamaño y en el centro de la zona de trabajo', () => {
    expect(centrada({ width: 1200, height: 700 }, { w: 960, h: 600 })).toEqual({ x: 120, y: 50, w: 960, h: 600 })
  })
  it('si no cabe, del ancho y alto de la zona con su margen', () => {
    expect(centrada({ width: 900, height: 500 }, { w: 960, h: 600 })).toEqual({ x: 12, y: 12, w: 876, h: 476 })
  })
})
