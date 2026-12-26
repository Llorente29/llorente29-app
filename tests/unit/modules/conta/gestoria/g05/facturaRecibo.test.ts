// G05 · T4 · La factura de un recibo, rematada en el servidor al emitir
// (_shared/cobro/facturaRecibo.ts): su PDF «Sumied» guardado (y con él, adjunto
// a su asiento: conta_venta_pdf_guardar) y su envío al cliente UNA vez, con las
// puertas de siempre (_shared/facturaVentaEnviar.ts). Con una base falsa y el
// correo falso: datos inventados (T11).
import { jsPDF } from 'jspdf'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rematarFacturasDeRecibos, sinRematar, type Herramientas } from '../../../../../../supabase/functions/_shared/cobro/facturaRecibo'
import { leerTanda, parteDeFacturas, pasadaDeFacturas } from '../../../../../../supabase/functions/_shared/cobro/pasadaFacturas'
import { pedirSiguiente } from '../../../../../../supabase/functions/_shared/cadena'
import { enviarFacturaVenta } from '../../../../../../supabase/functions/_shared/facturaVentaEnviar'

type Fila = Record<string, unknown>
const CUENTA = 'c01a0000-0000-4000-8000-00000000000a', EMPRESA = 'e0000000-0000-4000-8000-000000000001'

/** Una base falsa: tablas en memoria, filtros eq/in/not, el almacén y las funciones (rpc) apuntadas. */
function baseFalsa(tablas: Record<string, Fila[]>, opciones: { demo?: boolean; guardarFalla?: string } = {}) {
  const llamadas: { rpc: string; args: Fila }[] = []
  const subidas: string[] = []
  const consulta = (tabla: string) => {
    let filas = [...(tablas[tabla] ?? [])]
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filas = filas.filter((f) => String(f[k]) === String(v)); return q },
      in: (k: string, vs: unknown[]) => { filas = filas.filter((f) => vs.map(String).includes(String(f[k]))); return q },
      not: (k: string) => { filas = filas.filter((f) => f[k] !== null && f[k] !== undefined); return q },
      or: () => { filas = filas.filter((f) => !f.sent_at || !f.pdf_path); return q },
      order: () => q, limit: () => q, range: (a: number, b: number) => { filas = filas.slice(a, b + 1); return q },
      maybeSingle: () => Promise.resolve({ data: filas[0] ?? null, error: null }),
      then: (ok: (r: { data: Fila[]; error: null }) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok),
    }
    return q
  }
  const db = {
    from: consulta,
    rpc: async (nombre: string, args: Fila) => {
      llamadas.push({ rpc: nombre, args })
      if (nombre === 'cuenta_puede_salir') return { data: !opciones.demo, error: null }
      if (nombre === 'conta_venta_pdf_guardar') {
        if (opciones.guardarFalla && args.p_id === opciones.guardarFalla) return { data: null, error: { message: 'mes cerrado' } }
        const f = tablas.customer_invoice.find((x) => x.id === args.p_id)!
        f.pdf_path = args.p_ruta
        return { data: { ruta: args.p_ruta, ya_estaba: false }, error: null }
      }
      if (nombre === 'conta_venta_enviada') {
        if (args.p_para) tablas.customer_invoice.find((x) => x.id === args.p_id)!.sent_at = 'ahora'
        tablas.customer_invoice_event.push({ invoice_id: args.p_id, kind: args.p_para ? 'enviada' : 'correo_no', text: args.p_texto })
        return { data: null, error: null }
      }
      return { data: null, error: null }
    },
    storage: { from: () => ({
      upload: async (ruta: string) => { subidas.push(ruta); return { error: null } },
      download: async () => ({ data: new Blob([new Uint8Array([37, 80, 68, 70])]), error: null }),
    }) },
  }
  return { db, llamadas, subidas }
}

const factura = (id: string, numero: string, extra: Fila = {}): Fila => ({
  id, account_id: CUENTA, company_id: EMPRESA, party_id: `p-${id}`, status: 'emitida', doc_type: 'factura', number_text: numero,
  issue_date: '2026-12-04', due_date: null, base: 50, tax: 10.5, withholding_amount: 0, total: 60.5,
  customer: { nombre: 'Cliente Prueba', nif: 'B00000034' }, email_to: null, pdf_path: null, sent_at: null, ...extra,
})
const recibo = (id: string): Fila => ({ id: `r-${id}`, company_id: EMPRESA, party_id: `p-${id}`, mes: '2026-12', confirmado_el: '2026-12-04', mandato_gc_id: null, invoice_id: id,
  factura: { lineas: [{ concepto: 'Gestoría Estándar', cantidad: 1, precioCent: 5000, baseCent: 5000 }] } })
const tablas = (facturas: Fila[], extra: Record<string, Fila[]> = {}): Record<string, Fila[]> => ({
  conta_recibo: facturas.map((f) => recibo(String(f.id))), customer_invoice: facturas,
  customer_invoice_line: facturas.map((f) => ({ invoice_id: f.id, tax_pct: 21, amount: 50, tax_amount: 10.5 })),
  customer_invoice_event: [], company: [{ id: EMPRESA, legal_name: 'Gestoría Demo, S.L.', tax_id: 'B00000026', logo_path: null }],
  conta_cobro_cliente: [], verifactu_factura_estado: [], conta_gc_cliente: [], ...extra,
})
const herramientas = (abiertos = 'factura_venta'): Herramientas => ({ jsPDF, qr: () => [[true]], correo: { resendKey: 'clave-de-prueba', buzonDePruebas: 'buzon@pruebas.example', abiertos } })

afterEach(() => vi.unstubAllGlobals())

describe('G05 · T4 · la factura de un recibo, rematada en el servidor', () => {
  it('su PDF «Sumied» se sube y se guarda (adjunto a la factura y a su asiento), y se manda una vez', async () => {
    const correos: Fila[] = []
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => { correos.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'correo-1' }), { status: 200 }) })
    const t = tablas([factura('f1', '2026/1/141', { email_to: 'cliente@ejemplo.example' })])
    const { db, llamadas, subidas } = baseFalsa(t)
    const r = await rematarFacturasDeRecibos(db, EMPRESA, herramientas())
    expect(r).toEqual({ ...sinRematar(), pdfs: 1, enviadas: 1, hechas: 1 })
    expect(subidas[0]).toMatch(new RegExp(`^${CUENTA}/ventas/f1/[0-9a-f]{16}\\.pdf$`))
    expect(llamadas.find((x) => x.rpc === 'conta_venta_pdf_guardar')?.args).toMatchObject({ p_id: 'f1', p_ruta: subidas[0] })
    expect(correos).toHaveLength(1)
    expect(correos[0]).toMatchObject({ to: ['cliente@ejemplo.example'] })
    expect((correos[0].attachments as Fila[])[0].filename).toMatch(/\.pdf$/)
    // Otra pasada: ya tiene su PDF y ya se mandó; no se rehace nada.
    expect(await rematarFacturasDeRecibos(db, EMPRESA, herramientas())).toEqual(sinRematar())
    expect(correos).toHaveLength(1)
  })

  it('en la demo, solo al buzón de pruebas; sin correo del cliente, no se manda y su historial lo dice', async () => {
    const correos: Fila[] = []
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => { correos.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }) })
    const t = tablas([factura('f1', '2026/1/141'), factura('f2', '2026/1/142')], { conta_gc_cliente: [{ company_id: EMPRESA, party_id: 'p-f1', correo: 'de-gocardless@ejemplo.example' }] })
    const { db } = baseFalsa(t, { demo: true })
    const r = await rematarFacturasDeRecibos(db, EMPRESA, herramientas())
    expect([r.pdfs, r.enviadas]).toEqual([2, 1])
    expect(correos.map((c) => c.to)).toEqual([['buzon@pruebas.example']])
    expect(r.sinEnviar).toEqual(['No se ha mandado la 2026/1/142: su cliente no tiene correo (ni en la factura ni en GoCardless). Mándala desde su ficha cuando lo tengas.'])
    expect(t.customer_invoice_event.map((e) => [e.invoice_id, e.kind])).toEqual([['f1', 'enviada'], ['f2', 'correo_no']])
  })

  it('con los correos cerrados no sale nada (y queda dicho); una factura que falla no para a las demás', async () => {
    const fetchFalso = vi.fn()
    vi.stubGlobal('fetch', fetchFalso)
    const t = tablas([factura('f1', '2026/1/141', { email_to: 'uno@ejemplo.example' }), factura('f2', '2026/1/142', { email_to: 'dos@ejemplo.example' })])
    const { db } = baseFalsa(t, { guardarFalla: 'f1' })
    const r = await rematarFacturasDeRecibos(db, EMPRESA, herramientas(''))
    expect(fetchFalso).not.toHaveBeenCalled()
    expect(r.fallos).toEqual(['2026/1/141: no se ha podido guardar su PDF (mes cerrado)'])
    expect(r.pdfs).toBe(1)
    expect(r.sinEnviar).toEqual(['No se ha mandado la 2026/1/142 a dos@ejemplo.example: los correos de facturas aún están cerrados (los abre Julio).'])
  })

  it('nº 53 · en la demo, la factura de un recibo sale al buzón de pruebas aunque el freno esté cerrado; en una cuenta de verdad, con el freno cerrado no sale', async () => {
    const correos: Fila[] = []
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => { correos.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'c' }), { status: 200 }) })
    // Demo, freno cerrado (CORREO_MARCA_ABIERTOS vacío): al buzón, y nunca al cliente.
    const demo = tablas([factura('f1', '2026/1/141', { email_to: 'cliente@ejemplo.example' })])
    const r1 = await rematarFacturasDeRecibos(baseFalsa(demo, { demo: true }).db, EMPRESA, herramientas(''))
    expect([r1.enviadas, r1.sinEnviar]).toEqual([1, []])
    expect(correos.map((c) => c.to)).toEqual([['buzon@pruebas.example']])
    expect(demo.customer_invoice_event.at(-1)?.text).toBe('Enviada la 2026/1/141 al buzón de pruebas (buzon@pruebas.example), con su PDF: en la demo no se manda a cliente@ejemplo.example.')
    // Cuenta de verdad, freno cerrado: no sale nada.
    const real = tablas([factura('f2', '2026/1/142', { email_to: 'cliente@ejemplo.example' })])
    const r2 = await rematarFacturasDeRecibos(baseFalsa(real).db, EMPRESA, herramientas(''))
    expect(r2.enviadas).toBe(0)
    expect(r2.sinEnviar).toEqual(['No se ha mandado la 2026/1/142 a cliente@ejemplo.example: los correos de facturas aún están cerrados (los abre Julio).'])
    expect(correos).toHaveLength(1)
    // Demo sin buzón puesto: tampoco sale (el destino fijo no existe), y se dice.
    const sinBuzon = tablas([factura('f3', '2026/1/143', { email_to: 'cliente@ejemplo.example' })])
    const h = herramientas('')
    const r3 = await rematarFacturasDeRecibos(baseFalsa(sinBuzon, { demo: true }).db, EMPRESA, { ...h, correo: { ...h.correo, buzonDePruebas: undefined } })
    expect(r3.enviadas).toBe(0)
    expect(correos).toHaveLength(1)
  })

  it('nº 53 · «Enviar por correo» a mano (sin la excepción) sigue pasando por el freno, también en la demo', async () => {
    const fetchFalso = vi.fn()
    vi.stubGlobal('fetch', fetchFalso)
    const t = tablas([factura('f1', '2026/1/141', { pdf_path: 'x.pdf' })])
    const r = await enviarFacturaVenta(baseFalsa(t, { demo: true }).db, t.customer_invoice[0] as never, 'cliente@ejemplo.example', 'Persona Prueba',
      { resendKey: 'clave-de-prueba', buzonDePruebas: 'buzon@pruebas.example', abiertos: '' })
    expect(r.enviado).toBe(false)
    expect(r.texto).toBe('No se ha mandado la 2026/1/141 a buzon@pruebas.example: los correos de facturas aún están cerrados (los abre Julio).')
    expect(fetchFalso).not.toHaveBeenCalled()
  })
})

describe('C5 · la factura de una nota de cargo, al cobrarse', () => {
  const conNota = (t: Record<string, Fila[]>) => { t.conta_recibo.forEach((r, i) => { r.numero = `NC-2027-0000${i + 1}` }); return t }
  it('en una cuenta de verdad, con el envío automático desconectado no sale ni se apunta nada (sale cuando Julio lo conecta)', async () => {
    const t = conNota(tablas([factura('f1', '2027/1/700', { email_to: 'cliente@ejemplo.example' })]))
    const { db, llamadas } = baseFalsa(t)
    const enviar = vi.fn(async () => ({ enviado: true, texto: 'Enviada.' }))
    const r = await rematarFacturasDeRecibos(db, EMPRESA, { ...herramientas(), notas: { conectado: async () => false, enviar } })
    expect([r.pdfs, r.enviadas, r.desconectado, r.quedan]).toEqual([1, 0, 1, 0])
    expect(enviar).not.toHaveBeenCalled()
    expect(llamadas.some((x) => x.rpc === 'conta_venta_enviada')).toBe(false)
    expect(t.customer_invoice_event).toEqual([])
  })
  it('con el envío automático conectado sale por el camino de «Enviar las facturas» (Gmail y firma), no por el del recibo', async () => {
    const correos: Fila[] = []
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => { correos.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }) })
    const t = conNota(tablas([factura('f1', '2027/1/700', { email_to: 'cliente@ejemplo.example' })]))
    const { db } = baseFalsa(t)
    const enviar = vi.fn(async () => ({ enviado: true, texto: 'Enviada.' }))
    const r = await rematarFacturasDeRecibos(db, EMPRESA, { ...herramientas(), notas: { conectado: async (e) => e === EMPRESA, enviar } })
    expect([r.pdfs, r.enviadas, r.sinEnviar]).toEqual([1, 1, []])
    expect(enviar).toHaveBeenCalledWith('f1')
    expect(correos).toEqual([])
  })
})

describe('25/12 · todas la misma noche, en llamadas seguidas', () => {
  const muchas = (n: number) => {
    const t = tablas(Array.from({ length: n }, (_, i) => factura(`f${i + 1}`, `2027/1/${700 + i}`, { pdf_path: 'ya.pdf' })))
    t.conta_recibo.forEach((r, i) => { r.numero = `NC-2027-${String(i + 1).padStart(5, '0')}` })
    return t
  }
  /** El envío de verdad deja `sent_at` y su evento (conta_envio_factura_resultado). */
  const buzon = (t: Record<string, Fila[]>, no: Record<string, { texto: string; parar?: boolean; pasajero?: boolean; yaEsta?: boolean; evento?: boolean }> = {}) => {
    const intentos: string[] = []
    return { intentos, enviar: async (id: string) => {
      intentos.push(id)
      const x = no[id]
      if (x) { if (x.evento) t.customer_invoice_event.push({ invoice_id: id, kind: 'correo_no', text: x.texto }); return { enviado: false, ...x } }
      t.customer_invoice.find((f) => f.id === id)!.sent_at = 'ahora'
      return { enviado: true, texto: 'Enviada.' }
    } }
  }
  async function noche(t: Record<string, Fila[]>, enviar: (id: string) => Promise<{ enviado: boolean; texto: string }>, conectado = true) {
    let tanda = leerTanda(undefined)
    for (let llamadas = 1; ; llamadas++) {
      const notas = { conectado: async () => conectado, enviar }
      const p = await pasadaDeFacturas(baseFalsa(t).db, EMPRESA, herramientas(), { notas, extras: notas }, tanda)
      if (!p.sigue) return { p, llamadas }
      tanda = leerTanda(JSON.parse(JSON.stringify(p.tanda)))
    }
  }
  it('59 facturas: salen las 59, cada una una vez', async () => {
    const t = muchas(59), b = buzon(t)
    const { p, llamadas } = await noche(t, b.enviar)
    expect(p.tanda).toMatchObject({ enviadas: 59, sinEnviar: [], fallos: [] })
    expect([p.quedan, p.tanda.corte, llamadas]).toEqual([0, null, 20])
    expect(new Set(b.intentos).size).toBe(59)
    expect(b.intentos).toHaveLength(59)
    expect(parteDeFacturas('Empresa Inventada', p)).toMatchObject({ asunto: 'Empresa Inventada: 59 facturas enviadas', malo: false })
  })
  it('la que no sale no para a las demás ni se repite en la misma noche; el aviso dice cuál y por qué', async () => {
    const t = muchas(20), b = buzon(t, { f3: { texto: 'El cliente no tiene correo en su ficha.' } })
    const { p } = await noche(t, b.enviar)
    expect(p.tanda.enviadas).toBe(19)
    expect(b.intentos.filter((x) => x === 'f3')).toHaveLength(1)
    const parte = parteDeFacturas('Empresa Inventada', p)!
    expect(parte.malo).toBe(true)
    expect(parte.mensaje).toContain('No han salido (1):\n- La 2027/1/702 (nota NC-2027-00003): El cliente no tiene correo en su ficha.')
  })
  it('un límite de Gmail para la noche y no gasta el intento: la noche siguiente salen las que faltan', async () => {
    const limite = { texto: 'No se ha enviado la 2027/1/709: Gmail ha puesto un límite de envíos a esta cuenta por ahora. Las que faltan, se envían más tarde.', parar: true, evento: true }
    const t = muchas(20), b = buzon(t, { f10: limite })
    const { p } = await noche(t, b.enviar)
    expect([p.tanda.enviadas, p.quedan, p.esperan, p.tanda.sinEnviar, b.intentos.length]).toEqual([9, 0, 11, [], 10])
    expect(parteDeFacturas('Empresa Inventada', p)!.mensaje).toContain('Se han quedado sin enviar: 11. No se ha enviado la 2027/1/709: Gmail ha puesto un límite')
    const { p: otra } = await noche(t, buzon(t).enviar)
    expect(otra.tanda.enviadas).toBe(11)
  })
  it('con el envío apagado en la empresa se pregunta una vez, y los PDF se hacen todos', async () => {
    const t = tablas(Array.from({ length: 7 }, (_, i) => factura(`f${i + 1}`, `2027/1/${700 + i}`)))
    t.conta_recibo.forEach((r, i) => { r.numero = `NC-2027-0000${i + 1}` })
    const b = buzon(t, Object.fromEntries(t.customer_invoice.map((f) => [f.id, { texto: 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada.', parar: true }])))
    const { p } = await noche(t, b.enviar)
    expect([b.intentos.length, p.tanda.pdfs, p.esperan, p.quedan, p.tanda.fallos]).toEqual([1, 7, 7, 0, []])
  })
  it('una a la que Gmail no contesta se deja para la noche siguiente y salen las demás; a la tercera seguida, se para', async () => {
    const no = { texto: 'Gmail no contesta ahora mismo (HTTP 503). Las que faltan, se envían más tarde.', pasajero: true, evento: true }
    const t = muchas(12), b = buzon(t, { f2: no })
    const { p } = await noche(t, b.enviar)
    expect([p.tanda.enviadas, p.tanda.sinEnviar.length, p.tanda.corte]).toEqual([11, 1, null])
    const c = buzon(t)
    await noche(t, c.enviar)
    expect(c.intentos).toEqual(['f2'])
    const t2 = muchas(12), d = buzon(t2, Object.fromEntries(t2.customer_invoice.map((f) => [f.id, no])))
    const { p: p2 } = await noche(t2, d.enviar)
    expect([d.intentos.length, p2.tanda.sinEnviar.length, p2.esperan]).toEqual([3, 3, 9])
  })
  it('la que otra pasada está mandando no se cuenta como fallo ni se repite', async () => {
    const t = muchas(4), b = buzon(t, { f2: { texto: 'La 2027/1/701 ya se está enviando: espera un momento.', yaEsta: true } })
    const { p } = await noche(t, b.enviar)
    expect([p.tanda.enviadas, p.tanda.sinEnviar, b.intentos.length]).toEqual([3, [], 4])
    expect(parteDeFacturas('Empresa Inventada', p)!.malo).toBe(false)
  })
  it('un fallo de verdad ya apuntado no se repite la noche siguiente', async () => {
    const t = muchas(2), b = buzon(t, { f1: { texto: 'No se sabe si ha salido la 2027/1/700.', evento: true } })
    await noche(t, b.enviar)
    const c = buzon(t)
    await noche(t, c.enviar)
    expect(c.intentos).toEqual([])
  })
  it('desconectado: no sale ninguna, no da vueltas y solo avisa si ha hecho alguna', async () => {
    const t = muchas(30), b = buzon(t)
    const { p, llamadas } = await noche(t, b.enviar, false)
    expect([b.intentos.length, llamadas, p.desconectado]).toEqual([0, 1, 30])
    expect(parteDeFacturas('Empresa Inventada', p)).toBeNull()
    expect(parteDeFacturas('Empresa Inventada', { ...p, tanda: { ...p.tanda, pdfs: 30 } })!.asunto).toBe('Empresa Inventada: 30 facturas hechas y sin enviar')
  })
  it('si no se puede leer el botón, no sale ninguna y se dice', async () => {
    const t = muchas(3), b = buzon(t)
    const r = await rematarFacturasDeRecibos(baseFalsa(t).db, EMPRESA, { ...herramientas(), notas: { conectado: async () => { throw new Error('sin conexión') }, enviar: b.enviar } })
    expect(b.intentos).toEqual([])
    expect(r.fallos[0]).toContain('no ha salido ninguna: sin conexión')
  })
})

describe('25/12 · pedir la llamada siguiente', () => {
  const pedir = (respuestas: (number | Error)[]) => {
    let i = 0
    return vi.fn(async () => { const r = respuestas[i++]; if (r instanceof Error) throw r; return new Response('{}', { status: r }) })
  }
  const s = (f: ReturnType<typeof pedir>) => ({ url: 'https://ejemplo.invalid/f', headers: {}, cuerpo: {}, pedir: f as unknown as typeof fetch, esperar: async () => undefined })
  it('entra a la primera, o a la tercera; y si no entra, dice por qué', async () => {
    const una = pedir([200]); expect(await pedirSiguiente(s(una))).toBeNull(); expect(una).toHaveBeenCalledTimes(1)
    const tres = pedir([429, new Error('sin red'), 200]); expect(await pedirSiguiente(s(tres))).toBeNull(); expect(tres).toHaveBeenCalledTimes(3)
    expect(await pedirSiguiente(s(pedir([503, 503, 503])))).toBe('respuesta 503')
    const no = pedir([403]); expect(await pedirSiguiente(s(no))).toBe('respuesta 403'); expect(no).toHaveBeenCalledTimes(1)
  })
})
