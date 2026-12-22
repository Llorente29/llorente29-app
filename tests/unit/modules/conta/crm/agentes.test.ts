// tests/unit/modules/conta/crm/agentes.test.ts · IAN4 · Los agentes: las cuentas de las listas, lo que cuesta y lo que ve la pantalla.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AVATARES, caraDe, carasDe, loQueCambia, recorte } from '@/modules/conta/crm/agentes/caras'
import { notaDe, quienEs, tareaDe } from '../../../../../supabase/functions/_shared/agentes/acciones.ts'
import { AGENTES, costeUsd, HERRAMIENTAS, instrucciones, pasoDe, pideInforme } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'
import { armarTabla, conTablas, LISTAS, NOMBRES_LISTA, paraRecordar, PedidoMal, textoParaIA, type Fila, type NombreLista } from '../../../../../supabase/functions/_shared/agentes/listas.ts'
import { charlasDe, leerSucesos, trocear, valorExcel, type PreguntaGuardada } from '@/modules/conta/crm/agentes/modelo'

const DEUDAS: Fila[] = [
  { cliente_id: '1', cliente: 'Peluquería Ejemplo', debe: 100.1, partidas: 2, desde: '2026-11-02', lo_llevan: 'Ana Inventada' },
  { cliente_id: '2', cliente: 'Bar Inventado', debe: 200.2, partidas: 1, desde: '2026-12-01', lo_llevan: 'Ana Inventada, Luis Ficticio' },
  { cliente_id: '3', cliente: 'Taller Ficticio', debe: 50, partidas: 1, desde: '2026-10-05', lo_llevan: null },
]
const SQL = readFileSync('supabase/migrations/20261222T0800_ian4_agentes.sql', 'utf8')

describe('las listas: filtrar, agrupar y sumar lo hace Sumied', () => {
  it('filtra por persona sin mirar tildes ni mayúsculas, y suma al céntimo', () => {
    const t = armarTabla({ lista: 'deudas', filtros: [{ campo: 'lo_llevan', es: 'contiene', valor: 'ANA' }], ordenar_por: 'debe', descendente: true }, DEUDAS)
    expect(t.filas.map((f) => f.cliente)).toEqual(['Bar Inventado', 'Peluquería Ejemplo'])
    expect(t.sumas).toEqual([{ nombre: 'Debe', valor: 300.3 }])
  })
  it('compara importes escritos a la española y fechas', () => {
    expect(armarTabla({ lista: 'deudas', filtros: [{ campo: 'debe', es: 'mayor', valor: '100,10' }] }, DEUDAS).total).toBe(1)
    expect(armarTabla({ lista: 'deudas', filtros: [{ campo: 'desde', es: 'hasta', valor: '2026-11-02' }] }, DEUDAS).total).toBe(2)
    expect(armarTabla({ lista: 'deudas', filtros: [{ campo: 'lo_llevan', es: 'vacio' }] }, DEUDAS).filas[0].cliente).toBe('Taller Ficticio')
  })
  it('agrupa con cuántos y la suma; lo que no tiene dato, al final', () => {
    const t = armarTabla({ lista: 'deudas', agrupar_por: ['lo_llevan'], ordenar_por: 'lo_llevan' }, DEUDAS)
    expect(t.columnas.map((c) => c.nombre)).toEqual(['Lo llevan', 'Cuántos', 'Debe'])
    expect(t.filas.map((f) => [f.lo_llevan, f.cuantos, f.debe])).toEqual([['Ana Inventada', 1, 100.1], ['Ana Inventada, Luis Ficticio', 1, 200.2], [null, 1, 50]])
    expect(t.total).toBe(3)
  })
  it('un campo, un filtro o un valor que no valen se le dicen a la IA', () => {
    for (const filtros of [[{ campo: 'nif', es: 'vacio' as const }], [{ campo: 'debe', es: 'mayor' as const, valor: 'mucho' }], [{ campo: 'desde', es: 'desde' as const, valor: 'ayer' }], [{ campo: 'cliente', es: 'igual' as const }], [{ campo: 'constructor', es: 'vacio' as const }]])
      expect(() => armarTabla({ lista: 'deudas', filtros }, DEUDAS)).toThrow(PedidoMal)
  })
  it('la persona ve la tabla entera aunque la IA solo vea el principio; los identificadores, tapados', () => {
    const muchas = Array.from({ length: 150 }, (_, i): Fila => ({ cliente: `Cliente ${i} | 00000000T`, debe: 1, partidas: 1, desde: '2026-11-02', lo_llevan: null }))
    const t = armarTabla({ lista: 'deudas', titulo: 'Deudas' }, muchas)
    const ia = textoParaIA(t, 'T1', false)
    expect(ia).toContain('150 en total'); expect(ia).toContain('150,00 €'); expect(ia).not.toContain('Cliente 60 '); expect(ia).not.toContain('00000000T')
    const final = conTablas('Deben 150.\n\n{{T1}}\n\nFin {{T9}}', new Map([['T1', t]]))
    const b = trocear(final)
    expect(b.map((x) => x.tipo)).toEqual(['texto', 'tabla', 'texto'])
    expect(b[1]).toMatchObject({ titulo: 'Deudas', cabecera: ['Cliente', 'Debe', 'Partidas', 'La más antigua', 'Lo llevan'], derecha: [false, true, true, false, false] })
    expect(b[1].tipo === 'tabla' && b[1].filas).toHaveLength(150)
    expect(final).not.toContain('{{')
    expect(paraRecordar(final)).toContain('(y 135 filas más que vio la persona)\n\nFin')
  })
  it('cada campo prometido sale de la base (0800), y cada lista tiene quien la da', () => {
    const trozo = (l: NombreLista) => { const i = SQL.indexOf(`p_lista = '${l}' then`); return SQL.slice(i, SQL.indexOf('limit c_tope', i)) }
    for (const l of NOMBRES_LISTA.filter((x) => x !== 'deudas')) {
      expect(trozo(l).length, l).toBeGreaterThan(100)
      for (const c of Object.keys(LISTAS[l].campos)) expect(trozo(l), `${l}.${c}`).toMatch(new RegExp(`\\b${c}\\b`))
    }
  })
})

describe('los agentes', () => {
  it('cada uno tiene su encargo y sus ejemplos, y las instrucciones no cambian con el día ni la persona', () => {
    for (const a of AGENTES) { expect(a.ejemplos.length).toBeGreaterThan(0); expect(instrucciones(a)).toContain(a.encargo); expect(instrucciones(a)).not.toMatch(/202\d-\d\d-\d\d/) }
  })
  it('ninguna herramienta escribe ni envía: leen, o proponen para que la persona confirme', () => {
    expect(HERRAMIENTAS.map((h) => h.name)).toEqual(['consultar_lista', 'buscar_cliente', 'ver_ficha', 'ver_lo_que_debe', 'correo_cobro_pendiente', 'proponer_tarea', 'proponer_nota'])
    expect(pasoDe('consultar_lista', { lista: 'deudas' })).toBe('Mirando las deudas…')
  })
  it('para preguntar, el modelo barato; para informes, el bueno', () => {
    expect(pideInforme('Lista de lo que deben los clientes')).toBe(false)
    expect(pideInforme('Hazme un INFORME de los trámites')).toBe(true)
    expect(pideInforme('Prepárame un correo')).toBe(true)
  })
  it('lo que cuesta, con el tramo largo del barato; y los modelos, los mismos que admite la base', () => {
    const M = 1_000_000
    expect(costeUsd('claude-sonnet-5-6', { entrada: M, salida: M, cacheLeida: M, cacheEscrita: M })).toBeCloseTo(14.6)
    expect(costeUsd('claude-haiku-5-5', { entrada: 30_000, salida: 1500, cacheLeida: 0, cacheEscrita: 0 })).toBeCloseTo(0.00375)
    expect(costeUsd('claude-haiku-5-5', { entrada: 200_000, salida: 0, cacheLeida: 0, cacheEscrita: 0 })).toBeCloseTo(0.1)
    for (const m of SQL.match(/claude-[a-z]+-[\d-]+\d/g)!) expect(costeUsd(m as 'claude-haiku-5-5', { entrada: 1, salida: 1, cacheLeida: 1, cacheEscrita: 1 }), m).toBeGreaterThan(0)
  })
})

describe('la pantalla', () => {
  it('lee los sucesos aunque lleguen partidos', () => {
    const a = leerSucesos('', '{"tipo":"paso","texto":"Uno"}\n{"tipo":"fi')
    expect(a.sucesos).toEqual([{ tipo: 'paso', texto: 'Uno' }])
    expect(leerSucesos(a.resto, 'n","texto":"Ya"}\nbasura\n').sucesos).toEqual([{ tipo: 'fin', texto: 'Ya' }])
  })
  it('al Excel los importes van como número y lo demás como está', () => {
    expect(['1.234,50 €', '−3,00 €', '12', '0,5', '001', 'Factura 3', '', '02/11/2026'].map(valorExcel)).toEqual([1234.5, -3, 12, 0.5, '001', 'Factura 3', '', '02/11/2026'])
  })
  it('las charlas, la última primero y cada una en orden', () => {
    const p = (id: string, charla_id: string, creado_at: string): PreguntaGuardada => ({ id, charla_id, creado_at, agente: 'cobros', pregunta: id, respuesta: 'x', estado: 'bien' })
    const c = charlasDe([p('c', 'B', '2026-12-22T08'), p('b', 'A', '2026-12-22T09'), p('a', 'A', '2026-12-22T07')])
    expect(c.map((x) => [x.id, x.titulo, x.preguntas.length])).toEqual([['A', 'a', 2], ['B', 'c', 1]])
  })
})

describe('la cara de cada agente (IAN5)', () => {
  const clara = AGENTES.find((a) => a.id === 'cobros')!
  const casa = { nombre: clara.quien.nombre, frase: clara.quien.frase, avatar: clara.quien.avatar, foto: null }
  it('todos nacen con nombre y retrato propios, y dicen en qué ayudan', () => {
    expect(new Set(AGENTES.map((a) => a.quien.nombre)).size).toBe(AGENTES.length)
    for (const a of AGENTES) { expect(AVATARES[a.quien.avatar]).toBeTruthy(); expect(a.quien.hace.length).toBeGreaterThan(1); expect(a.quien.frase.length).toBeLessThanOrEqual(140) }
  })
  it('lo que cambia el despacho va encima; un avatar que ya no existe vuelve al suyo', () => {
    expect(caraDe(clara)).toEqual({ nombre: 'Clara', frase: clara.quien.frase, imagen: AVATARES.clara })
    expect(caraDe(clara, [{ agente: 'cobros', nombre: 'Lucía', frase: null, avatar: 'gil', foto: null }])).toMatchObject({ nombre: 'Lucía', frase: clara.quien.frase, imagen: AVATARES.gil })
    expect(caraDe(clara, [{ agente: 'cobros', nombre: null, frase: null, avatar: 'quitado', foto: null }]).imagen).toBe(AVATARES.clara)
    expect(carasDe([{ agente: 'cobros', nombre: null, frase: null, avatar: null, foto: 'data:x' }]).cobros.imagen).toBe('data:x')
  })
  it('solo guarda lo que es distinto, y con foto no guarda avatar', () => {
    expect(loQueCambia(clara, casa)).toEqual({ nombre: null, frase: null, avatar: null, foto: null })
    expect(loQueCambia(clara, { ...casa, nombre: '  Lucía  Inventada ', frase: ' ' })).toEqual({ nombre: 'Lucía Inventada', frase: null, avatar: null, foto: null })
    expect(loQueCambia(clara, { ...casa, avatar: 'gil', foto: 'data:x' })).toMatchObject({ avatar: null, foto: 'data:x' })
  })
  it('recorta la foto sin deformarla', () => {
    for (const [w, h] of [[4000, 3000], [1000, 4000], [480, 528]]) { const r = recorte(w, h); expect(r.w / r.h).toBeCloseTo(480 / 528); expect(r.x + r.w).toBeLessThanOrEqual(w + 1e-6); expect(r.y + r.h).toBeLessThanOrEqual(h + 1e-6) }
  })
  it('contesta con el nombre que le han puesto y nunca se hace pasar por una persona', () => {
    expect(instrucciones(clara)).toContain('Te llamas Clara'); expect(instrucciones(clara, 'Lucía')).toContain('Te llamas Lucía')
    expect(instrucciones(clara)).toContain('nunca digas ni des a entender que eres una persona')
  })
})

describe('lo que un agente deja preparado (IAN6)', () => {
  const equipo = [{ user_id: 'u1', nombre: 'Ana Inventada' }, { user_id: 'u2', nombre: 'Luis Ficticio' }, { user_id: 'u3', nombre: 'Ana María Supuesta' }]
  const c = { id: 'c1', nombre: 'Bar Inventado' }
  it('sin nombre es para quien pregunta; con dudas no elige', () => {
    expect(quienEs('', equipo, 'u2').user_id).toBe('u2'); expect(quienEs('luis', equipo, 'u1').user_id).toBe('u2'); expect(quienEs('ana inventada', equipo, 'u2').user_id).toBe('u1')
    expect(() => quienEs('Ana', equipo, 'u2')).toThrow(/Ana Inventada, Ana María Supuesta/); expect(() => quienEs('Pedro', equipo, 'u2')).toThrow(/Nadie del equipo/)
  })
  it('una tarea nace pendiente, con su cliente, y una fecha mala no pasa', () => {
    expect(tareaDe({ titulo: ' Llamar ', responsable: 'Luis', vence: '2027-01-15' }, c, equipo, 'u1')).toEqual({ tipo: 'tarea', estado: 'pendiente', cliente_id: 'c1', cliente: 'Bar Inventado', titulo: 'Llamar', detalle: '', responsable_id: 'u2', responsable: 'Luis Ficticio', vence: '2027-01-15' })
    expect(() => tareaDe({ titulo: 'x', vence: 'mañana' }, null, equipo, 'u1')).toThrow(/fecha/); expect(() => tareaDe({ titulo: ' ' }, null, equipo, 'u1')).toThrow(/título/)
  })
  it('una nota necesita cliente y texto', () => {
    expect(notaDe({ texto: ' Hola ' }, c)).toMatchObject({ tipo: 'nota', estado: 'pendiente', texto: 'Hola' })
    expect(() => notaDe({ texto: 'x' }, null)).toThrow(/ficha/); expect(() => notaDe({ texto: '' }, c)).toThrow(/letras/)
  })
  it('el agente sabe que no las crea él', () => {
    expect(HERRAMIENTAS.map((h) => h.name)).toEqual(expect.arrayContaining(['proponer_tarea', 'proponer_nota'])); expect(instrucciones(AGENTES[0])).toContain('nunca que están creadas')
  })
})
