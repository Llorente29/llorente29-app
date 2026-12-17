// NC1 · El modelo de los paneles de la nota de cargo de la ficha: preparada, sin preparar (estimada), sin cuota, sin
// precio, suscripción antigua viva y devuelta. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { vistaPrevia, fiscalDeLosAjustes } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import {
  avisosDelCobro, cifraPaga, cifraProximo, fechaDelDia, mesDelProximoCobro, proximoCobro, suscripcionesGuardadas, ultimaFactura, ultimaNota,
  type NotaGuardada, type SuscripcionViva,
} from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'
import { E, MES, P, anteriores, pantalla, suscripciones } from './comun'

const FISCAL = fiscalDeLosAjustes({ precios_con_iva: true, iva_pct: 21, retencion_pct: 0 })
const sueltos = new Set(['n4'])
const previaDe = (party: string, subs = suscripciones().get('') ?? []) => vistaPrevia(pantalla(), E, party, MES, anteriores().get(party) ?? null, subs, FISCAL)
const entrada = { hoy: '2026-12-17', empresaId: E, mes: MES, diaCargo: 4, avisoEl: '2027-01-02', sueltos }

const guardada = (o: Partial<NotaGuardada> = {}): NotaGuardada => ({
  company_id: E, mes: MES, numero: 'NC-2027-00012', estado: 'enviado', total_cent: 20570, cobrar_cent: 20570, anterior_cent: 9680, anterior_de_gocardless: false,
  lineas: [
    { asignacionId: 'linea:n1', servicioId: 'gestoria', texto: 'Gestoría mensual', importeCent: 9680, cuenta: '96,80 €', trabajadores: null },
    { asignacionId: 'linea:n2', servicioId: 'laboral', texto: 'Gestión laboral · 2 trabajadores', importeCent: 4840, cuenta: '2 × 24,20 €',
      trabajadores: [{ nombre: 'Persona Prueba Dos', altaEl: '2027-01-12' }, { nombre: 'Persona Prueba Uno', altaEl: null }] },
    { asignacionId: 'linea:n4', servicioId: null, texto: 'Renta de prueba', importeCent: 6050, cuenta: '60,50 €', trabajadores: null },
  ],
  factura: { baseCent: 17000, ivaCent: 3570, retencionCent: 0, totalCent: 20570 },
  cambios: [{ tipo: 'alta', asignacionId: 'linea:n2', texto: '+1 trabajador: Persona Prueba Dos, alta el 12 de enero. Se cobra el mes entero.' }],
  pide_clic: 'Sube un 112 %', parado: [], cargo_el: '2027-01-04', motivo_devolucion: null, invoice_id: null, gc_cobro_id: null, preparado_at: '2026-12-30T10:00:00Z', emitida_at: null, ...o,
})
const viva = (o: Partial<SuscripcionViva> = {}): SuscripcionViva => ({ gc_id: 'SB_PRUEBA', nombre: 'Cuota antigua de prueba', importe: '24.20', intervalo: 'monthly', cada: 1, estado: 'active', inicio: '2025-03-04', proximo_cobro_fecha: '2027-01-04', ...o })

describe('NC1 · el mes del próximo cobro', () => {
  it('este mes si su día de cargo no ha pasado; si no, el siguiente', () => {
    expect(mesDelProximoCobro('2026-12-17', 4)).toBe('2027-01')
    expect(mesDelProximoCobro('2026-12-04', 4)).toBe('2026-12')
    expect(mesDelProximoCobro('2027-01-03', 4)).toBe('2027-01')
    expect(fechaDelDia('2027-02', 31)).toBe('2027-02-28')
  })
})

describe('NC1 · (a) nota preparada: se lee de conta_recibo', () => {
  it('líneas con su origen, base, IVA, total, estado, número, día de cargo y cambios con su porqué', () => {
    const p = proximoCobro({ ...entrada, guardada: guardada(), previa: null })
    if (!p.hay) throw new Error('debía haber nota')
    const n = p.nota
    expect([n.modo, n.estado?.texto, n.numero, n.cargo.texto]).toEqual(['preparada', 'Enviado', 'NC-2027-00012', '4 de enero'])
    expect(n.lineas.map((l) => [l.texto, l.origen, l.importe])).toEqual([
      ['Gestoría mensual', 'cuota', '96,80 €'], ['Gestión laboral', 'laboral', '48,40 €'], ['Renta de prueba', 'suelto', '60,50 €']])
    expect(n.lineas[1].trabajadores).toEqual([{ nombre: 'Persona Prueba Dos', alta: '12 de enero' }, { nombre: 'Persona Prueba Uno', alta: null }])
    expect(n.cifras).toEqual({ base: '170,00 €', iva: '35,70 €', retencion: null, total: '205,70 €', totalCent: 20570 })
    expect([n.pideClic?.texto, n.anterior, n.cambios[0].texto]).toEqual(['Sube un 112 % frente a diciembre', 'Diciembre, suma de las líneas: 96,80 €', '+1 trabajador: Persona Prueba Dos, alta el 12 de enero. Se cobra el mes entero.'])
    expect(cifraProximo(p)).toEqual({ valor: '4 ene · 205,70 €', sub: 'Enviado · NC-2027-00012' })
  })
  it('manda la guardada aunque haya vista previa', () => {
    const p = proximoCobro({ ...entrada, guardada: guardada({ estado: 'preparado', numero: null }), previa: previaDe(P.normal) })
    expect(p.hay && [p.nota.modo, p.nota.marca]).toEqual(['preparada', 'Preparada · aún sin número'])
  })
})

describe('NC1 · (b) sin preparar: la vista previa, bien marcada', () => {
  it('estimada con el núcleo del servidor, sin estado ni número y con cuándo se prepara', () => {
    const p = proximoCobro({ ...entrada, guardada: undefined, previa: previaDe(P.normal) })
    if (!p.hay) throw new Error('debía haber nota')
    expect([p.nota.modo, p.nota.estado, p.nota.numero]).toEqual(['estimada', null, null])
    expect(p.nota.marca).toBe('Estimada · aún no preparada · se prepara antes del 2 de enero')
    expect(p.nota.cifras?.total).toBe('205,70 €')
    expect(p.nota.lineas.map((l) => l.origen)).toEqual(['cuota', 'laboral', 'suelto'])
    expect(p.nota.cambios.map((c) => c.tipo)).toEqual(['alta', 'linea_nueva'])
    expect(cifraProximo(p)).toEqual({ valor: '4 ene · 205,70 €', sub: 'Estimada · enero de 2027' })
  })
  it('sin cuota: ni un 0 ni un hueco, el porqué del núcleo', () => {
    const p = proximoCobro({ ...entrada, guardada: undefined, previa: previaDe(P.sinCuota) })
    expect(p.hay).toBe(false)
    if (p.hay) return
    expect([p.titulo, p.porque]).toEqual(['Sin cuota', 'No tiene nada que cobrar en enero de 2027.'])
    expect(cifraProximo(p)).toEqual({ valor: 'Sin cuota', sub: 'No tiene nada que cobrar en enero de 2027.', vacio: true })
  })
  it('de baja: lo dice', () => {
    const p = proximoCobro({ ...entrada, guardada: undefined, previa: previaDe(P.baja) })
    expect(!p.hay && [p.titulo, p.porque]).toEqual(['De baja', 'No se le cobra: el día 1 está de baja.'])
  })
  it('sin precio: la línea dice «Sin precio», no hay total y no se cobra a cero', () => {
    const p = proximoCobro({ ...entrada, guardada: undefined, previa: previaDe(P.sinPrecio) })
    if (!p.hay) throw new Error('debía haber nota')
    const l = p.nota.lineas.find((x) => x.sinPrecio)!
    expect([l.texto, l.importe]).toEqual(['Asesoría de prueba', 'Sin precio'])
    expect(p.nota.cifras).toBeNull()
    expect(p.nota.parado[0]).toBe('Sin precio, no se cobra a cero')
    expect(p.nota.parado[1]).toBe('Una línea sin precio: Asesoría de prueba')
    expect(cifraProximo(p)).toEqual({ valor: '4 ene · Parada', sub: 'Estimada · enero de 2027', tono: 'mal' })
  })
})

describe('NC1 · cada cifra en su medida (total_cent, cobrar_cent, anterior_cent)', () => {
  // Tarifa sin IVA con retención: la suma de las líneas (total_cent) NO es lo que se cobra (cobrar_cent).
  //   diciembre: líneas 80,00 € → base 80,00 + IVA 16,80 − retención 12,00 = 84,80 € cobrados
  //   enero:     líneas 110,00 € → base 110,00 + IVA 23,10 − retención 16,50 = 116,60 € a cobrar
  const dic = guardada({ mes: '2026-12', numero: 'NC-2026-00044', estado: 'cobrado', total_cent: 8000, cobrar_cent: 8480,
    factura: { baseCent: 8000, ivaCent: 1680, retencionCent: 1200, totalCent: 8480 } })
  const ene = guardada({ total_cent: 11000, cobrar_cent: 11660, anterior_cent: 8000, pide_clic: 'Sube un 38 %',
    factura: { baseCent: 11000, ivaCent: 2310, retencionCent: 1650, totalCent: 11660 } })
  it('el número grande y el mes anterior, los dos en lo que se cobra; el %, sobre las líneas y con sus dos cifras', () => {
    const p = proximoCobro({ ...entrada, guardada: ene, anteriorNota: dic, previa: null })
    if (!p.hay) throw new Error('debía haber nota')
    expect(p.nota.cifras).toEqual({ base: '110,00 €', iva: '23,10 €', retencion: '−16,50 €', total: '116,60 €', totalCent: 11660 })
    expect(p.nota.anterior).toBe('Nota de diciembre: 84,80 €')
    expect(p.nota.pideClic).toEqual({ texto: 'Sube un 38 % frente a diciembre', detalle: 'Calculado sobre la suma de las líneas: 80,00 € en diciembre y 110,00 € en enero.' })
    // «Paga al mes» es la misma medida que «Nota de diciembre» del panel.
    expect(cifraPaga([dic], []).valor).toBe('84,80 €')
  })
  it('sin nota el mes anterior, lo que cobraba GoCardless (también lo que se cobra)', () => {
    const p = proximoCobro({ ...entrada, guardada: guardada({ anterior_cent: 5000, anterior_de_gocardless: true, pide_clic: 'Sube un 311 %' }), previa: null })
    expect(p.hay && [p.nota.anterior, p.nota.pideClic?.texto]).toEqual(['GoCardless le cobraba 50,00 €', 'Sube un 311 % frente a GoCardless'])
  })
})

describe('NC1 · avisos', () => {
  it('suscripción antigua viva y riesgo de doble cobro con la nota del mismo mes', () => {
    const p = proximoCobro({ ...entrada, guardada: guardada(), previa: null })
    const a = avisosDelCobro([viva()], p, [])
    expect(a.map((x) => [x.id, x.tono, x.titulo])).toEqual([
      ['suscripcion', 'ambar', 'Sigue en una suscripción antigua de GoCardless'],
      ['doble', 'rojo', 'Riesgo de doble cobro en enero de 2027']])
    expect(a[1].texto).toBe('GoCardless cobrará 24,20 € con la suscripción antigua y la nota de cargo 205,70 €. Hay que pausar la suscripción antes del 4 de enero.')
  })
  it('la anual que no cobra ese mes avisa de la suscripción pero no de doble cobro', () => {
    const p = proximoCobro({ ...entrada, guardada: guardada(), previa: null })
    const a = avisosDelCobro([viva({ intervalo: 'yearly', proximo_cobro_fecha: '2027-06-04' })], p, [])
    expect(a.map((x) => x.id)).toEqual(['suscripcion'])
  })
  it('la vista previa de un cliente que paga por suscripción se compara con GoCardless', () => {
    const subs = suscripcionesGuardadas([viva({ importe: 50 })])
    const v = vistaPrevia(pantalla(), E, P.gc, MES, null, subs, FISCAL)
    expect(v.hay && v.recibo.cambios.map((c) => c.texto)).toEqual(['GoCardless le cobraba 50,00 € al mes y Sumied calcula 96,80 €.'])
    const p = proximoCobro({ ...entrada, guardada: undefined, previa: v })
    expect(p.hay && p.nota.anterior).toBe('GoCardless le cobraba 50,00 €')
  })
  it('devuelta y sin cobrar: sale con lo que queda pendiente', () => {
    const notas = [guardada({ mes: '2026-11', numero: 'NC-2026-00031', estado: 'devuelto', motivo_devolucion: 'sin fondos (prueba)', total_cent: 9680, cobrar_cent: 9680, gc_cobro_id: 'PM_PRUEBA_1' }), guardada({ mes: '2026-12', estado: 'cobrado' })]
    expect(avisosDelCobro([], null, notas)).toEqual([{ id: 'devueltas', tono: 'rojo', titulo: 'Devuelta y sin cobrar: 96,80 €',
      texto: 'Nota de noviembre de 2026 (NC-2026-00031), 96,80 €, sin fondos (prueba). No se ha vuelto a pasar ni se ha cobrado por otra vía.' }])
  })
  it('devuelta y luego cobrada: no avisa (vuelta a pasar, o cobrada por otra vía)', () => {
    // Vuelta a pasar: la nota deja de estar devuelta (su estado es el del cobro nuevo).
    expect(avisosDelCobro([], null, [guardada({ mes: '2026-11', estado: 'cobrado', motivo_devolucion: 'sin fondos (prueba)' })])).toEqual([])
    // Cobrada por otra vía (transferencia o efectivo): conta_gc_cobro_otra_via con su cobro.
    const devuelta = guardada({ mes: '2026-11', estado: 'devuelto', gc_cobro_id: 'PM_PRUEBA_1' })
    expect(avisosDelCobro([], null, [devuelta], new Set([`${E}|PM_PRUEBA_1`]))).toEqual([])
    expect(avisosDelCobro([], null, [devuelta], new Set([`${E}|PM_OTRO`])).map((a) => a.titulo)).toEqual(['Devuelta y sin cobrar: 205,70 €'])
  })
})

describe('NC1 · Paga al mes y la última factura', () => {
  it('el total de la última nota de cargo (con número, no cancelada), no la suscripción de un trabajador', () => {
    const notas = [guardada({ mes: '2027-01', numero: null, estado: 'preparado' }), guardada({ mes: '2026-12', numero: 'NC-2026-00007', cobrar_cent: 14520 }), guardada({ mes: '2026-11', estado: 'cancelado' })]
    expect(ultimaNota(notas)?.mes).toBe('2026-12')
    expect(cifraPaga(notas, [viva()])).toEqual({ valor: '145,20 €', tono: 'bien', sub: 'Nota de diciembre de 2026 · NC-2026-00007' })
  })
  it('sin nota: lo dice, y si sigue en GoCardless, también', () => {
    expect(cifraPaga([], [viva()])).toEqual({ valor: 'Sin nota de cargo', sub: 'Suscripción antigua de GoCardless: 24,20 €', vacio: true })
    expect(cifraPaga([], [])).toEqual({ valor: 'Sin nota de cargo', sub: '', vacio: true })
  })
  it('la última factura: la de Sumied más reciente, con el estado de su nota y su enlace; si no hay, la de Cegid', () => {
    const facturas = [
      { clave: 'c-x-2026-A-12', origen: 'Cegid' as const, numero: '2026/A/12', fecha: '2026-12-10', conceptos: 'Cuota de prueba', totalCent: 9680 },
      { clave: 's-f1', origen: 'Sumied' as const, numero: 'S-2026-0001', fecha: '2026-11-05', conceptos: null, totalCent: 14520 },
    ]
    const f = ultimaFactura(facturas, [guardada({ estado: 'facturado', invoice_id: 'f1' })], [])
    expect(f && [f.origen, f.numero, f.fechaTexto, f.importe, f.cobro?.texto, f.facturaId]).toEqual(['Sumied', 'S-2026-0001', '5 de noviembre de 2026', '145,20 €', 'Facturado', 'f1'])
    const c = ultimaFactura(facturas.slice(0, 1), [], [{ factura: '2026/A/12', estado: 'Cobrado', tono: 'bien' }])
    expect(c && [c.origen, c.cobro, c.facturaId]).toEqual(['Cegid', { texto: 'Cobrado', tono: 'bien' }, null])
    expect(ultimaFactura([], [], [])).toBeNull()
  })
})
