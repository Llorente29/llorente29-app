// La ventana de cobros de la ficha: el «antes y después» de cada cambio y los próximos recibos, con el núcleo del servidor (regla 31).
// Todo inventado y que se ve inventado (T11).
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { antesYDespues, conElCambio, proximosRecibos, reciboDelMes, type DeQuien } from '@/modules/conta/crm/clientes/ficha/cobrar/antesDespues'
import AntesYDespues from '@/modules/conta/crm/clientes/ficha/cobrar/AntesYDespues'
import { opcionesDeAlta } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
import { fiscalDeLosAjustes, vistaPrevia } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import { catalogoYAsignaciones } from '../../../../../supabase/functions/_shared/cobro/datos'
import { delCliente } from '@/modules/conta/notificaciones/ficha/modelo'
import type { Notificacion } from '@/modules/conta/notificaciones/modelo'
import { E, MES, P, pantalla } from './notaDeCargo/comun'

const conIva = fiscalDeLosAjustes({ precios_con_iva: true, iva_pct: 21, retencion_pct: 0 })
const sinIva = fiscalDeLosAjustes({ precios_con_iva: false, iva_pct: 21, retencion_pct: 0 })
const de = (partyId: string, o: Partial<DeQuien> = {}): DeQuien => ({ pantalla: pantalla(), empresa: E, partyId, fiscal: conIva, cobraGoCardless: false, soloGoCardless: false, ...o })
const fila = (c: ReturnType<typeof antesYDespues>, texto: string) => c.filas.find((f) => f.texto.startsWith(texto))!

describe('el recibo de la ventana es el mismo que el de la nota de cargo', () => {
  for (const [nombre, fiscal] of [['con IVA', conIva], ['sin IVA', sinIva]] as const) {
    it(`precios ${nombre}`, () => {
      for (const party of [P.normal, P.nuevo]) {
        const v = vistaPrevia(pantalla(), E, party, MES, null, [], fiscal)
        if (!v.hay) throw new Error(v.porque)
        const r = reciboDelMes(de(party, { fiscal }), MES)
        expect(r.lineas.map((l) => [l.texto, l.cent])).toEqual(v.recibo.lineas.map((l) => [l.texto, l.importeCent]))
        expect(r.cifras?.totalCent).toBe(v.recibo.cobrar_cent)
        expect(r.cifras?.baseCent).toBe(v.recibo.factura?.baseCent)
      }
    })
  }
  it('sin precio: hay líneas, no hay total, y se dice cuál', () => {
    const r = reciboDelMes(de(P.sinPrecio), MES)
    expect(r.cifras).toBeNull()
    expect(r.porque).toContain('Asesoría de prueba')
  })
})

describe('cambiar un precio', () => {
  it('en la propia cuota, un solo mes: cambia ese mes y al siguiente vuelve al suyo', () => {
    const c = { tipo: 'precio_cuota', linea: 'n1', desde: MES, hasta: MES, cent: 6050 } as const
    const enero = antesYDespues(de(P.normal), c, MES)
    expect([fila(enero, 'Gestoría').antes, fila(enero, 'Gestoría').despues]).toEqual([9680, 6050])
    expect(enero.filas.filter((f) => f.cambia)).toHaveLength(1)
    expect(enero.difCent).toBe(-3630)
    expect(antesYDespues(de(P.normal), c, '2027-02').difCent).toBe(0)
  })
  it('el precio de este cliente, desde un mes: solo para él, y lo de antes no cambia', () => {
    const c = { tipo: 'precio_cliente', objeto: { servicio: 'gestoria' }, forma: 'fijo', periodo: 'mes', desde: '2027-02', cent: 12100 } as const
    expect(antesYDespues(de(P.normal), c, MES).difCent).toBe(0)
    expect(antesYDespues(de(P.normal), c, '2027-02').difCent).toBe(2420)
    const p = conElCambio(pantalla(), E, P.normal, c)
    expect(reciboDelMes(de(P.nuevo, { pantalla: p }), '2027-02').cifras?.totalCent).toBe(9680)
  })
  it('por trabajador: cuenta los que tiene ese mes', () => {
    const c = antesYDespues(de(P.normal), { tipo: 'precio_cliente', objeto: { servicio: 'laboral' }, forma: 'por_trabajador', periodo: null, desde: MES, cent: 3000 }, MES)
    expect([fila(c, 'Gestión laboral').antes, fila(c, 'Gestión laboral').despues]).toEqual([4840, 6000])
  })
  it('sobre un precio puesto por meses: el nuevo hace hueco y lo que queda sigue valiendo', () => {
    const p = pantalla()
    p.asignaciones = p.asignaciones.map((a) => (a.id === 'linea:n1' ? { ...a, precios_mes: [{ id: 'm1', desde: '2027-01-01', hasta: '2027-03-01', importe: 50, motivo: 'Prueba' }] } : a))
    const c = { tipo: 'precio_cuota', linea: 'n1', desde: '2027-02', hasta: '2027-02', cent: 7000 } as const
    const q = de(P.normal, { pantalla: conElCambio(p, E, P.normal, c) })
    const gestoria = (m: string) => reciboDelMes(q, m).lineas.find((l) => l.texto.startsWith('Gestoría'))?.cent
    expect(['2027-01', '2027-02', '2027-03', '2027-04'].map(gestoria)).toEqual([5000, 7000, 5000, 9680])
  })
})

describe('añadir y quitar', () => {
  it('un concepto que no existe, con su precio, solo a este cliente', () => {
    const c = antesYDespues(de(P.normal, { fiscal: sinIva }), { tipo: 'alta', objeto: {}, nombre: 'Control de tesorería', desde: MES, cent: 4000 }, MES)
    expect([fila(c, 'Control').antes, fila(c, 'Control').despues]).toEqual([null, 4000])
    expect(c.difCent).toBe(4840)
  })
  it('un trabajador más: la misma línea, con uno más', () => {
    const c = antesYDespues(de(P.normal), { tipo: 'alta', objeto: { servicio: 'laboral' }, trabajador: 'Persona Prueba Tres', desde: MES, cent: null }, MES)
    expect(c.difCent).toBe(2420)
    expect(c.filas.filter((f) => f.cambia)).toHaveLength(1)
  })
  it('quitar lo único que tiene: pasa a no pagar nada, y se dice', () => {
    const c = antesYDespues(de(P.nuevo), { tipo: 'baja', linea: 'v1', desde: '2027-02' }, '2027-02')
    expect(c.difCent).toBe(-9680)
    const html = renderToStaticMarkup(createElement(AntesYDespues, { c }))
    expect(html).toContain('96,80 € menos')
    expect(html).toContain('0,00 €')
  })
  it('no toca las filas de la pantalla, que se comparten con el resto de la ficha', () => {
    const p = pantalla(), antes = JSON.stringify(p)
    conElCambio(p, E, P.normal, { tipo: 'alta', objeto: { servicio: 'asesoria' }, desde: MES, cent: 100 })
    conElCambio(p, E, P.normal, { tipo: 'baja', linea: 'n1', desde: '2027-02' })
    conElCambio(p, E, P.normal, { tipo: 'precio_cuota', linea: 'n1', desde: MES, hasta: null, cent: 100 })
    expect(JSON.stringify(p)).toBe(antes)
  })
  it('las opciones: con su precio, y lo que aún no lo tiene deja ponérselo', () => {
    const p = pantalla(), o = opcionesDeAlta(p, catalogoYAsignaciones(p).catalogo.precios, E, P.nuevo, MES)
    const x = (id: string) => o.find((y) => y.id === `s:${id}`)!
    expect(x('gestoria')).toMatchObject({ cent: 9680, fijoAlMes: true, porTrabajador: false, precio: '96,80 € al mes' })
    expect(x('laboral')).toMatchObject({ porTrabajador: true, fijoAlMes: false, conPrecio: true })
    expect(x('asesoria')).toMatchObject({ cent: null, fijoAlMes: true, conPrecio: false })
  })
})

describe('los próximos recibos', () => {
  it('tres meses: el cobro puntual de enero sale en enero y no después', () => {
    const d = proximosRecibos(de(P.normal), MES)
    expect(d.recibos.map((r) => r.mes)).toEqual(['2027-01', '2027-02', '2027-03'])
    const renta = d.conceptos.find((c) => c.texto === 'Renta de prueba')!
    expect(d.recibos.map((r) => r.lineas.find((l) => l.clave === renta.clave)?.cent ?? null)).toEqual([6050, null, null])
    expect(d.recibos.map((r) => r.cifras?.totalCent)).toEqual([20570, 14520, 14520])
  })
})

describe('las notificaciones del cliente', () => {
  const n = (id: string, party: string | null, estado: Notificacion['estado'], o: Partial<Notificacion> = {}) =>
    ({ id, party_id: party, estado, puesta_at: '2026-12-20T09:00:00Z', abrir_hasta: '2026-12-30T09:00:00Z', plazo_hasta: null, ...o }) as Notificacion
  it('solo las suyas, y ninguna se pierde', () => {
    const d = delCliente([n('a', P.normal, 'sin_abrir'), n('b', P.gc, 'sin_abrir'), n('c', null, 'abierta'), n('d', P.normal, 'archivada'), n('e', P.normal, 'contestada')], P.normal)
    expect([d.pendientes.map((x) => x.id), d.cerradas.map((x) => x.id).sort()]).toEqual([['a'], ['d', 'e']])
  })
})

describe('donde cobra GoCardless, la ventana no promete un recibo', () => {
  const compara = (q: DeQuien) => antesYDespues(q, { tipo: 'precio_cuota', linea: 'n1', desde: MES, hasta: null, cent: 100 }, MES)
  it('dice que es la cuota apuntada en Sumied y que el cargo no cambia', () => {
    const c = compara(de(P.normal))
    const gc = renderToStaticMarkup(<AntesYDespues c={c} soloGoCardless />), sumied = renderToStaticMarkup(<AntesYDespues c={c} soloGoCardless={false} />)
    expect(gc).toContain('Su cuota en Sumied, enero de 2027')
    expect(gc).toContain('Lo que le cobra GoCardless no cambia.')
    expect(gc).not.toContain('Ese mes paga')
    expect(sumied).toContain('Su recibo de enero de 2027')
    expect(sumied).toContain('Ese mes paga')
  })
})
