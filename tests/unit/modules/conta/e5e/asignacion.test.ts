// tests/unit/modules/conta/e5e/asignacion.test.ts
//
// E5e · Asignación de cuentas (migración 20261217T0100, lib/asignacionCuentas.ts). Lo que se prueba:
//   1. LOS ASIENTOS DE HOY SALEN IDÉNTICOS: en cada una de las tres funciones que cambian, lo único que cambia es el trozo
//      que busca la cuenta, y la regla de siempre de conta_cuenta_asignada es, consulta a consulta, la que había en ese
//      trozo (se lee la migración). La vuelta atrás y la prueba de staging usan los MISMOS trozos (al revés): si alguien
//      toca uno, esto salta. (La prueba de staging, además, compara empresa a empresa y el md5 del cuerpo de producción.)
//   2. La siembra: solo las tres que usa hoy Sumied llevan cuenta; lo demás, vacío y apagado.
//   3. Lo que lee la pestaña: la lista tal cual la da la base (medida en local sobre la estructura de staging), de dónde
//      sale cada cuenta y qué se cambia aquí.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { asignacionDe, casilla, leerSubcuenta, seCambiaAqui, textoOrigen } from '@/modules/conta/lib/asignacionCuentas'

const MIGRACION = readFileSync('supabase/migrations/20261217T0100_e5e_asignacion_cuentas.sql', 'utf8')
const VUELTA = readFileSync('supabase/vuelta-atras/20261217T0100_e5e_asignacion_cuentas.down.sql', 'utf8')
const PRUEBA = readFileSync('supabase/staging/sql/20261217_e5e_asignacion_cuentas_prueba.sql', 'utf8')

const trozos = (sql: string, tag: string) => [...sql.matchAll(new RegExp(`\\$${tag}\\$([\\s\\S]*?)\\$${tag}\\$`, 'g'))].map((m) => m[1])
const plano = (s: string) => s.replace(/\s+/g, ' ').trim()

describe('E5e · 1 · los asientos de hoy salen idénticos', () => {
  const viejos = trozos(MIGRACION, 'viejo'), nuevos = trozos(MIGRACION, 'nuevo')

  it('cambian cuatro trozos en tres funciones, y cada nuevo solo llama a conta_cuenta_asignada', () => {
    expect(viejos).toHaveLength(4)
    expect(nuevos).toHaveLength(4)
    for (const n of nuevos) {
      const codigo = n.split('\n').filter((l) => !l.trim().startsWith('--') && l.trim() !== '')
      expect(codigo.every((l) => /:= public\.conta_cuenta_asignada\(/.test(l))).toBe(true)
    }
    expect(MIGRACION.match(/^-- cambia: public\.(\w+)/gm)).toEqual([
      '-- cambia: public.conta_impuesto_303_contabilizar', '-- cambia: public.conta_impuesto_casar_cargo', '-- cambia: public.conta_venta_emitir'])
  })

  it('la vuelta atrás y la prueba de staging usan los mismos trozos', () => {
    expect(trozos(VUELTA, 'viejo')).toEqual(viejos)
    expect(trozos(VUELTA, 'nuevo')).toEqual(nuevos)
    expect(trozos(PRUEBA, 'v')).toEqual(viejos)
    expect(trozos(PRUEBA, 'n')).toEqual(nuevos)
  })

  it('la regla de siempre de conta_cuenta_asignada es la consulta que había en cada trozo', () => {
    const regla = plano(MIGRACION.slice(MIGRACION.indexOf('create or replace function public.conta_cuenta_asignada'), MIGRACION.indexOf('comment on function public.conta_cuenta_asignada')))
    // 303: la menor de su 4700 / 4750 (antes, en el 303 y en el pago).
    expect(plano(viejos[0])).toContain("select min(code) into v_4750 from public.company_account where company_id = r.company_id and template_code = '4750'")
    expect(regla).toContain("select min(code) into v from public.company_account where company_id = p_company and template_code = '4750'")
    expect(regla).toContain("select min(code) into v from public.company_account where company_id = p_company and template_code = '4700'")
    // 111/115/123: la 4751 de su modelo (una sola); si no, la única propia.
    expect(plano(viejos[1])).toContain("template_code like '4751%' and withholding_model = r.form_code having count(*) = 1")
    expect(regla).toContain("template_code like '4751%' and withholding_model = left(p_clave, 3) having count(*) = 1")
    expect(regla).toContain("template_code like '4751%' and kind <> 'template' having count(*) = 1")
    // 473: la primera.
    expect(plano(viejos[3])).toContain("coalesce(template_code, code) like '473%' order by code limit 1")
    expect(regla).toContain("select code into v from public.company_account where company_id = p_company and coalesce(template_code, code) like '473%' order by code limit 1")
    // Las claves que pasan las funciones son las de la regla (r.form_code || '_cierre' da 111_cierre, 115_cierre, 123_cierre).
    expect(regla).toContain("when p_clave in ('111_cierre', '115_cierre', '123_cierre')")
  })

  it('lo guardado solo manda si la subcuenta está en el plan de la empresa (si no, la de siempre)', () => {
    expect(plano(MIGRACION)).toContain('and exists (select 1 from public.company_account c where c.company_id = p_company and c.code = a.subcuenta)')
  })
})

describe('E5e · 2 · la siembra', () => {
  it('solo las tres que usa hoy Sumied llevan cuenta, con la regla de siempre', () => {
    expect(plano(MIGRACION)).toContain("case when k.clave in ('303_acreedor', '303_deudor', 'ret_exp_profesionales') then public.conta_cuenta_asignada(c.id, k.clave) end")
  })
})

// La lista de una empresa sembrada (staging en local, 09/12): 4750/4700/473 guardadas, la 4751 de los tipos, y su IVA.
const LISTA = {
  casillas: [
    { clave: '303_acreedor', seccion: 'declaraciones', orden: 1, etiqueta: 'Resultado acreedor', columna: '303', en_sumied: true, donde: 'tabla', nota: '', subcuenta: '47500000', subcuenta_nombre: 'Hacienda Pública, acreedora por IVA', guardada: '47500000', origen: 'empresa', despacho_hereda: false },
    { clave: '303_deudor', seccion: 'declaraciones', orden: 2, etiqueta: 'Resultado deudor', columna: '303', en_sumied: true, donde: 'tabla', nota: '', subcuenta: '47000000', subcuenta_nombre: null, guardada: null, origen: 'de_siempre', despacho_hereda: false },
    { clave: '111_cierre', seccion: 'declaraciones', orden: 5, etiqueta: 'Subcuenta de cierre', columna: '111', en_sumied: true, donde: 'modelo', nota: '', subcuenta: null, subcuenta_nombre: null, guardada: null, origen: 'modelo', despacho_hereda: false },
    { clave: 'ret_rec_profesionales', seccion: 'retencion', orden: 1, etiqueta: 'Profesionales / Agricultores', columna: 'recibidas', en_sumied: true, donde: 'retencion', nota: '', subcuenta: '47510000', subcuenta_nombre: null, guardada: null, origen: 'retencion', despacho_hereda: false },
    { clave: 'auto_pyg', seccion: 'automaticos', orden: 2, etiqueta: 'Pérdidas y ganancias', columna: null, en_sumied: false, donde: 'tabla', nota: 'Aún no está en Sumied.', subcuenta: null, subcuenta_nombre: null, guardada: null, origen: 'vacia', despacho_hereda: false },
  ],
  iva: [{ pct: 21.0, tipos: 1, trato: 'taxed', soportado: '47200021', repercutido: '47700021', soportado_nombre: 'IVA soportado 21 %', repercutido_nombre: 'IVA repercutido 21 %' }],
}

describe('E5e · 3 · lo que lee la pestaña', () => {
  const a = asignacionDe(LISTA)

  it('la lista, tal cual la da la base', () => {
    expect(casilla(a, '303_acreedor')).toMatchObject({ subcuenta: '47500000', origen: 'empresa', enSumied: true, donde: 'tabla' })
    expect(casilla(a, 'auto_pyg')).toMatchObject({ subcuenta: null, enSumied: false })
    expect(a.iva).toEqual([{ pct: 21, trato: 'taxed', soportado: '47200021', soportadoNombre: 'IVA soportado 21 %', repercutido: '47700021', repercutidoNombre: 'IVA repercutido 21 %', tipos: 1, editable: true }])
    expect(asignacionDe(null)).toEqual({ casillas: [], iva: [], series: [], tiposIva: [] })
  })

  it('de dónde sale cada cuenta, y qué se cambia aquí', () => {
    expect(textoOrigen(casilla(a, '303_acreedor')!)).toBe('esta empresa')
    expect(textoOrigen(casilla(a, '303_deudor')!)).toBe('la de siempre')
    expect(textoOrigen(casilla(a, '111_cierre')!)).toBe('de la ficha de su 4751')
    expect(textoOrigen(casilla(a, 'ret_rec_profesionales')!)).toBe('de su tipo de retención')
    expect(textoOrigen(casilla(a, 'auto_pyg')!)).toBeNull()
    // E5e2: la del modelo y la de su tipo de retención también se cambian aquí (cada una en su sitio de siempre).
    expect(['303_acreedor', '303_deudor', '111_cierre', 'ret_rec_profesionales', 'auto_pyg'].map((k) => seCambiaAqui(casilla(a, k)!))).toEqual([true, true, true, true, false])
  })

  it('una subcuenta escrita: vacía vuelve a la de siempre; solo números, de 3 a 12', () => {
    expect(leerSubcuenta('  ')).toEqual({ valor: null })
    expect(leerSubcuenta(' 47500001 ')).toEqual({ valor: '47500001' })
    expect(leerSubcuenta('4750A')).toHaveProperty('fallo')
    expect(leerSubcuenta('47')).toHaveProperty('fallo')
  })
})
