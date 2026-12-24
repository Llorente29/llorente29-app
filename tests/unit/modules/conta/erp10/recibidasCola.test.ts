// tests/unit/modules/conta/erp10/recibidasCola.test.ts
// ESP7 (Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · Las recibidas de un autónomo suben solas.
// La pasada, con puertos de mentira: qué se manda, cómo queda en la cola y el turno. Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import type { RecibidaPorSalir } from '../../../../../supabase/functions/_shared/erp10RecibidasLeer'
import { comoQueda, mandarYApuntar, pasadaDeRecibidas, SIN_CONEXION, type EstadoCola, type Mandada, type PuertoRecibidas } from '../../../../../supabase/functions/_shared/erp10RecibidasCola'

const x = (id: string, n: number, mas: Partial<RecibidaPorSalir> = {}): RecibidaPorSalir => ({
  id, numeroLibro: n, fecha: '2026-12-10', proveedor: { nombre: 'PROVEEDOR INVENTADO SL', nif: 'B00000000' }, numeroFactura: `F-${n}`, grupo: '15', concepto: 'Luz',
  tramos: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: null, tipo: 1, actividadErp10: 2, pdfRuta: `inventado/${id}.pdf`, ...mas,
})
const entra = (n: number, r: Partial<Mandada['r']> = {}): Mandada => ({ r: { numero: 'x', estado: 'escrita', numeroErp10: n, pdf: 'subido', ...r }, entro: true, decidido: false, sinApuntar: false })
const no = (motivo: string, decidido: boolean): Mandada => ({ r: { numero: 'x', estado: 'no_pudo', motivo }, entro: false, decidido, sinApuntar: false })

function mundo(o: { lista: RecibidaPorSalir[]; mandar: (x: RecibidaPorSalir) => Mandada; reintento?: string[]; yaSalio?: boolean; ocupado?: boolean; apagada?: boolean; noSalen?: { id: string; numero: string; porque: string }[]; rompe?: boolean; cambiada?: string; pdfRompe?: boolean }) {
  const cola = new Map<string, { estado: EstadoCola; motivo: string | null }>()
  const mandadas: string[] = []
  const intentosPdf: boolean[] = []
  let turnos = 0
  const p: PuertoRecibidas = {
    pendientes: async (n) => [...(o.noSalen ?? []).map((k) => k.id), ...o.lista.map((k) => k.id)].slice(0, n).map((id) => ({ invoice_id: id, account_id: 'c', company_id: 'e', mes: '2026-12-01', reintento: !!o.reintento?.includes(id) })),
    sinPdf: async () => [...cola].filter(([, v]) => v.estado === 'sin_pdf').map(([id]) => ({ invoice_id: id, account_id: 'c', company_id: 'e', ejercicio: 2026, actividad: 2, numero: 83, numero_factura: 'F', ruta: 'r' })),
    marcar: async (id, estado, motivo, contar = true) => { if (estado === 'sin_pdf') intentosPdf.push(contar); if (estado === 'hecha') cola.delete(id); else cola.set(id, { estado, motivo: motivo ?? null }) },
    turno: async () => { if (o.ocupado) return null; turnos++; return { soltar: async () => { turnos-- } } },
    empresa: async () => o.apagada ? null : {
      esPruebas: false, yaSalio: async () => o.yaSalio ?? true,
      delMes: async () => { if (o.rompe) throw new Error('la base no contesta'); return { lista: o.lista, noSalen: o.noSalen ?? [], conocidas: new Set<string>() } },
      sinTocar: async (id) => id !== o.cambiada,
      mandar: async (k) => { mandadas.push(k.id); return o.mandar(k) },
      subirPdf: async () => { if (o.pdfRompe) throw new Error('no se lee'); return { pdf: 'subido' as const } },
    },
  }
  return { cola, mandadas, intentosPdf, pasada: (limite = 3) => pasadaDeRecibidas(p, { limite }), libre: () => turnos === 0 }
}

describe('ESP7 · la pasada de las recibidas', () => {
  it('manda lo que toca y no deja nada en la cola; suelta el turno', async () => {
    const m = mundo({ lista: [x('a', 83), x('b', 84)], mandar: (k) => entra(k.numeroLibro) })
    expect(await m.pasada()).toMatchObject({ escritas: 2, fallos: 0, paradas: 0 })
    expect([m.mandadas, m.cola.size, m.libre()]).toEqual([['a', 'b'], 0, true])
  })
  it('una parada (lo que dice la factura) no frena a las demás; un fallo de ERP10, sí', async () => {
    const parada = mundo({ lista: [x('a', 83), x('b', 84)], mandar: (k) => (k.id === 'a' ? no('número ocupado', true) : entra(84)) })
    expect(await parada.pasada()).toMatchObject({ escritas: 1, paradas: 1 })
    expect(parada.cola.get('a')).toEqual({ estado: 'parada', motivo: 'número ocupado' })
    const fallo = mundo({ lista: [x('a', 83), x('b', 84)], mandar: () => no('ERP10 contesta 500', false) })
    expect(await fallo.pasada()).toMatchObject({ escritas: 0, fallos: 1 })
    expect([fallo.mandadas, fallo.cola.get('a')?.estado, fallo.cola.has('b')]).toEqual([['a'], 'fallo', false])
  })
  it('lo que no puede ir por la conexión se queda parado con su porqué', async () => {
    const m = mundo({ lista: [], noSalen: [{ id: 'z', numero: 'F-9', porque: 'Está repartida en varios grupos' }], mandar: () => entra(1) })
    expect(await m.pasada()).toMatchObject({ paradas: 1 })
    expect(m.cola.get('z')).toEqual({ estado: 'parada', motivo: 'Está repartida en varios grupos' })
  })
  it('la primera vez de una empresa que no es de pruebas, una sola', async () => {
    const m = mundo({ lista: [x('a', 1), x('b', 2)], yaSalio: false, mandar: (k) => entra(k.numeroLibro) })
    await m.pasada()
    expect(m.mandadas).toEqual(['a'])
    expect(m.cola.has('b')).toBe(false)
  })
  it('si ERP10 guarda mal una, no sale ninguna más', async () => {
    const m = mundo({ lista: [x('a', 83), x('b', 84)], mandar: (k) => entra(k.numeroLibro, { estado: 'no_cuadra', motivo: 'ERP10 guarda distinto: Total' }) })
    expect(await m.pasada()).toMatchObject({ escritas: 1, paradas: 1 })
    expect([m.mandadas, m.cola.get('a')?.estado, m.cola.has('b')]).toEqual([['a'], 'parada', false])
  })
  it('la que alguien cambia mientras salen las anteriores se deja para la pasada siguiente', async () => {
    const m = mundo({ lista: [x('a', 83), x('b', 84)], cambiada: 'a', mandar: (k) => entra(k.numeroLibro) })
    expect(await m.pasada()).toMatchObject({ escritas: 1, saltadas: 1 })
    expect([m.mandadas, m.cola.size]).toEqual([['b'], 0])
  })
  it('el intento de subir un PDF se cuenta antes de subirlo, y una sola vez', async () => {
    const m = mundo({ lista: [x('a', 83)], pdfRompe: true, mandar: () => entra(83, { pdf: 'fallo', motivo: 'ERP10 no ha admitido el PDF' }) })
    await m.pasada()
    expect(m.intentosPdf).toEqual([true, true, false]) // al entrar sin él, antes de reponerlo y su motivo
    expect(m.cola.get('a')).toEqual({ estado: 'sin_pdf', motivo: 'no se lee' })
  })
  it('con el turno cogido por otro no toca nada; sin claves o sin código, se dice y no ocupa la cola', async () => {
    const ocupado = mundo({ lista: [x('a', 83)], ocupado: true, mandar: () => entra(83) })
    expect(await ocupado.pasada()).toMatchObject({ ocupadas: 1, escritas: 0 })
    const apagada = mundo({ lista: [x('a', 83)], apagada: true, mandar: () => entra(83) })
    expect(await apagada.pasada()).toMatchObject({ saltadas: 1, escritas: 0 })
    expect([...ocupado.mandadas, ...apagada.mandadas, ocupado.cola.size]).toEqual([0])
    expect(apagada.cola.get('a')).toMatchObject({ estado: 'fallo', motivo: SIN_CONEXION })
  })
  it('si la base falla, vuelve con su motivo y suelta el turno', async () => {
    const m = mundo({ lista: [x('a', 83)], rompe: true, mandar: () => entra(83) })
    expect(await m.pasada()).toMatchObject({ fallos: 1 })
    expect(m.cola.get('a')).toEqual({ estado: 'fallo', motivo: 'la base no contesta' })
    expect(m.libre()).toBe(true)
  })
  it('un PDF que no entró se repone con lo que sobra de la pasada', async () => {
    const m = mundo({ lista: [x('a', 83)], mandar: () => entra(83, { pdf: 'fallo', motivo: 'ERP10 no ha admitido el PDF' }) })
    expect(await m.pasada()).toMatchObject({ escritas: 1, pdf_repuestos: 1 })
    expect(m.cola.size).toBe(0)
  })
})

describe('ESP7 · cómo queda en la cola', () => {
  it('la que entró distinta, parada; la que no se pudo apuntar en Sumied, vuelve', () => {
    expect(comoQueda(entra(83, { estado: 'no_cuadra', motivo: 'Total' }), x('a', 83), false)).toEqual({ estado: 'parada', motivo: 'Total' })
    expect(comoQueda({ ...entra(83), sinApuntar: true }, x('a', 83), false).estado).toBe('fallo')
  })
  it('si se cortó antes del PDF, se repone; la que escribió una persona en ERP10, no se toca', () => {
    const estaba = entra(83, { estado: 'ya_estaba', pdf: undefined })
    expect(comoQueda(estaba, x('a', 83), true).estado).toBe('sin_pdf')
    expect(comoQueda(estaba, x('a', 83), false).estado).toBe('hecha')
    expect(comoQueda(entra(90, { estado: 'ya_estaba', pdf: undefined }), x('a', 83), true).estado).toBe('hecha')
    // SUB1 · Con el siguiente libre, porque el suyo es de otra: también es la que escribió Sumied.
    expect(comoQueda(entra(90, { estado: 'ya_estaba', pdf: undefined, cortada: true }), x('a', 83), true).estado).toBe('sin_pdf')
  })
})

describe('ESP7 · mandarYApuntar', () => {
  const erp10 = (filas: Record<string, unknown>[]) => ({
    recibidasEstimacion: async (q: { numeroFactura?: string; numero?: number }) => filas.filter((f) => (!q.numeroFactura || f.NumeroFactura === q.numeroFactura) && (!q.numero || f.Numero === q.numero)),
    altaRecibidaEstimacion: async (c: Record<string, unknown>) => { filas.push({ ...c }); return c },
    subirPdfRecibidaEstimacion: async () => ({ status: 200, motivo: null }),
  })
  const srv = (falla = false) => {
    const llamadas: Record<string, unknown>[] = []
    return { llamadas, rpc: async (fn: string, a: Record<string, unknown>) => { llamadas.push({ fn, ...a }); return { error: falla ? { message: 'inventado' } : null } },
      storage: { from: () => ({ download: async () => ({ data: null, error: { message: 'no está' } }) }) } }
  }
  it('dos facturas iguales del mismo día en la misma pasada salen las dos, cada una con su vínculo', async () => {
    const filas: Record<string, unknown>[] = []
    const s = srv()
    const conocidas = new Set<string>()
    for (const k of [x('a', 83, { pdfRuta: null }), x('b', 84, { pdfRuta: null })]) expect((await mandarYApuntar(s, erp10(filas), k, { companyId: 'e', empresa: 1, conocidas })).r.estado).toBe('escrita')
    expect(filas).toHaveLength(2)
    expect(s.llamadas).toMatchObject([{ fn: 'conta_erp10_vinculo_apuntar', p_doc_id: 'a', p_numero: 83, p_actividad: 2 }, { p_doc_id: 'b', p_numero: 84 }])
  })
  it('sin número de actividad no se manda; si no se apunta en Sumied, se dice', async () => {
    expect(await mandarYApuntar(srv(), erp10([]), x('a', 83, { actividadErp10: null }), { companyId: 'e', empresa: 1, conocidas: new Set() })).toMatchObject({ entro: false, decidido: true })
    const m = await mandarYApuntar(srv(true), erp10([]), x('a', 83), { companyId: 'e', empresa: 1, conocidas: new Set() })
    expect(m).toMatchObject({ entro: true, sinApuntar: true, r: { pdf: 'fallo' } })
    expect(m.r.motivo).toContain('no ha quedado apuntada en Sumied')
  })
})
