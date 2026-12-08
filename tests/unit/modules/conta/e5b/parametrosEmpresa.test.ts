// tests/unit/modules/conta/e5b/parametrosEmpresa.test.ts
//
// E5b · Las reglas de «Parámetros de empresa» (lib/parametrosEmpresa.ts): qué se enseña, qué se cambia, qué se guarda
// (solo lo cambiado; sin fila = apagado) y la frase de lo guardado.

import { describe, expect, it } from 'vitest'
import {
  ANALITICA_FIJA, NIVELES, OPCIONES_ACTIVAS, OPCIONES_FUNCIONAMIENTO, borradorDe, cuantosCambios, hayCambios, nivelesAGuardar,
  perfilAGuardar, porQueNoSeGuarda, siempreAsi, textoGuardado, type DatosParametros,
} from '@/modules/conta/lib/parametrosEmpresa'

const DATOS: DatosParametros = {
  conPerfil: true, criterioCaja: false, sii: false, planPymes: true, digitos: 8, prorrata: null,
  niveles: [
    { eje: 'local', existe: true, activo: true, nombre: 'Local', plural: 'Locales' },
    { eje: 'marca', existe: true, activo: true, nombre: 'Marca', plural: 'Marcas' },
    { eje: 'plataforma', existe: false, activo: false, nombre: 'Plataforma', plural: 'Plataformas' },
  ],
}

describe('E5b · lo que se enseña (reglas 1 y 4)', () => {
  it('las opciones de ERP10: el criterio de caja se cambia aquí; la prorrata viene de otro sitio; el resto, aún no', () => {
    expect(OPCIONES_FUNCIONAMIENTO.filter((o) => o.como === 'aqui').map((o) => o.id)).toEqual(['criterioCaja'])
    expect(OPCIONES_FUNCIONAMIENTO.filter((o) => o.como === 'deOtroSitio').map((o) => o.id)).toEqual(['prorrata'])
    // Las que Sumied hace siempre igual no salen como casilla: van en la franja.
    const etiquetas = OPCIONES_FUNCIONAMIENTO.map((o) => o.etiqueta)
    for (const fuera of ['Admitir asientos descuadrados', 'Utilización de series de asientos', 'Número de dígitos auxiliares', 'Chequear nº de factura en introducción', 'Saldo en asientos']) {
      expect(etiquetas).not.toContain(fuera)
    }
  })
  it('opciones activas: solo el SII y la analítica se encienden aquí', () => {
    expect(OPCIONES_ACTIVAS.filter((o) => o.aqui).map((o) => o.id)).toEqual(['analitica', 'sii'])
    expect(OPCIONES_ACTIVAS).toHaveLength(8)
  })
  it('la franja «Siempre así en Sumied», con los dígitos de la empresa', () => {
    expect(siempreAsi(8)).toEqual(['Asientos siempre cuadrados', 'Numeración por series', 'Subcuentas de 8 dígitos',
      'Saldo de la subcuenta a la fecha del asiento', 'Avisa si una recibida está repetida'])
    expect(siempreAsi(10)).toContain('Subcuentas de 10 dígitos')
  })
  it('el «+» de la analítica: las cuatro de ERP10, fijas, y tres niveles', () => {
    expect(ANALITICA_FIJA.map((o) => o.si)).toEqual([true, true, false, true])
    expect(NIVELES.map((n) => [n.nivel, n.eje])).toEqual([[1, 'local'], [2, 'marca'], [3, 'plataforma']])
  })
})

describe('E5b · el borrador y lo que se guarda', () => {
  it('leído: sin cambios; la analítica encendida si algún nivel lo está', () => {
    const b = borradorDe(DATOS)
    expect(b.analitica).toBe(true)
    expect(hayCambios(DATOS, b)).toBe(false)
    expect(porQueNoSeGuarda(b)).toBeNull()
    expect(textoGuardado(DATOS, b)).toBe('No había nada que guardar.')
    expect(borradorDe({ ...DATOS, niveles: DATOS.niveles!.map((n) => ({ ...n, activo: false })) }).analitica).toBe(false)
  })
  it('el criterio de caja y el SII: solo lo cambiado, en company_tax_profile', () => {
    const b = { ...borradorDe(DATOS), criterioCaja: true }
    expect(perfilAGuardar(DATOS, b)).toEqual({ vat_cash_basis: true })
    expect(nivelesAGuardar(DATOS, b)).toEqual([])
    expect(textoGuardado(DATOS, b)).toBe('Guardado: la empresa está en el criterio de caja.')
    const c = { ...b, sii: true }
    expect(perfilAGuardar(DATOS, c)).toEqual({ vat_cash_basis: true, sii: true })
    expect(cuantosCambios(DATOS, c)).toBe(2)
  })
  it('apagar la analítica apaga los niveles que tienen fila; el que nunca se encendió no crea fila', () => {
    const b = { ...borradorDe(DATOS), analitica: false }
    expect(nivelesAGuardar(DATOS, b)).toEqual([
      { eje: 'local', activo: false, nombre: 'Local', nombrePlural: 'Locales' },
      { eje: 'marca', activo: false, nombre: 'Marca', nombrePlural: 'Marcas' },
    ])
    expect(textoGuardado(DATOS, b)).toBe('Guardado: «Local» apagado: ya no se pide ni se enseña (lo guardado se queda); «Marca» apagado: ya no se pide ni se enseña (lo guardado se queda).')
  })
  it('encender el nivel 3 crea su fila; renombrar el 1 dice el nombre de antes', () => {
    const b0 = borradorDe(DATOS)
    const b = { ...b0, niveles: b0.niveles.map((n) => (n.eje === 'plataforma' ? { ...n, activo: true } : n.eje === 'local' ? { ...n, nombre: 'Obra' } : n)) }
    expect(nivelesAGuardar(DATOS, b)).toEqual([
      { eje: 'local', activo: true, nombre: 'Obra', nombrePlural: 'Locales' },
      { eje: 'plataforma', activo: true, nombre: 'Plataforma', nombrePlural: 'Plataformas' },
    ])
    expect(textoGuardado(DATOS, b)).toMatch(/^Guardado: el nivel 1 se llama «Obra» \(antes «Local»\); «Plataforma» encendido: se pide y se enseña en /)
  })
  it('no se guarda: un nivel encendido sin nombre, o la analítica encendida sin ningún nivel', () => {
    const b0 = borradorDe(DATOS)
    expect(porQueNoSeGuarda({ ...b0, niveles: b0.niveles.map((n) => (n.eje === 'marca' ? { ...n, nombre: '  ' } : n)) })).toBe('El nivel 2 necesita un nombre.')
    expect(porQueNoSeGuarda({ ...b0, niveles: b0.niveles.map((n) => ({ ...n, activo: false })) })).toMatch(/enciende al menos un nivel/)
    // Apagado, el nombre vacío no estorba.
    expect(porQueNoSeGuarda({ ...b0, niveles: b0.niveles.map((n) => (n.eje === 'plataforma' ? { ...n, nombre: '' } : n)) })).toBeNull()
  })
  it('sin la tabla de la analítica, no se guarda ningún nivel', () => {
    const d = { ...DATOS, niveles: null }
    expect(nivelesAGuardar(d, { ...borradorDe(d), analitica: true })).toEqual([])
  })
})
