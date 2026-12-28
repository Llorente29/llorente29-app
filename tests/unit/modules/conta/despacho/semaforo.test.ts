// SEM1b · Las reglas puras del semáforo de autónomos (datos inventados, T11).
import { describe, expect, it } from 'vitest'
import {
  ambarMarcables, calcular, preseleccion, SITUACIONES_MARCABLES, CLAVES_SEMAFORO, estadoDeSituacion, estadosDe, loQueHaceFalta, fraseDelResumen, resumen, separarCodigos, SOPORTE_SEMAFORO,
  codigosALeer, textoDeAnadir, textoDeLectura, veredicto, type FilaAutonomo, type Marca,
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
  it('con prueba: rojo con lo que falta (no) y «sin fecha prevista»', () => {
    const a = fila({ lectura: { evidencias: { recargo: { n: 23, detalle: '23 facturas con recargo en 2026' }, caja: { n: 1 }, agricola: { n: 2 } } } })
    // REQ3 (21/12): el recargo (ventas y compras) ya lo hace Sumied: verde, con su prueba.
    expect(col(a, [], 'recargo')).toMatchObject({ color: 'verde', texto: 'Lo usa · Sumied lo hace', prueba: '23 facturas con recargo en 2026' })
    expect(col(a, [], 'caja').texto).toBe('Lo usa · Sumied aún no lo hace: falta el criterio de caja')
    expect(col(a, [], 'agricola').texto).toBe('Lo usa · Sumied aún no lo hace (sin fecha prevista)')
  })
  it('349a2: las compras en la UE ya las hace Sumied (el 349 con su fichero): verde', () => {
    const a = fila({ lectura: { evidencias: { ue_compras: { n: 23, detalle: '23 recibidas intracomunitarias en 2026' } } } })
    expect(col(a, [], 'ue_compras')).toMatchObject({ color: 'verde', texto: 'Lo usa · Sumied lo hace' })
  })
  it('una marca «sí» sin prueba también es «lo usa»', () => {
    expect(col(fila(), [marca('caja', 'si')], 'caja')).toMatchObject({ color: 'rojo', texto: 'Lo usa · Sumied aún no lo hace: falta el criterio de caja' })
  })
  it('conflicto: marcó «no» pero ERP10 tiene pruebas → rojo, con la fecha de la marca', () => {
    const a = fila({ lectura: { evidencias: { caja: { n: 3, detalle: '3 facturas con recargo en 2026' } } } })
    const e = col(a, [marca('caja', 'no', 10)], 'caja')
    expect(e.color).toBe('rojo')
    expect(e.texto).toMatch(/Marcaste que no el .* pero ERP10 tiene 3 facturas con recargo en 2026/)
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
    expect(col(fila({ tipo_contabilidad: 2 }), [], 'regimen')).toMatchObject({ color: 'rojo', texto: 'Módulos · sin cuadrar aún el 131 y el 303' })
    expect(col(fila({ tipo_contabilidad: null }), [], 'regimen').color).toBe('ambar')
  })
  it('existencias: pista de comercio (epígrafe 61–66) sin cambiar el color', () => {
    const e = col(fila({ lectura: { evidencias: {}, actividades: [{ codigo: '1', epigrafe: '647' }] } }), [], 'existencias')
    expect(e.color).toBe('ambar'); expect(e.texto).toContain('probable: es comercio')
    expect(col(fila({ lectura: { evidencias: {}, actividades: [{ codigo: '1', epigrafe: '841' }] } }), [], 'existencias').texto).toBe('Sin dato · confírmalo')
  })
  it('deciden los libros (20/12): leído 2025 y 2026 sin ninguna operación → verde «No lo usa» sin preguntar', () => {
    const a = fila({ lectura: { ejercicios: [2026, 2025], evidencias: {}, actividades: [{ codigo: '1', epigrafe: '849.5' }] } })
    const es = estadosDe(a, [], HOY)
    expect(es.every((e) => e.color === 'verde')).toBe(true)
    expect(col(a, [], 'caja').texto).toBe('No lo usa · nada en los libros de ERP10 de 2025 y 2026')
    expect(veredicto(a, es, HOY).texto).toBe('Puede pasar')
    // Con prueba sigue mandando la prueba; una marca «sí» también.
    const conRecargo = fila({ lectura: { ejercicios: [2026, 2025], evidencias: { caja: { n: 3 } }, actividades: [] } })
    expect(col(conRecargo, [], 'caja').color).toBe('rojo')
    expect(col(a, [marca('caja', 'si')], 'caja').color).toBe('rojo')
  })
  it('sin el año anterior en la lectura, o con señal de comercio en existencias y bienes usados: se pregunta', () => {
    expect(col(fila({ lectura: { ejercicios: [2026], evidencias: {}, actividades: [] } }), [], 'caja').color).toBe('ambar')
    const comercio = fila({ lectura: { ejercicios: [2026, 2025], evidencias: {}, actividades: [{ codigo: '1', epigrafe: '647' }] } })
    expect(col(comercio, [], 'existencias').color).toBe('ambar')
    expect(col(comercio, [], 'bienes_usados').color).toBe('ambar')
    expect(col(comercio, [], 'caja').color).toBe('verde')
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
  it('algún rojo → «Aún no puede pasar: falta …»; ámbar → «Falta confirmar N»', () => {
    const a = fila({ lectura: { evidencias: { caja: { n: 2 }, alquiler_cobra: { n: 1 } } } })
    const v = veredicto(a, estadosDe(a, [], HOY), HOY)
    expect(v.color).toBe('rojo'); expect(v.texto).toBe('Aún no puede pasar: falta el criterio de caja, algo sin fecha prevista')
    const b = fila(); expect(veredicto(b, estadosDe(b, [marca('caja', 'no')], HOY), HOY).texto).toBe('Falta confirmar 12')
  })
})

describe('lista, resumen y «lo que hace falta»', () => {
  const a1 = fila({ codigo: '1', lectura: { evidencias: { caja: { n: 23 } } } })
  const a22 = fila({ codigo: '22' })
  const a9 = fila({ codigo: '9', leido_en: null })
  const a51 = fila({ codigo: '51', tipo_contabilidad: 2 })
  const q = fila({ codigo: '5', quitado_en: hace(1), quitado_motivo: 'a_mano' })
  const r = calcular([a22, q, a9, a51, a1], [], new Set(['1']), HOY)
  it('ordena verde, ámbar, rojo, por código; los quitados aparte y sin perderse', () => {
    expect(r.activos.map((x) => x.fila.codigo)).toEqual(['9', '22', '1', '51'])
    expect(r.quitados.map((x) => x.codigo)).toEqual(['5'])
    expect(r.activos.find((x) => x.fila.codigo === '1')!.v.texto.startsWith('Ya en Sumied ·')).toBe(true)
  })
  it('resumen y filas de «lo que hace falta» (con quiénes)', () => {
    expect(resumen(r.activos)).toEqual({ total: 4, sinLibros: 0, pasan: 0, esperan: 2, porConfirmar: 2, pasanYa: 0, esperanYa: expect.any(Number), porConfirmarYa: expect.any(Number) })
    expect(resumen(r.activos).esperanYa + resumen(r.activos).porConfirmarYa).toBe(1)
    const f = loQueHaceFalta(r.activos)
    expect(f.map((x) => x.clave).sort()).toEqual(['caja', 'regimen'])
    expect(f.find((x) => x.clave === 'caja')).toMatchObject({ cubre: 'el criterio de caja', autonomos: [{ codigo: '1' }] })
  })
  it('«No usa nada de lo que falta»: solo las ámbar marcables', () => {
    expect(ambarMarcables(estadosDe(a22, [marca('caja', 'no', 5, '22')], HOY))).toHaveLength(12)
    expect(ambarMarcables(estadosDe(a1, [], HOY))).not.toContain('caja')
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

describe('traer y leer en tandas', () => {
  it('«Traer» dice cuántas saltó y por qué', () => {
    expect(textoDeAnadir({ anadidos: 600, ya_estaban: 1, no_validos: [], sociedades: 900, de_baja: 40, fuera_de_erp10: 1 }))
      .toBe('Añadidos 600; ya estaban 1; sin traer: 900 sociedades, 40 de baja, 1 que ya no salen de ERP10')
  })
  it('«Leer» sigue donde lo dejó: marcados, si no los sin leer o con error, si no todos', () => {
    const activos = calcular([fila({ codigo: '1', leido_en: '2026-12-19T10:00:00Z' }), fila({ codigo: '22', leido_en: null }), fila({ codigo: '78', leido_en: '2026-12-19T10:00:00Z', error: 'cortado' })], [], new Set(), new Date('2026-12-19T12:00:00Z'), () => 'x').activos
    expect(codigosALeer(activos, new Set(['1'])).join()).toBe('1')
    expect(codigosALeer(activos, new Set()).sort().join()).toBe('22,78')
    const leidos = activos.map((x) => ({ ...x, fila: { ...x.fila, leido_en: '2026-12-19T11:00:00Z', error: null } }))
    expect(codigosALeer(leidos, new Set()).length).toBe(3)
  })
})

describe('sin libros en ERP10 (500 y sin obligaciones ni facturación)', () => {
  const e500 = 'ERP10 no ha contestado bien (500)'
  const r = calcular([
    fila({ codigo: '88', leido_en: null, error: e500, sinServicios: true }),
    fila({ codigo: '90', leido_en: null, error: e500 }),
    fila({ codigo: '95', leido_en: null, sinServicios: true }),
    fila({ codigo: '99', leido_en: null }),
    fila({ codigo: '12', leido_en: null, error: 'ERP10 tardó más de 50 s', sinServicios: true }),
  ], [], new Set(), HOY)
  it('se apartan solo los que dieron 500 sin llevarles nada, y el total es la suma a la vista', () => {
    expect(r.sinLibros.map((x) => x.codigo)).toEqual(['88'])
    const s = resumen(r.activos, r.sinLibros.length)
    expect(s.total).toBe(s.pasan + s.esperan + s.porConfirmar + s.sinLibros)
    expect(s.total).toBe(5)
  })
  it('no se vuelven a leer; primero los nunca intentados con servicios, al final los sin ellos', () => {
    expect(codigosALeer(r.activos, new Set())).toEqual(['99', '12', '90', '95'])
  })
})

describe('orden por lo que mueve y propuesta', () => {
  const con = (codigo: string, tramo: number, movimientos: number) => fila({ codigo, lectura: { actividad: { ejercicio: 2025, tramo, movimientos } } })
  // Verde = una persona confirmó «no» en todas las situaciones marcables (un 0 de ERP10 no basta).
  const nos = (...cs: string[]) => cs.flatMap((c) => SITUACIONES_MARCABLES.map((s) => marca(s, 'no', 5, c)))
  const r = calcular([con('7', 2, 900), con('8', 5, 10), con('9', 5, 40), fila({ codigo: '3' }), con('4', 1, 5), con('6', 4, 4)], nos('7', '8', '9', '3', '4', '6'), new Set(), HOY)
  it('dentro del color, más facturación y luego más movimientos; sin dato, al final del color', () => {
    expect(r.activos.map((x) => x.fila.codigo)).toEqual(['9', '8', '6', '7', '4', '3'])
    expect(r.activos.map((x) => x.puesto)).toEqual([1, 2, 3, 4, 5, 6])
  })
  it('propone los 3 primeros verdes que no están ya en Sumied', () => {
    expect(preseleccion(r.activos)).toEqual(['9', '8', '6'])
    const s = calcular([con('9', 5, 40), con('8', 5, 10), con('6', 4, 4), con('7', 2, 9)], nos('9', '8', '6', '7'), new Set(['9']), HOY)
    expect(preseleccion(s.activos)).toEqual(['8', '6', '7'])
  })
  it('un rojo nunca se propone aunque facture más', () => {
    const x = calcular([{ ...con('51', 6, 999), tipo_contabilidad: 2 }, con('22', 1, 1)], nos('51', '22'), new Set(), HOY)
    expect(preseleccion(x.activos)).toEqual(['22'])
  })
})

describe('UEV · ventas a la UE (Julio 23/12: ERP10 las pone en la [59], como Sumied)', () => {
  it('un autónomo con ventas a la UE ya no sale en rojo por ellas', () => {
    const a = fila({ codigo: '623', lectura: { evidencias: { ue_ventas: { n: 9 } }, actividades: [] } })
    const e = col(a, [], 'ue_ventas')
    expect(e.color).toBe('verde'); expect(e.texto).toBe('Lo usa · Sumied lo hace')
  })
})

describe('la línea de arriba del semáforo', () => {
  it('con las cifras del despacho (27/12): dice cuántos ya están en Sumied y cuántos quedan', () => {
    expect(fraseDelResumen({ total: 1214, pasan: 343, esperan: 62, porConfirmar: 108, sinLibros: 701, pasanYa: 319, esperanYa: 3, porConfirmarYa: 21 }))
      .toBe('1214 autónomos · 343 pueden pasar (319 ya en Sumied, quedan 24) · 62 usan algo que Sumied no hace (3 ya en Sumied) · 108 por confirmar (21 ya en Sumied) · 701 sin libros en ERP10')
  })
  it('sin nadie en Sumied, como antes', () => {
    expect(fraseDelResumen({ total: 2, pasan: 0, esperan: 0, porConfirmar: 2, sinLibros: 0, pasanYa: 0, esperanYa: 0, porConfirmarYa: 0 }))
      .toBe('2 autónomos · 0 pueden pasar · 0 usan algo que Sumied no hace · 2 por confirmar')
  })
})
