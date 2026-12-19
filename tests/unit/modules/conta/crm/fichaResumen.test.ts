// tests/unit/modules/conta/crm/fichaResumen.test.ts
//
// FD17 · «Resumen IA» de la ficha: las guardas de la función (marcadores, fuentes, cifras) y la lógica de la caja.
// Datos inventados (T11): los DNI, NIE, NIF, IBAN y NAF de aquí son de ejemplo, con su letra de control correcta.
import { describe, expect, it } from 'vitest'
import {
  cifrasDe, costeDolares, ESQUEMA, hayQueResumir, INSTRUCCIONES, limpiarResultado, materialTapado, taparIdentificadores, textoParaIA,
  type MaterialFicha,
} from '../../../../../supabase/functions/_shared/crm/resumenFicha'
import { confirmacion, estadoResumen, haceCuanto } from '@/modules/conta/crm/clientes/ficha/resumen/modeloResumen'

const material: MaterialFicha = {
  cliente: 'Resumen Inventado FD17 SL',
  filas: [
    { id: 'datos-1', seccion: 'datos', etiqueta: 'Nombre', valor: 'Resumen Inventado FD17 SL' },
    { id: 'datos-2', seccion: 'datos', etiqueta: 'Forma jurídica', valor: 'Sociedad' },
    { id: 'contratado-1', seccion: 'contratado', etiqueta: 'Contabilidad', valor: '1.290,00 € al mes · desde 03/2025' },
    { id: 'obligaciones-1', seccion: 'obligaciones', etiqueta: 'Modelo 303', valor: 'trimestral · desde 01/01/2025' },
    { id: 'siguiente-1', seccion: 'siguiente', etiqueta: 'Tarea', valor: 'Pedir facturas · vence el 20/01/2027' },
    { id: 'actividad-1', seccion: 'actividad', etiqueta: 'Llamada del 10/12/2026', valor: 'Su DNI 12345678Z y su IBAN ES91 2100 0418 4502 0005 1332' },
  ],
}

describe('FD17 · lo que nunca sale hacia la IA', () => {
  it('tapa DNI, NIE, NIF de sociedad, IBAN (con y sin espacios) y NAF', () => {
    expect(taparIdentificadores('DNI 12345678Z, NIE X1234567L, NIF B12345674')).toBe('DNI [DNI], NIE [DNI], NIF [NIF]')
    expect(taparIdentificadores('IBAN ES9121000418450200051332 o ES91 2100 0418 4502 0005 1332 o es9121000418450200051332')).toBe('IBAN [IBAN] o [IBAN] o [IBAN]')
    expect(taparIdentificadores('NAF 281234567840 y 28/12345678/40')).toBe('NAF [NAF] y [NAF]')
  })
  it('no toca importes, fechas ni modelos', () => {
    const t = 'Paga 1.290,00 € al mes desde 03/2025; modelo 303 trimestral; vence el 20/01/2027.'
    expect(taparIdentificadores(t)).toBe(t)
  })
  it('el texto para la IA y el material guardado van tapados; el original no se toca', () => {
    const texto = textoParaIA(material)
    expect(texto).not.toMatch(/12345678Z|ES91|2100 0418/)
    expect(texto).toContain('[actividad-1] Actividad · Llamada del 10/12/2026: Su DNI [DNI] y su IBAN [IBAN]')
    expect(texto).toContain('[contratado-1] Contratado · Contabilidad: 1.290,00 € al mes · desde 03/2025')
    expect(JSON.stringify(materialTapado(material))).not.toMatch(/12345678Z|ES91/)
    expect(material.filas[5].valor).toContain('12345678Z')
  })
  it('las instrucciones son fijas (sin el cliente dentro: se pueden cachear) y el esquema pide fuentes', () => {
    expect(INSTRUCCIONES).not.toContain('Resumen Inventado')
    expect(INSTRUCCIONES).toMatch(/SOLO lo que dicen las filas/)
    expect(ESQUEMA.properties.frases.items.required).toEqual(['texto', 'fuentes'])
  })
  it('con solo el nombre no hay nada que resumir', () => {
    expect(hayQueResumir({ cliente: 'X', filas: [material.filas[0]] })).toBe(false)
    expect(hayQueResumir(material)).toBe(true)
  })
})

describe('FD17 · lo que contesta la IA, comprobado', () => {
  it('las cifras, en forma canónica', () => {
    expect(cifrasDe('1.290,00 €')).toEqual(['1290'])
    expect(cifrasDe('40,00 € el 05/01/2027')).toEqual(['40', '5', '1', '2027'])
    expect(cifrasDe('modelo 303.')).toEqual(['303'])
  })
  it('se queda con las frases con fuente real y cifras que salen de ella', () => {
    const r = limpiarResultado({ frases: [
      { texto: 'Sociedad con Contabilidad de 1.290 € al mes desde 2025.', fuentes: ['datos-2', 'contratado-1'] },
      { texto: 'Presenta el modelo 303 trimestral.', fuentes: ['obligaciones-1'] },
    ] }, material)
    expect(r.frases.map((f) => f.texto)).toEqual(['Sociedad con Contabilidad de 1.290 € al mes desde 2025.', 'Presenta el modelo 303 trimestral.'])
    expect(r.frases[0].fuentes).toEqual([
      { id: 'datos-2', seccion: 'datos', etiqueta: 'Forma jurídica' },
      { id: 'contratado-1', seccion: 'contratado', etiqueta: 'Contabilidad' },
    ])
    expect(r.descartadas).toBe(0)
  })
  it('tira la frase sin fuente, con fuente inventada, con una cifra que no sale de sus fuentes o con un marcador', () => {
    const r = limpiarResultado({ frases: [
      { texto: 'Es buen cliente.', fuentes: [] },
      { texto: 'Debe 300 €.', fuentes: ['cobros-9'] },
      { texto: 'Paga 1.500 € al mes.', fuentes: ['contratado-1'] },
      { texto: 'El 303 vence el 20/01/2027.', fuentes: ['obligaciones-1'] },   // la fecha es de la tarea, no del modelo
      { texto: 'Su DNI es [DNI].', fuentes: ['actividad-1'] },
      { texto: 'Hay que pedir facturas antes del 20/01/2027.', fuentes: ['siguiente-1'] },
    ] }, material)
    expect(r.frases.map((f) => f.texto)).toEqual(['Hay que pedir facturas antes del 20/01/2027.'])
    expect(r.descartadas).toBe(5)
  })
  it('como mucho 4 frases; basura, vacío', () => {
    const muchas = Array.from({ length: 6 }, () => ({ texto: 'Es una sociedad.', fuentes: ['datos-2'] }))
    expect(limpiarResultado({ frases: muchas }, material).frases).toHaveLength(4)
    expect(limpiarResultado('no es json', material)).toEqual({ frases: [], descartadas: 0, vacio: true })
  })
  it('el coste con los precios de Haiku 5.5', () => {
    expect(costeDolares({ entrada: 1_000_000, salida: 0 })).toBeCloseTo(0.10)
    expect(costeDolares({ entrada: 1500, salida: 300, cacheLeida: 600 })).toBeCloseTo(0.000306, 6)
  })
})

describe('FD17 · la caja de la ficha', () => {
  const ahora = new Date('2026-12-18T22:00:00Z')
  it('hace cuánto', () => {
    expect(haceCuanto('2026-12-18T21:59:40Z', ahora)).toBe('hace un momento')
    expect(haceCuanto('2026-12-18T21:48:00Z', ahora)).toBe('hace 12 min')
    expect(haceCuanto('2026-12-18T20:00:00Z', ahora)).toBe('hace 2 h')
    expect(haceCuanto('2026-12-17T20:00:00Z', ahora)).toBe('hace 1 día')
    expect(haceCuanto('2026-12-05T10:00:00Z', ahora)).toBe('el 05/12')
  })
  it('al día o con la ficha cambiada (huella distinta)', () => {
    const ultimo = { id: 'x', resultado: { frases: [], descartadas: 0, vacio: true }, huella: 'a'.repeat(32), material, creado_at: '2026-12-18T20:00:00Z' }
    expect(estadoResumen(null).tipo).toBe('nada')
    expect(estadoResumen({ ultimo: null, huella: 'b'.repeat(32) }).tipo).toBe('nada')
    expect(estadoResumen({ ultimo, huella: 'a'.repeat(32) }).tipo).toBe('al_dia')
    expect(estadoResumen({ ultimo, huella: 'b'.repeat(32) }).tipo).toBe('cambiado')
  })
  it('regla 8: la confirmación dice con qué y cuántas frases', () => {
    const f = { texto: 'Es una sociedad.', fuentes: [{ id: 'datos-2', seccion: 'datos' as const, etiqueta: 'Forma jurídica' }] }
    expect(confirmacion({ frases: [f, f, f], descartadas: 0, vacio: false }, 14)).toBe('Resumen hecho con 14 datos de la ficha · 3 frases, cada una con su fuente.')
    expect(confirmacion({ frases: [f], descartadas: 1, vacio: false }, 6)).toBe('Resumen hecho con 6 datos de la ficha · 1 frase, cada una con su fuente · 1 descartada por no salir de la ficha.')
    expect(confirmacion({ frases: [], descartadas: 0, vacio: true }, 1)).toMatch(/solo el nombre\). No se ha llamado a la IA/)
  })
})

describe('FD17 · regla 40: los nombres entre comillas existen', () => {
  it('las funciones de base que llaman la pantalla y la función están en la migración; la función, en su carpeta y en config.toml', async () => {
    const { readFileSync, existsSync } = await import('node:fs')
    const sql = readFileSync('supabase/migrations/20261218T2315_fd17_ficha_resumen.sql', 'utf8')
    const usados = [
      ...readFileSync('src/modules/conta/crm/clientes/ficha/resumen/apiResumen.ts', 'utf8').matchAll(/rpc<[^>]+>\('([a-z_]+)'/g),
      ...readFileSync('supabase/functions/conta-crm-ficha-resumen/index.ts', 'utf8').matchAll(/db\.rpc\('([a-z_]+)'/g),
    ].map((m) => m[1])
    expect(new Set(usados)).toEqual(new Set(['conta_crm_ficha_resumen_leer', 'conta_crm_ficha_resumen_material', 'conta_crm_ficha_resumen_guardar']))
    for (const f of usados) expect(sql).toContain(`create or replace function public.${f}(`)
    expect(existsSync('supabase/functions/conta-crm-ficha-resumen/index.ts')).toBe(true)
    expect(readFileSync('supabase/config.toml', 'utf8')).toMatch(/\[functions\.conta-crm-ficha-resumen\]\nverify_jwt = true/)
    expect(readFileSync('src/modules/conta/crm/clientes/ficha/resumen/apiResumen.ts', 'utf8')).toContain("functions.invoke('conta-crm-ficha-resumen'")
  })
})
