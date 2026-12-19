// SEM1b · Las reglas puras del semáforo de autónomos (datos inventados, T11).
import { describe, expect, it } from 'vitest'
import {
  ambarMarcables, calcular, CLAVES_SEMAFORO, estadoDeSituacion, estadosDe, loQueHaceFalta, resumen, separarCodigos, SOPORTE_SEMAFORO,
  textoDeAnadir, textoDeLectura, veredicto, type FilaAutonomo, type Marca,
} from '@/modules/conta/despacho/semaforo'

const HOY = new Date('2026-12-19T12:00:00Z')
const hace = (dias: number) => new Date(HOY.getTime() - dias * 86_400_000).toISOString()
const fila = (o: Partial<FilaAutonomo> = {}): FilaAutonomo => ({
  codigo: '1', nombre: 'Autónomo Inventado', nif: null, origen: 'pegado', tipo_contabilidad: 1,
  lectura: { evidencias: {}, actividades: [] }, leido_en: hace(2), error: null, quitado_en: null, quitado_motivo: null, ...o,
})
const marca = (situacion: Marca['situacion'], valor: 'si' | 'no', dias = 5, codigo = '1'): Marca =>
  ({ codigo, situacion, valor, nota: null, marcado_por: 'u1', marcado_en: hace(dias) })
const col = (a: FilaAutonomo, m: Marca[], c: Parameters<typeof estadoDeSituacion>[0]) => estadosDe(a, m, HOY, () => 'Ana').find((e) => e.clave === c)!

describe('catálogo de soporte', () => {
  it('están las 14 claves y ninguna «hecho» cita un PR', () => {
    expect(Object.keys(SOPORTE_SEMAFORO).sort()).toEqual([...CLAVES_SEMAFORO].sort())
    expect(CLAVES_SEMAFORO).toHaveLength(14)
    for (const v of Object.values(SOPORTE_SEMAFORO)) if (v.soporte === 'hecho') expect(v.cubre).toBeNull()
  })
})

describe('reglas de color', () => {
  it('nunca leído, o la última falló: todo ámbar «Sin leer de ERP10»', () => {
    for (const a of [fila({ leido_en: null }), fila({ error: 'ERP10 tardó más de 50 s' })]) {
      const es = estadosDe(a, [marca('caja', 'no')], HOY)
      expect(es).toHaveLength(14)
      expect(es.every((e) => e.color === 'ambar' && e.texto === 'Sin leer de ERP10')).toBe(true)
      expect(veredicto(a, es, HOY).texto).toBe('Sin leer de ERP10')
    }
  })
  it('un 0 de ERP10 nunca confirma: sin prueba ni marca es ámbar «Sin dato · confírmalo»', () => {
    const e = col(fila(), [], 'caja')
    expect(e.color).toBe('ambar'); expect(e.texto).toBe('Sin dato · confírmalo')
    expect(col(fila({ lectura: { evidencias: { caja: { n: 0 } } } }), [], 'caja').color).toBe('ambar')
  })
  it('con prueba: rojo con su PR (plan), con su fila de la fase C (no) y «sin PR en el plan»', () => {
    const a = fila({ lectura: { evidencias: { ue_compras: { n: 23, detalle: '23 recibidas intracomunitarias en 2026' }, caja: { n: 1 }, agricola: { n: 2 } } } })
    expect(col(a, [], 'ue_compras')).toMatchObject({ color: 'rojo', texto: 'Lo usa · espera a 349a (fase A)', prueba: '23 recibidas intracomunitarias en 2026' })
    expect(col(a, [], 'caja').texto).toBe('Lo usa · Criterio de caja (fase C)')
    expect(col(a, [], 'agricola').texto).toBe('Lo usa · sin PR en el plan')
  })
  it('una marca «sí» sin prueba también es «lo usa»', () => {
    expect(col(fila(), [marca('prorrata', 'si')], 'prorrata')).toMatchObject({ color: 'rojo', texto: 'Lo usa · Prorrata (fase C)' })
  })
  it('conflicto: marcó «no» pero ERP10 tiene pruebas → rojo, con la fecha de la marca', () => {
    const a = fila({ lectura: { evidencias: { ue_compras: { n: 3, detalle: '3 recibidas intracomunitarias en 2026' } } } })
    const e = col(a, [marca('ue_compras', 'no', 10)], 'ue_compras')
    expect(e.color).toBe('rojo')
    expect(e.texto).toMatch(/Marcaste que no el .* pero ERP10 tiene 3 recibidas intracomunitarias en 2026/)
    expect(e.marca?.valor).toBe('no')
  })
  it('sin prueba y marca «no» → verde con quién y fecha; de más de 12 meses → ámbar', () => {
    const v = col(fila(), [marca('caja', 'no', 30)], 'caja')
    expect(v.color).toBe('verde'); expect(v.texto).toMatch(/^No lo usa · Ana, /)
    const viejo = col(fila(), [marca('caja', 'no', 400)], 'caja')
    expect(viejo).toMatchObject({ color: 'ambar', texto: 'Confirmado hace más de un año: vuelve a mirarlo' })
    expect(col(fila(), [marca('caja', 'no', 365)], 'caja').color).toBe('verde')
  })
  it('régimen: 1 verde, 2 rojo, nulo ámbar; sin marca', () => {
    expect(col(fila({ tipo_contabilidad: 1 }), [], 'regimen')).toMatchObject({ color: 'verde', texto: 'Estimación directa' })
    expect(col(fila({ tipo_contabilidad: 2 }), [], 'regimen')).toMatchObject({ color: 'rojo', texto: 'Módulos · 131 (fase C)' })
    expect(col(fila({ tipo_contabilidad: null }), [], 'regimen').color).toBe('ambar')
  })
  it('existencias: pista de comercio (epígrafe 61–66) sin cambiar el color', () => {
    const e = col(fila({ lectura: { evidencias: {}, actividades: [{ codigo: '1', epigrafe: '647' }] } }), [], 'existencias')
    expect(e.color).toBe('ambar'); expect(e.texto).toContain('probable: es comercio')
    expect(col(fila({ lectura: { evidencias: {}, actividades: [{ codigo: '1', epigrafe: '841' }] } }), [], 'existencias').texto).toBe('Sin dato · confírmalo')
  })
})

describe('¿puede pasar?', () => {
  const todoNo = (): Marca[] => CLAVES_SEMAFORO.filter((c) => c !== 'regimen').map((c) => marca(c as Marca['situacion'], 'no'))
  it('todo verde y lectura reciente → «Puede pasar»; ya en Sumied lo antepone', () => {
    const a = fila(); const es = estadosDe(a, todoNo(), HOY)
    expect(veredicto(a, es, HOY)).toMatchObject({ color: 'verde', texto: 'Puede pasar', resueltas: 14 })
    expect(veredicto(a, es, HOY, true).texto).toBe('Ya en Sumied · Puede pasar')
  })
  it('lectura de más de 30 días → ámbar «Leído hace N días»; de 30 exactos, sigue verde', () => {
    const a = fila({ leido_en: hace(45) })
    expect(veredicto(a, estadosDe(a, todoNo(), HOY), HOY)).toMatchObject({ color: 'ambar', texto: 'Leído hace 45 días: vuelve a leer' })
    const b = fila({ leido_en: hace(30) })
    expect(veredicto(b, estadosDe(b, todoNo(), HOY), HOY).color).toBe('verde')
  })
  it('algún rojo → «Espera a …» con los PR; ámbar → «Falta confirmar N»', () => {
    const a = fila({ lectura: { evidencias: { ue_compras: { n: 2 }, alquiler_cobra: { n: 1 } } } })
    const v = veredicto(a, estadosDe(a, [], HOY), HOY)
    expect(v.color).toBe('rojo'); expect(v.texto).toBe('Espera a 349a (fase A), sin PR en el plan')
    const b = fila(); expect(veredicto(b, estadosDe(b, [marca('caja', 'no')], HOY), HOY).texto).toBe('Falta confirmar 12')
  })
})

describe('lista, resumen y «lo que hace falta»', () => {
  const a1 = fila({ codigo: '1', lectura: { evidencias: { ue_compras: { n: 23 } } } })
  const a22 = fila({ codigo: '22' })
  const a9 = fila({ codigo: '9', leido_en: null })
  const a51 = fila({ codigo: '51', tipo_contabilidad: 2 })
  const q = fila({ codigo: '5', quitado_en: hace(1), quitado_motivo: 'a_mano' })
  const r = calcular([a22, q, a9, a51, a1], [], new Set(['1']), HOY)
  it('ordena rojo, ámbar, verde, por código; los quitados aparte y sin perderse', () => {
    expect(r.activos.map((x) => x.fila.codigo)).toEqual(['1', '51', '9', '22'])
    expect(r.quitados.map((x) => x.codigo)).toEqual(['5'])
    expect(r.activos[0].v.texto.startsWith('Ya en Sumied ·')).toBe(true)
  })
  it('resumen y filas de «lo que hace falta» (con quiénes)', () => {
    expect(resumen(r.activos)).toEqual({ total: 4, pasan: 0, esperan: 2, porConfirmar: 2 })
    const f = loQueHaceFalta(r.activos)
    expect(f.map((x) => x.clave).sort()).toEqual(['regimen', 'ue_compras'])
    expect(f.find((x) => x.clave === 'ue_compras')).toMatchObject({ cubre: '349a (fase A)', autonomos: [{ codigo: '1' }] })
  })
  it('«No usa nada de lo que falta»: solo las ámbar marcables', () => {
    expect(ambarMarcables(estadosDe(a22, [marca('caja', 'no', 5, '22')], HOY))).toHaveLength(12)
    expect(ambarMarcables(estadosDe(a1, [], HOY))).not.toContain('ue_compras')
    expect(ambarMarcables(estadosDe(a1, [], HOY))).not.toContain('regimen')
  })
})

describe('textos', () => {
  it('separa por coma, espacio o línea', () => expect(separarCodigos('1, 22 78\n50;51')).toEqual(['1', '22', '78', '50', '51']))
  it('confirma con contenido (regla 8)', () => {
    expect(textoDeLectura([{ codigo: '1', bien: true, texto: '' }, { codigo: '50', bien: false, texto: 'ERP10 tardó más de 50 s' }]))
      .toBe('Leídos 2: 1 bien, 1 fallaron (50: ERP10 tardó más de 50 s)')
    expect(textoDeAnadir({ anadidos: 3, ya_estaban: 2, no_validos: ['7A-1'] })).toBe('Añadidos 3; ya estaban 2; no válidos: 7A-1')
  })
})
