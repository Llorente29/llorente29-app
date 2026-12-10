// tests/unit/modules/conta/e5e/asignacionPantalla.test.tsx
//
// E5e parte 2 · La pestaña «Asignación de cuentas» (migración 20261217T0200, lib/asignacionCuentas.ts,
// AsignacionCuentas.tsx). Lo que se prueba:
//   1. la migración: los dos trozos medidos (303 y alta de la 555) son los mismos en la vuelta atrás y en la prueba de
//      staging, y cada uno solo cambia la serie o el alta; la serie y los suplidos, encendidos y sembrados con lo de hoy;
//   2. lo que se escribe: el borrador, los cambios, por qué no se guarda, la línea de IVA;
//   3. la pantalla pintada con datos inventados: las cajas de ERP10 en su orden, lo encendido y lo apagado, la serie, los
//      suplidos con su nombre y la rejilla de IVA con nueva y borrar.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  asignacionDe, borradorAsignacion, cambiosAsignacion, lineaIvaCambiada, porQueNoLineaIva, porQueNoSeGuardaAsignacion, seCambiaAqui, casilla,
} from '@/modules/conta/lib/asignacionCuentas'
import { VistaAsignacion } from '@/modules/conta/nucleo/definiciones/AsignacionCuentas'
import type { EstadoAsignacion } from '@/modules/conta/nucleo/definiciones/useAsignacion'

const MIGRACION = readFileSync('supabase/migrations/20261217T0200_e5e2_asignacion_pantalla.sql', 'utf8')
const VUELTA = readFileSync('supabase/vuelta-atras/20261217T0200_e5e2_asignacion_pantalla.down.sql', 'utf8')
const PRUEBA = readFileSync('supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql', 'utf8')
const trozos = (sql: string, tag: string) => [...sql.matchAll(new RegExp(`\\$${tag}\\$([\\s\\S]*?)\\$${tag}\\$`, 'g'))].map((m) => m[1])

describe('E5e2 · 1 · la migración', () => {
  const viejos = trozos(MIGRACION, 'viejo'), nuevos = trozos(MIGRACION, 'nuevo')
  it('dos trozos medidos: la serie del 303 y el alta de la 555; nada más cambia en sus cuerpos', () => {
    expect(viejos).toEqual([
      "'series', 4, 'concepto', v_concepto, 'source_type', 'vat_settlement'",
      "v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');"])
    expect(nuevos[0]).toBe("'series', public.conta_serie_asignada(r.company_id), 'concepto', v_concepto, 'source_type', 'vat_settlement'")
    expect(nuevos[1]).toMatch(/^v_r := public\._conta_suplido_cuenta_nueva\(p_company, 'Suplidos ' \|\| v_t, p_quien\);/)
  })
  it('la vuelta atrás y la prueba de staging usan los mismos trozos, y la prueba mide el md5 de producción', () => {
    expect(trozos(VUELTA, 'viejo')).toEqual(viejos)
    expect(trozos(VUELTA, 'nuevo')).toEqual(nuevos)
    expect(trozos(PRUEBA, 'v').slice(0, 1).concat(trozos(PRUEBA, 'v').slice(-1))).toEqual(viejos)
    expect(PRUEBA).toContain("'e87ab1b179d6daf46f0e0a8737282e77'")
    expect(PRUEBA).toContain("'c55ada676aaf8bf1d2d04589a03823b0'")
  })
  it('la serie y los suplidos, encendidos y sembrados con lo de hoy (la 4 y la primera 555 de siempre)', () => {
    expect(MIGRACION).toMatch(/\('auto_serie',\s+'automaticos',\s+1::smallint, 'Serie',\s+null,\s+true,/)
    expect(MIGRACION).toMatch(/\('suplidos',\s+'otras',\s+1::smallint, 'Subcuenta de suplidos',\s+null,\s+true,/)
    expect(MIGRACION).toContain("update public.conta_asignacion_cuenta set serie = 4")
    expect(MIGRACION).toContain("select '555' || lpad('1', length(a.code) - 3, '0')")
    // Con la base de siempre, la 555 nueva sale por el mismo camino de hoy.
    expect(MIGRACION).toContain("if v_code = public.company_account_siguiente(p_company, '555', v_d) then\n    return public.company_account_add(p_company, '555', p_nombre, null, null, null, p_quien, 'manual');")
  })
  it('lo que vive en otro sitio se escribe allí: el enlace del tipo de retención, la ficha de la 4751, los enlaces del IVA', () => {
    expect(MIGRACION).toContain("perform public.company_account_link_set(p_company, 'withholding_rate', v_tipo::text, 'principal', v_cta, v_quien, 'manual');")
    expect(MIGRACION).toContain('update public.company_account set withholding_model = v_mod')
    expect(MIGRACION).toContain("perform public.company_account_link_set(p_company, 'tax_rate', v_t.id::text, 'soportado', v_s, v_quien, 'manual');")
    // Nada de eso se copia en la tabla de la asignación.
    expect(MIGRACION).not.toMatch(/insert into public\.conta_asignacion_cuenta[^;]*'ret_rec/)
  })
})

const LISTA = {
  casillas: [
    { clave: 'ret_rec_profesionales', seccion: 'retencion', orden: 1, etiqueta: 'Profesionales / Agricultores', columna: 'recibidas', en_sumied: true, donde: 'retencion', nota: '', subcuenta: '47510015', origen: 'retencion' },
    { clave: 'ret_rec_alquiler_negocio', seccion: 'retencion', orden: 3, etiqueta: 'Alquiler de negocio (123)', columna: 'recibidas', en_sumied: false, donde: 'retencion', nota: 'Aún no está en Sumied.', subcuenta: null, origen: 'retencion' },
    { clave: 'ret_rec_modulos', seccion: 'retencion', orden: 4, etiqueta: 'Módulos', columna: 'recibidas', en_sumied: true, donde: 'retencion', nota: '', subcuenta: null, origen: 'retencion', sin_tipo: true },
    { clave: 'ret_exp_profesionales', seccion: 'retencion', orden: 1, etiqueta: 'Profesionales / Agricultores', columna: 'expedidas', en_sumied: true, donde: 'tabla', nota: '', subcuenta: '47300000', origen: 'empresa' },
    { clave: '303_acreedor', seccion: 'declaraciones', orden: 1, etiqueta: 'Resultado acreedor', columna: '303', en_sumied: true, donde: 'tabla', nota: '', subcuenta: '47500000', origen: 'empresa' },
    { clave: '115_cierre', seccion: 'declaraciones', orden: 6, etiqueta: 'Subcuenta de cierre', columna: '115', en_sumied: true, donde: 'modelo', nota: '', subcuenta: '47510019', origen: 'modelo' },
    { clave: 'auto_serie', seccion: 'automaticos', orden: 1, etiqueta: 'Serie', columna: null, en_sumied: true, donde: 'tabla', nota: '', subcuenta: null, serie: 4, serie_nombre: 'General', origen: 'empresa' },
    { clave: 'auto_pyg', seccion: 'automaticos', orden: 2, etiqueta: 'Pérdidas y ganancias', columna: null, en_sumied: false, donde: 'tabla', nota: 'Aún no está en Sumied.', subcuenta: null, origen: 'vacia' },
    { clave: 'suplidos', seccion: 'otras', orden: 1, etiqueta: 'Subcuenta de suplidos', columna: null, en_sumied: true, donde: 'tabla', nota: '', subcuenta: '55500001', subcuenta_nombre: null, origen: 'empresa' },
  ],
  iva: [
    { pct: 21, trato: 'taxed', soportado: '47200021', repercutido: '47700021', tipos: 1, editable: true },
    { pct: 10, trato: 'taxed', soportado: '47200010', repercutido: '47700010', tipos: 1, editable: true },
  ],
  series: [{ codigo: 4, nombre: 'General' }, { codigo: 9, nombre: 'Asientos automáticos' }],
  tipos_iva: [21, 10, 5, 4],
}
const a = asignacionDe(LISTA)

describe('E5e2 · 2 · lo que se escribe', () => {
  it('el borrador: las casillas que se cambian aquí (también la de su tipo y la de la 4751) y la serie; no las apagadas', () => {
    const b = borradorAsignacion(a)
    expect(b.cuentas).toEqual({ ret_rec_profesionales: '47510015', ret_exp_profesionales: '47300000', '303_acreedor': '47500000', '115_cierre': '47510019', suplidos: '55500001' })
    expect(b.serie).toBe('4')
    expect(seCambiaAqui(casilla(a, 'ret_rec_modulos')!)).toBe(false)   // la empresa no tiene ese tipo
    expect(cambiosAsignacion(a, b)).toEqual([])
  })
  it('los cambios y por qué no se guardan', () => {
    const b = borradorAsignacion(a)
    const c = { ...b, cuentas: { ...b.cuentas, suplidos: '55500100', '115_cierre': '' }, serie: '9' }
    expect(cambiosAsignacion(a, c).map((x) => (x.tipo === 'serie' ? `serie ${x.ahora}` : `${x.clave} ${x.ahora || '∅'}`))).toEqual(['115_cierre ∅', 'suplidos 55500100', 'serie 9'])
    expect(porQueNoSeGuardaAsignacion(a, c)).toBeNull()
    expect(porQueNoSeGuardaAsignacion(a, { ...b, cuentas: { ...b.cuentas, suplidos: '43000001' } })).toBe('La subcuenta de suplidos es una 555.')
    expect(porQueNoSeGuardaAsignacion(a, { ...b, cuentas: { ...b.cuentas, '115_cierre': '47500000' } })).toBe('115 · Subcuenta de cierre: es una 4751.')
    expect(porQueNoSeGuardaAsignacion(a, { ...b, serie: '7' })).toBe('La serie 7 no es de esta empresa.')
    expect(porQueNoSeGuardaAsignacion(a, { ...b, cuentas: { ...b.cuentas, '303_acreedor': '47A' } })).toMatch(/^303 · Resultado acreedor: /)
  })
  it('la línea de IVA: nueva (un % sin línea, 472 y 477) y cambiar', () => {
    expect(lineaIvaCambiada(a, null)).toBe(false)
    expect(lineaIvaCambiada(a, { nueva: false, pct: '21', soportado: '47200021', repercutido: '47700021' })).toBe(false)
    expect(lineaIvaCambiada(a, { nueva: false, pct: '21', soportado: '47200099', repercutido: '47700021' })).toBe(true)
    expect(porQueNoLineaIva(a, { nueva: true, pct: '', soportado: '', repercutido: '' })).toBe('Elige el % de la línea.')
    expect(porQueNoLineaIva(a, { nueva: true, pct: '21', soportado: '47200021', repercutido: '47700021' })).toMatch(/ya tiene su línea/)
    expect(porQueNoLineaIva(a, { nueva: true, pct: '5', soportado: '47700005', repercutido: '47700005' })).toBe('El IVA soportado es una 472.')
    expect(porQueNoLineaIva(a, { nueva: true, pct: '5', soportado: '47200005', repercutido: '47700005' })).toBeNull()
  })
})

const nada = () => {}
const estado = (extra: Partial<EstadoAsignacion> = {}): EstadoAsignacion => ({
  datos: a, plan: new Map([['47510015', 'Retenciones profesionales'], ['47510019', 'Retenciones alquileres'], ['55500001', 'Suplidos'], ['47200005', 'IVA soportado 5 %']]),
  error: null, borrador: borradorAsignacion(a), cambios: [], linea: null, hay: false, noSeGuarda: null, aviso: null, guardando: false, porBorrar: null,
  cambiar: nada, elegirLinea: nada, nuevaLinea: nada, cambiarLinea: nada, pedirBorrar: nada, noBorrar: nada, borrar: async () => {}, guardar: async () => true, deshacer: nada,
  ...extra,
})

describe('E5e2 · 3 · la pestaña, como ERP10', () => {
  const html = renderToStaticMarkup(<VistaAsignacion e={estado()} />)
  it('las cajas de ERP10, en su orden', () => {
    const orden = ['Retención en facturas', 'Declaraciones periódicas', 'Asientos automáticos', 'Otras', 'Subcuentas de IVA'].map((t) => html.indexOf(`aria-label="${t}"`))
    expect(orden.every((x) => x >= 0)).toBe(true)
    expect([...orden].sort((x, y) => x - y)).toEqual(orden)
  })
  it('encendido lo que Sumied usa; apagado, con su porqué, lo que no', () => {
    expect(html).toMatch(/aria-label="Profesionales \/ Agricultores · recibidas"[^>]*value="47510015"(?![^>]*disabled)/)
    expect(html).toMatch(/aria-label="115 · Subcuenta de cierre"[^>]*value="47510019"(?![^>]*disabled)/)
    expect(html).toMatch(/data-aun-no="si" data-casilla="auto_pyg" title="Pérdidas y ganancias: Aún no está en Sumied\."/)
    expect(html).toMatch(/data-casilla="ret_rec_modulos" title="Módulos · recibidas: esta empresa no tiene ese tipo de retención\."/)
    expect(html).toContain('En gris, lo que Sumied aún no usa')
  })
  it('la serie: la lista de las series de la empresa, con la 4 «General»; los suplidos con su nombre', () => {
    expect(html).toMatch(/aria-label="Serie de los asientos automáticos"(?![^>]*disabled)/)
    expect(html).toContain('<option value="4" selected="">4 · General</option>')
    expect(html).toContain('<option value="9">9 · Asientos automáticos</option>')
    expect(html).toMatch(/aria-label="Subcuenta de suplidos"[^>]*value="55500001"/)
    expect(html).toMatch(/aria-label="Nombre de la subcuenta de suplidos"[^>]*value="Suplidos"/)
  })
  it('Subcuentas de IVA: sus líneas, nueva y borrar (borrar, solo con una elegida), y la ficha de abajo', () => {
    expect(html).toContain('<td>Todas las facturas</td><td class="e5p-num e5e-m">21</td><td class="e5e-m">47200021</td><td class="e5e-m">47700021</td>')
    expect(html).toMatch(/data-boton="iva-nueva"(?![^>]*disabled)/)
    expect(html).toMatch(/data-boton="iva-borrar"[^>]*disabled=""/)
    const elegida = renderToStaticMarkup(<VistaAsignacion e={estado({ linea: { nueva: false, pct: '10', soportado: '47200010', repercutido: '47700010' }, porBorrar: 10 })} />)
    expect(elegida).toMatch(/<tr data-on="si" data-pct="10"/)
    expect(elegida).toContain('¿Borrar la línea del 10 %?')
    const nueva = renderToStaticMarkup(<VistaAsignacion e={estado({ linea: { nueva: true, pct: '5', soportado: '', repercutido: '' } })} />)
    expect(nueva).toContain('<option value="5" selected="">5</option>')
    expect(nueva).toContain('Línea nueva: elige el % y sus dos subcuentas; F2 guarda.')
  })
  it('una casilla cambiada sin guardar se marca, y su etiqueta lo dice', () => {
    const b = borradorAsignacion(a)
    const h = renderToStaticMarkup(<VistaAsignacion e={estado({ borrador: { ...b, serie: '9' } })} />)
    expect(h).toContain('data-origen="cambiada">sin guardar</span>')
  })
})
