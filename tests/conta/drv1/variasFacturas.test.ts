// tests/conta/drv1/variasFacturas.test.ts
//
// VAR1 · Un PDF de Drive con varias facturas: cada una entra como un papel propio, ninguna se pierde y ninguna entra dos veces. Sin red ni base: el doble RECUERDA lo
// apuntado de una pasada a otra, como la base. Ficheros, números y nombres inventados.
import { describe, expect, it } from 'vitest'
import { entenderPartes, partesGuardadas, type Entendido, type Parte } from '../../../supabase/functions/_shared/variasFacturas'
import { MAX_INTENTOS, nombreDePieza, paginasEnTexto, pasarCarpeta, pieza, type Contestado, type EstadoFichero, type PuertoDrive, type Reparto } from '../../../supabase/functions/conta-drive-gastos/pasada'
import { recogerPendientes, type Pendiente, type PuertoLotes, type Vuelta } from '../../../supabase/functions/conta-drive-gastos/lotes'
import { marcaDePieza, marcaDeVarias } from '../../../supabase/functions/conta-drive-gastos/marca'
import { estadoNuevo } from '../../../supabase/functions/_shared/lecturaLote'

const F = { id: 'pdf1', nombre: 'noviembre.pdf', tipo: 'application/pdf', md5: 'm1', bytes: 1000, creado: '2026-11-20T10:00:00Z', ruta: 'NOV' }
const CARPETA = { id: 'c1', accountId: 'a1', folderId: 'dr', desde: '2026-11-01' }
const HOLGADO = { limite: 5, hastaMs: 1e9 }
const parte = (numero: string | null, paginas: number[], x: Partial<Parte> = {}): Parte => ({ numero, emisor: 'Inventada', nif: null, fecha: null, total: null, paginas, ...x })
const partes = (n: number): Parte[] => Array.from({ length: n }, (_, i) => parte(`F${i + 1}`, [i + 1]))
const varias = (n: number): Contestado => ({ que: 'contesta', entendido: { que: 'varias', partes: partes(n) }, uso: null })
const una: Contestado = { que: 'contesta', entendido: { que: 'una' }, uso: null }

type Fila = { estado: EstadoFichero; intentos: number; inboxId: string | null; texto: string }

/** Una base de mentira: lo que se apunta en una pasada se ve en la siguiente. */
function base(o: { paginas?: number; contesta: Contestado[]; leer?: (inbox: string, vez: number) => string; protegido?: boolean; seAbre?: boolean; /** La que ya salió de otro papel igual. */ leida?: number }) {
  const filas = new Map<string, Fila>()
  const repartos = new Map<string, Reparto>()
  const llegadas = new Map<string, { id: string; estado: string }>()
  const lote = new Map<string, Pendiente>()
  const veces = new Map<string, number>()
  const leidos: string[] = []
  const preguntas: number[] = []
  let reloj: (() => number) | null = null
  const poner = (k: string, x: Omit<Fila, 'intentos'>) => { const a = filas.get(k); filas.set(k, { ...x, inboxId: x.inboxId ?? a?.inboxId ?? null, intentos: (a?.intentos ?? 0) + 1 }) }
  const p: PuertoDrive = {
    listar: async () => [F],
    vistos: async () => [
      ...[...filas].map(([clave, x]) => ({ clave, estado: x.estado, intentos: x.intentos })).filter((v) => ![...lote.values()].some((l) => `${l.fichero.driveId}:${l.fichero.md5}` === v.clave)),
      ...[...lote.values()].map((l) => ({ clave: `${l.fichero.driveId}:${l.fichero.md5}`, estado: 'enviado' as const, intentos: 0 })),
    ],
    bajar: async () => new Uint8Array([9, 9]),
    sha256: async (b) => `sha-${[...b].join('-')}`,
    subir: async () => {},
    llegada: async (_c, x) => {
      const ya = llegadas.get(x.sha256)
      if (ya) return { id: ya.id, yaEstaba: true, estado: ya.estado }
      llegadas.set(x.sha256, { id: `in-${x.driveId.split(':')[0]}`, estado: 'recibido' })
      return { id: `in-${x.driveId.split(':')[0]}`, yaEstaba: false }
    },
    leer: async (_c, inbox, f) => {
      const vez = (veces.get(inbox) ?? 0) + 1
      veces.set(inbox, vez); leidos.push(inbox)
      const estado = o.leer?.(inbox, vez) ?? 'factura'
      for (const l of llegadas.values()) if (l.id === inbox) l.estado = estado === 'enviado' ? 'leyendo' : estado
      if (estado === 'enviado') lote.set(inbox, { inboxId: inbox, carpetaId: 'c1', fichero: f, estado: estadoNuevo() })
      return { estado, texto: 'leída' }
    },
    enLote: async (inbox) => lote.has(inbox),
    apuntar: async (_c, x) => poner(`${x.driveId}:${x.md5 ?? ''}`, { estado: x.estado, inboxId: x.inboxId, texto: x.texto }),
    repartos: async () => new Map(repartos),
    abrir: async () => (o.seAbre === false ? null : { paginas: o.paginas ?? 3, protegido: o.protegido, cortar: async (q) => new Uint8Array(q) }),
    preguntar: async () => { preguntas.push(1); return o.contesta[Math.min(preguntas.length, o.contesta.length) - 1] },
    guardarReparto: async (_c, f, _n, x: Entendido) => {
      const k = `${f.id}:${f.md5}`, ya = repartos.get(k)
      if (!ya || ya.estado === 'duda') repartos.set(k, { id: k, estado: x.que === 'varias' ? 'propuesto' : x.que, partes: x.que === 'varias' ? x.partes : [] })
      if (x.que === 'duda') poner(k, { estado: 'error', inboxId: null, texto: 'Trae varias facturas y no se han podido separar.' })
      return repartos.get(k)!
    },
    activarReparto: async (id) => { if (repartos.get(id)!.estado !== 'varias') { repartos.set(id, { ...repartos.get(id)!, estado: 'varias' }); poner(id, { estado: 'varias', inboxId: null, texto: 'Trae varias.' }); if (o.leida) { const z = pieza(F, o.leida); poner(`${z.id}:${z.md5}`, { estado: 'repetido', inboxId: 'otra-copia', texto: '' }) } } return { estado: 'varias', texto: '', hechas: repartos.get(id)!.partes.map((_, n) => n + 1).filter((n) => { const z = pieza(F, n); return filas.has(`${z.id}:${z.md5}`) }) } },
    ahora: () => reloj?.() ?? 0,
  }
  const lotes = (vuelta: (inbox: string) => Vuelta): PuertoLotes => ({
    tomar: async () => { const x = [...lote.values()].filter((l) => !(l as { visto?: boolean }).visto); for (const l of x) (l as { visto?: boolean }).visto = true; return x },
    yaEsta: async () => null, avanzar: async (x) => vuelta(x.inboxId), guardar: async () => {},
    aFactura: async () => ({ estado: 'factura', texto: 'leída' }),
    fallo: async (x) => { for (const l of llegadas.values()) if (l.id === x.inboxId) l.estado = 'error'; return 'No se ha podido leer este documento.' },
    apuntar: async (x, estado, texto) => poner(`${x.fichero.driveId}:${x.fichero.md5 ?? ''}`, { estado, inboxId: x.inboxId, texto }),
    quitar: async (inbox) => { lote.delete(inbox) }, ahora: () => 0,
  })
  const fila = (n?: number) => { const z = n ? pieza(F, n) : F; return filas.get(`${z.id}:${z.md5}`) }
  return { p, lotes, filas, repartos, leidos, preguntas, fila, ponerReloj: (f: (() => number) | null) => { reloj = f } }
}

describe('VAR1 · entender lo que contesta el modelo', () => {
  const f = (numero: string | null, paginas: unknown, x: Record<string, unknown> = {}) => ({ numero, paginas, ...x })
  it('varias: cada página en una factura y en una sola', () => {
    const r = entenderPartes({ facturas: [f('A-2', [3]), f('A-1', [2, 1], { fecha: '2026-11-03', total: 12.5 })] }, 3)
    expect(r).toMatchObject({ que: 'varias', partes: [{ numero: 'A-1', paginas: [1, 2], total: 12.5, fecha: '2026-11-03' }, { numero: 'A-2', paginas: [3] }] })
  })
  it('una: una sola factura, ninguna, o la misma dicha dos veces (la original y su copia)', () => {
    expect(entenderPartes({ facturas: [f('A', [1, 2, 3])] }, 3).que).toBe('una')
    expect(entenderPartes({ facturas: [f('A', null)] }, 3).que).toBe('una')
    expect(entenderPartes({ facturas: [] }, 3).que).toBe('una')
    expect(entenderPartes({ facturas: [f('a-1', [1]), f('A1', [2])] }, 2).que).toBe('una')
  })
  it('el mismo número de dos emisores, o con dos importes, son dos', () => {
    expect(entenderPartes({ facturas: [f('1', [1], { nif: 'B00000001' }), f('1', [2], { nif: 'B00000002' })] }, 2).que).toBe('varias')
    expect(entenderPartes({ facturas: [f('1', [1], { total: 10 }), f('1', [2], { total: 20 })] }, 2).que).toBe('varias')
  })
  it('sin número, con otra fecha o de otro emisor nunca se funden: una fundida se perdería', () => {
    const tres = [1, 2, 3].map((n) => f('S/N', [n], { nif: 'B00000001', total: 60, fecha: `2026-1${n - 1}-05` }))
    expect(entenderPartes({ facturas: tres }, 3)).toMatchObject({ que: 'varias', partes: [{}, {}, {}] })
    expect(entenderPartes({ facturas: [f('1', [1], { emisor: 'Uno' }), f('1', [2], { emisor: 'Dos' })] }, 2).que).toBe('varias')
    expect(entenderPartes({ facturas: [f('7', [1], { fecha: '2026-11-01' }), f('7', [2], { fecha: '2026-12-01' })] }, 2).que).toBe('varias')
  })
  it('dos tiques sin número son dos', () => expect(entenderPartes({ facturas: [f(null, [1]), f('null', [2])] }, 2)).toMatchObject({ que: 'varias', partes: [{ numero: null }, { numero: null }] }))
  it('duda: una página de nadie, de dos, fuera del PDF, o una respuesta que no se entiende', () => {
    expect(entenderPartes({ facturas: [f('A', [1]), f('B', [3])] }, 3)).toEqual({ que: 'duda', motivo: 'no se sabe de qué factura es la página 2' })
    expect(entenderPartes({ facturas: [f('A', [1, 2]), f('B', [2, 3])] }, 3)).toEqual({ que: 'duda', motivo: 'en la página 2 hay más de una factura' })
    expect(entenderPartes({ facturas: [f('A', [1]), f('B', [2, 9])] }, 3).que).toBe('duda')
    expect(entenderPartes(null, 3).que).toBe('duda')
    expect(entenderPartes({ facturas: 'x' }, 3).que).toBe('duda')
    expect(entenderPartes({ facturas: Array.from({ length: 61 }, (_, i) => f(`F${i}`, [i + 1])) }, 61).que).toBe('duda')
  })
  it('lo guardado se comprueba al volver', () => {
    expect(partesGuardadas(partes(3), 3)).toHaveLength(3)
    expect(partesGuardadas(partes(3), 4)).toBeNull()
    expect(partesGuardadas(null, 3)).toBeNull()
  })
  it('lo que sale vale al volver, también si al unir dos aparece la tercera', () => {
    const x = entenderPartes({ facturas: [
      { numero: 'A1', emisor: 'ACME SL', nif: null, paginas: [1] }, { numero: 'A1', emisor: 'ACME', nif: 'B-1', paginas: [2] },
      { numero: 'A1', emisor: 'ACME SL', nif: 'B-1', paginas: [3] }, { numero: 'F2', emisor: 'ACME SL', nif: null, paginas: [4] }] }, 4)
    expect(x).toMatchObject({ que: 'varias', partes: [{ numero: 'A1', paginas: [1, 2, 3] }, { numero: 'F2', paginas: [4] }] })
    if (x.que === 'varias') expect(partesGuardadas(x.partes, 4)).toEqual(x.partes)
  })
})

describe('VAR1 · una pasada', () => {
  it('cada factura entra por su lado; el PDF no cuenta como una más', async () => {
    const b = base({ contesta: [varias(3)] })
    const r = await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1#1', 'in-pdf1#2', 'in-pdf1#3'])
    expect(r).toMatchObject({ nuevos: 3, facturas: 3, fallos: 0, quedan: 0, texto: '3 facturas nuevas para revisar.' })
    expect(b.fila()?.estado).toBe('varias')
    expect(b.fila(2)).toMatchObject({ estado: 'factura', inboxId: 'in-pdf1#2' })
  })
  it('con todas vistas, no se vuelve a bajar ni a preguntar', async () => {
    const b = base({ contesta: [varias(3)] })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    b.p.bajar = async () => { throw new Error('no toca') }
    const r = await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(r.nuevos).toBe(0)
    expect(b.leidos).toHaveLength(3)
  })
  it('una sola factura se lee entera, como siempre, y al reintentarla no se pregunta otra vez', async () => {
    const b = base({ contesta: [una], leer: (_i, vez) => (vez === 1 ? 'error' : 'factura') })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1', 'in-pdf1'])
    expect(b.preguntas).toHaveLength(1)
    expect(b.fila()?.estado).toBe('factura')
  })
  it('un PDF de una página o que no se abre no se pregunta', async () => {
    for (const o of [{ paginas: 1 }, { seAbre: false }]) {
      const b = base({ contesta: [varias(3)], ...o })
      await pasarCarpeta(CARPETA, b.p, HOLGADO)
      expect(b.preguntas).toHaveLength(0)
      expect(b.leidos).toEqual(['in-pdf1'])
    }
  })
  it('si el PDF cambia, sus facturas son otras', () => expect(pieza({ id: 'x', md5: 'nuevo' }, 1)).not.toEqual(pieza({ id: 'x', md5: 'viejo' }, 1)))
  it('cómo se dice de dónde sale cada una', () => {
    expect([[3], [4, 5], [4, 5, 6], [1, 3, 5]].map(paginasEnTexto)).toEqual(['página 3', 'páginas 4 y 5', 'páginas 4 a 6', 'páginas 1, 3 y 5'])
    expect(nombreDePieza('Gastos.PDF', 2, 3, [4, 5])).toBe('Gastos (factura 2 de 3, páginas 4 y 5).pdf')
  })
})

describe('VAR1 · los cinco huecos del primer intento (#1997)', () => {
  it('1 · la que falla DENTRO DE UN LOTE se reintenta sola, y solo ella', async () => {
    const b = base({ contesta: [varias(3)], leer: (_i, vez) => (vez === 1 ? 'enviado' : 'factura') })
    const r = await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(r.enviadas).toBe(3)
    await recogerPendientes(b.lotes((i) => (i === 'in-pdf1#2' ? { que: 'fallo', http: 422, cuerpo: { clase: 'documento', causa: 'no_json' } } : { que: 'leida', sesion: 's' })), { limite: 10, aLaVez: 5, hastaMs: 1 })
    expect([1, 2, 3].map((n) => b.fila(n)?.estado)).toEqual(['factura', 'error', 'factura'])
    b.leidos.length = 0
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1#2'])
    expect(b.fila(2)?.estado).toBe('factura')
  })
  it('2 · en el reintento no se pregunta otra vez, así que no se separa distinto ni se lee entero', async () => {
    const b = base({ contesta: [varias(3), una], leer: (i, vez) => (i === 'in-pdf1#2' && vez === 1 ? 'error' : 'factura') })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1#1', 'in-pdf1#2', 'in-pdf1#3', 'in-pdf1#2'])
    expect(b.preguntas).toHaveLength(1)
  })
  it('2 · si consta que trae varias y no se sabe separarlas, no se lee entero nunca', async () => {
    const b = base({ contesta: [{ que: 'contesta', entendido: { que: 'duda', motivo: 'x' }, uso: null }] })
    for (let i = 0; i < 5; i++) await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual([])
    expect(b.fila()?.estado).toBe('error')
    expect(b.preguntas).toHaveLength(MAX_INTENTOS)
  })
  it('2 · una duda que se aclara a la segunda se separa', async () => {
    const b = base({ contesta: [{ que: 'contesta', entendido: { que: 'duda', motivo: 'x' }, uso: null }, varias(3)] })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toHaveLength(3)
    expect(b.fila()?.estado).toBe('varias')
  })
  it('2 · un PDF protegido con varias facturas es una duda, no una lectura a medias', async () => {
    const b = base({ contesta: [varias(3)], protegido: true })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual([])
    expect(b.fila()?.estado).toBe('error')
  })
  it('2 · con la lectura caída no se lee entero ni se gasta un intento: vuelve a ser nuevo', async () => {
    const b = base({ contesta: [{ que: 'fallo', clase: 'caida', causa: 'tope_gasto' }, varias(3)] })
    const r = await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(r.fallos).toBe(1)
    expect(b.leidos).toEqual([])
    expect(b.filas.size).toBe(0)
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toHaveLength(3)
  })
  it('2 · un tiempo agotado al preguntar sí se apunta, y se reintenta', async () => {
    const b = base({ contesta: [{ que: 'fallo', clase: 'caida', causa: 'tiempo' }, varias(2)], paginas: 2 })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.fila()?.estado).toBe('error')
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toHaveLength(2)
  })
  it('3 · ya leído entero: la factura que salió de él no se vuelve a leer, tampoco si la pasada se corta', async () => {
    const b = base({ contesta: [] })
    b.repartos.set('pdf1:m1', { id: 'pdf1:m1', estado: 'varias', partes: partes(3) })
    b.filas.set('pdf1:m1', { estado: 'varias', intentos: 1, inboxId: null, texto: '' })
    b.filas.set('pdf1#2:m1#2', { estado: 'factura', intentos: 1, inboxId: 'la-de-antes', texto: '' }) // lo deja así _conta_drive_reparto_activar
    let t = 0
    b.ponerReloj(() => (t++ < 2 ? 0 : 500))
    const r = await pasarCarpeta(CARPETA, b.p, { limite: 5, hastaMs: 100 })
    expect(b.leidos).toEqual(['in-pdf1#1'])
    expect(r.quedan).toBe(1)
    expect(b.fila(3)).toBeUndefined()
    b.ponerReloj(null)
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1#1', 'in-pdf1#3'])
    expect(b.fila(2)?.inboxId).toBe('la-de-antes')
  })
  it('3 · una copia nueva de un PDF que ya se leyó entero no vuelve a leer la factura que salió de él', async () => {
    const b = base({ contesta: [varias(3)], leida: 2 })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos).toEqual(['in-pdf1#1', 'in-pdf1#3'])
    expect(b.fila(2)).toMatchObject({ estado: 'repetido', inboxId: 'otra-copia' })
  })
  it('3 · si alguien lo activa a mano mientras la pasada va por otros ficheros, lo que ya tiene su papel no se lee otra vez', async () => {
    for (const sabido of [true, false]) {
      const b = base({ contesta: [varias(3)] })
      if (sabido) b.repartos.set('pdf1:m1', { id: 'pdf1:m1', estado: 'propuesto', partes: partes(3) })
      const bajar = b.p.bajar
      b.p.bajar = async (id) => {
        b.repartos.set('pdf1:m1', { id: 'pdf1:m1', estado: 'varias', partes: partes(3) })
        b.filas.set('pdf1#2:m1#2', { estado: 'factura', intentos: 1, inboxId: 'la-de-antes', texto: '' })
        return bajar(id)
      }
      await pasarCarpeta(CARPETA, b.p, HOLGADO)
      expect(b.leidos).toEqual(['in-pdf1#1', 'in-pdf1#3'])
      expect(b.fila(2)?.inboxId).toBe('la-de-antes')
    }
  })
  it('2 · con demasiadas páginas no se pregunta ni se lee entero: se dice', async () => {
    const b = base({ contesta: [varias(3)], paginas: 101 })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.preguntas).toHaveLength(0)
    expect(b.leidos).toEqual([])
    expect(b.fila()?.estado).toBe('error')
  })
  it('3 · lo propuesto de un PDF ya leído no hace nada hasta que se activa, y lo que espera a una persona, tampoco', async () => {
    for (const estado of ['propuesto', 'a_mano'] as const) {
      const b = base({ contesta: [] })
      b.repartos.set('pdf1:m1', { id: 'pdf1:m1', estado, partes: partes(3) })
      b.filas.set('pdf1:m1', { estado: 'factura', intentos: 1, inboxId: 'x', texto: '' })
      await pasarCarpeta(CARPETA, b.p, HOLGADO)
      expect(b.leidos).toEqual([])
      expect(b.fila()?.estado).toBe('factura')
    }
  })
  it('4 · cada una lleva sus intentos: la que no se deja leer para a las tres y no arrastra a las demás', async () => {
    const b = base({ contesta: [varias(3)], leer: (i) => (i === 'in-pdf1#2' ? 'error' : 'factura') })
    for (let i = 0; i < 6; i++) await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.leidos.filter((x) => x === 'in-pdf1#2')).toHaveLength(MAX_INTENTOS)
    expect(b.leidos).toHaveLength(2 + MAX_INTENTOS)
    expect(b.fila(2)).toMatchObject({ estado: 'error', inboxId: 'in-pdf1#2', intentos: MAX_INTENTOS })
  })
  it('4 · si el PDF ya no se puede bajar, el fallo queda en las que faltan y el PDF sigue siendo de varias', async () => {
    const b = base({ contesta: [varias(3)], leer: (i, vez) => (i === 'in-pdf1#2' && vez === 1 ? 'error' : 'factura') })
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    b.p.bajar = async () => { throw new Error('Drive no lo deja') }
    await pasarCarpeta(CARPETA, b.p, HOLGADO)
    expect(b.fila()?.estado).toBe('varias')
    expect([1, 2, 3].map((n) => b.fila(n)?.intentos)).toEqual([1, 2, 1])
  })
  it('5 · la marca cuenta todas las que trae, también las que no se han visto', () => {
    expect(marcaDeVarias(['[CONTABILIZADA]', '[CONTABILIZADA]'])).toBe('[CONTABILIZADA]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[REPETIDA]', '[NO ES FACTURA]'])).toBe('[CONTABILIZADA]')
    expect(marcaDeVarias(['[CONTABILIZADA]', null])).toBe('[POR REVISAR]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[SIN LEER]'])).toBe('[POR REVISAR]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[POR REVISAR]'])).toBe('[POR REVISAR]')
    expect(marcaDeVarias(['[CONTABILIZADA]', '[ANTERIOR]'])).toBe('[POR REVISAR]')
    expect(marcaDeVarias(['[ANTERIOR]', '[ANTERIOR]'])).toBe('[ANTERIOR]')
    expect(marcaDeVarias(['[REPETIDA]', '[REPETIDA]'])).toBe('[REPETIDA]')
    expect(marcaDeVarias([])).toBe('[POR REVISAR]')
  })
  it('5 · de una repetida cuenta cómo está la factura, no que haya otro papel; y lo apartado sin factura no está resuelto', () => {
    const factura = (estado: string, enLibros: boolean) => ({ estado, enLibros, motivo: null })
    expect(marcaDePieza({ estado: 'factura', texto: null, factura: factura('en_revision', false) }, '[REPETIDA]')).toBe('[POR REVISAR]')
    expect(marcaDePieza({ estado: 'factura', texto: null, factura: factura('aprobada', true) }, '[REPETIDA]')).toBe('[CONTABILIZADA]')
    expect(marcaDePieza({ estado: 'factura', texto: 'La ha emitido el propio cliente: no es una factura recibida.', factura: null }, '[NO ES FACTURA]')).toBe('[POR REVISAR]')
    expect(marcaDePieza({ estado: 'factura', texto: 'Su venta ya está en los libros: la n.º 7 de ERP10.', factura: null }, '[CONTABILIZADA]')).toBe('[CONTABILIZADA]')
    expect(marcaDePieza({ estado: 'factura', texto: null, factura: null }, null)).toBeNull()
    // La copia de una que falló o que no era una factura: detrás no hay nada.
    expect(marcaDePieza({ estado: 'repetido', texto: null, factura: null }, '[REPETIDA]')).toBe('[POR REVISAR]')
    expect(marcaDePieza({ estado: 'repetida', texto: null, factura: null }, '[REPETIDA]')).toBe('[REPETIDA]')
  })
})
