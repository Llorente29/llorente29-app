// FD5 · «Contratado» y «Cobros y facturas»: las cifras de la ficha (Paga al mes, Próximo cobro, Debe) y lo que muestran estas
// secciones salen de los MISMOS datos inventados y tienen que coincidir (regla 31). Más: nada escribe (solo lectura), y cada
// nombre de tabla/columna entre comillas existe en las migraciones (regla 40). Datos inventados (T11).
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it, beforeAll } from 'vitest'
import { euros } from '@/modules/conta/lib/formato'
import { cobradoPorMes, diaCorto, resumenCobros, type DatosCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import {
  aCent, barrasPorMes, comoSeCobra, conceptosDe, cuotasDe, diasDeCargo, estadoCobros, facturasDe, facturasDelMes, fechaDeCegid, ibanTapado,
  lecturaAntigua, leidoEl, pieBarras, resumenContratado, sueltosDe, totalProximosCent,
} from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { cifrasRegistradas, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'

const datos: DatosCobros = {
  suscripciones: [
    { gc_id: 'SB1', nombre: 'Laboral', estado: 'active', al_mes: '19.99', inicio: '2024-02-04', proximo_cobro_fecha: '2027-01-04', proximo_cobro_importe: '19.99' },
    { gc_id: 'SB2', nombre: 'Contabilidad', estado: 'active', al_mes: 120.1, inicio: '2022-03-10', proximo_cobro_fecha: '2027-01-04', proximo_cobro_importe: 120.1 },
    { gc_id: 'SB3', nombre: 'Fiscal', estado: 'active', al_mes: 0.07, inicio: '2023-05-01', proximo_cobro_fecha: '2027-01-15', proximo_cobro_importe: 0.07 },
    { gc_id: 'SB4', nombre: 'Antigua', estado: 'cancelled', al_mes: 50, inicio: '2020-01-01', proximo_cobro_fecha: null, proximo_cobro_importe: null },
  ],
  lineas: [
    { servicio_id: 's1', suscripcion_gc_id: 'SB1', baja_el: null }, { servicio_id: 's2', suscripcion_gc_id: 'SB2', baja_el: null },
    { servicio_id: 's3', suscripcion_gc_id: 'SB3', baja_el: null }, { servicio_id: 's4', suscripcion_gc_id: 'SB4', baja_el: '2024-01-01' },
  ],
  servicios: new Map([['s1', 'Laboral'], ['s2', 'Contabilidad mensual'], ['s3', 'Fiscal'], ['s4', 'Antigua']]),
}
const cobro = (fecha: string, importe: string, tono: 'bien' | 'mal' | 'aviso') => ({ fecha, importe, estado: tono === 'mal' ? 'Devuelto' : 'Cobrado', tono, factura: { texto: 'F', facturaId: null } })
const modelo = (debeCent: number): ModeloFicha => ({
  fila: { debeCent, devueltos: debeCent > 0 ? [{ id: 'd1', fecha: '4 nov', importeCent: debeCent }] : [], empresa: 'Gestoría Ejemplo, S.L.', empresaId: 'e1' },
  cobros: [cobro('4 dic 2026', '140,16 €', 'bien'), cobro('4 nov 2026', '140,16 €', 'bien'), cobro('4 nov 2026', '12,50 €', 'mal'), cobro('4 ago 2026', '1.234,56 €', 'bien'), cobro('4 ago 2025', '99,00 €', 'bien')],
  servicios: [{ texto: 'Laboral', detalle: 'Precio de tarifa · 3 trabajadores × 6,66 €', importe: '19,99 €', lineaId: 'l1', servicioId: 's1', tieneNiveles: false, especial: false }],
  mandato: { texto: 'firmado', tono: 'bien' }, devoluciones12: 1, sueltos: [], recibo: [], pendientes: [], sinLinea: [], clienteDesde: null, mesRecibo: 'enero de 2027', totalRecibo: '140,16 €',
}) as unknown as ModeloFicha

function ctxDe(m: ModeloFicha): ContextoFicha {
  return { cobros: datos, resumen: resumenCobros(datos), paga: { data: m, isLoading: false }, ahora: new Date('2026-12-16T10:00:00Z') } as unknown as ContextoFicha
}

beforeAll(async () => { await import('@/modules/conta/crm/clientes/ficha/secciones/fichaNucleo') })

describe('Contratado: el Total de Cuotas es la cifra «Paga al mes»', () => {
  it('suma en céntimos, sin deriva de coma flotante, y solo las activas', () => {
    const c = cuotasDe(datos, modelo(0), [])
    expect(c.filas.map((f) => f.gcId).sort()).toEqual(['SB1', 'SB2', 'SB3'])
    expect(c.totalCent).toBe(1999 + 12010 + 7)
    const r = resumenCobros(datos)
    expect(c.totalCent).toBe(aCent(r.pagaAlMes))
    const cifra = cifrasRegistradas().find((x) => x.id === 'paga')!.leer(ctxDe(modelo(0)))!
    expect(cifra.valor).toBe(euros(c.totalCent / 100))
    expect(resumenContratado(datos)).toBe(`3 cuotas · ${euros(c.totalCent / 100)}/mes`)
  })
  it('la cuota nombra su servicio (la línea manda sobre el nombre de GoCardless) y su detalle viene de G04', () => {
    const c = cuotasDe(datos, modelo(0), [{ gcId: 'SB1', intervalo: 'monthly', cada: 1 }])
    const laboral = c.filas.find((f) => f.gcId === 'SB1')!
    expect(laboral.servicio).toBe('Laboral')
    expect(laboral.detalle).toBe('3 trabajadores × 6,66 €')
    expect(laboral.precio?.texto).toBe('Tarifa')
    expect(laboral.comoSeCobra).toBe('mensual · día 4')
    expect(c.filas.find((f) => f.gcId === 'SB2')!.servicio).toBe('Contabilidad mensual')
    expect(c.conTarifa).toBe(1)
  })
  it('«cómo se cobra» no se inventa', () => {
    expect(comoSeCobra(undefined, '2027-01-04')).toBeNull()
    expect(comoSeCobra({ gcId: 'x', intervalo: 'yearly', cada: 1 }, null)).toBe('anual')
    expect(comoSeCobra({ gcId: 'x', intervalo: 'monthly', cada: 3 }, '2027-01-04')).toBe('cada 3 meses · día 4')
    expect(comoSeCobra({ gcId: 'x', intervalo: 'raro', cada: 1 }, '2027-01-04')).toBeNull()
  })
  it('sin cuotas: nada que sumar y sin resumen inventado', () => {
    const vacio: DatosCobros = { suscripciones: [], lineas: [], servicios: new Map() }
    expect(cuotasDe(vacio, null, []).totalCent).toBe(0)
    expect(resumenContratado(vacio)).toBeNull()
  })
})

describe('Cobros: próximos cargos y Próximo cobro coinciden', () => {
  it('el primer día suma lo de la cifra y el total del mes lo contiene', () => {
    const r = resumenCobros(datos)
    const cifra = cifrasRegistradas().find((x) => x.id === 'proximo_cobro')!.leer(ctxDe(modelo(0)))!
    const primerDia = r.cargos.filter((c) => c.fecha === r.cargos[0].fecha).reduce((t, c) => t + aCent(c.importe), 0)
    expect(cifra.valor).toBe(`${diaCorto(r.cargos[0].fecha)} · ${euros(primerDia / 100)}`)
    const t = totalProximosCent(r.cargos)
    expect(t.mes).toBe('2027-01')
    expect(t.cent).toBe(1999 + 12010 + 7)
    expect(t.cent).toBeGreaterThanOrEqual(primerDia)
  })
  it('días de cargo: sin repetir y en orden', () => { expect(diasDeCargo(datos)).toEqual([4, 15]) })
})

describe('Cobros: el estado de la barra es la cifra «Debe»', () => {
  it('debe 120,00 € en rojo y la cifra dice lo mismo', () => {
    const m = modelo(12000)
    const e = estadoCobros(m)!
    expect(e).toMatchObject({ tono: 'mal', debeCent: 12000 })
    const cifra = cifrasRegistradas().find((x) => x.id === 'debe')!.leer(ctxDe(m))!
    expect(cifra.valor).toBe(euros(e.debeCent / 100))
    expect(e.texto).toBe(`debe ${euros(120)}`)
    expect(cifra.tono).toBe('mal')
  })
  it('al día en verde cuando no debe', () => {
    const e = estadoCobros(modelo(0))!
    expect(e).toMatchObject({ tono: 'bien', texto: 'al día' })
    expect(cifrasRegistradas().find((x) => x.id === 'debe')!.leer(ctxDe(modelo(0)))!.tono).toBeUndefined()
  })
  it('sin lectura de cobros no afirma nada', () => { expect(estadoCobros(null)).toBeNull() })
})

describe('Cobrado por mes', () => {
  const m = modelo(0)
  const barras = barrasPorMes(m, '2026-12-16')
  it('12 meses seguidos hasta el actual y los meses sin cobro a cero (un dato)', () => {
    expect(barras).toHaveLength(12)
    expect(barras[0].clave).toBe('2026-01')
    expect(barras[11].clave).toBe('2026-12')
    expect(barras.find((b) => b.clave === '2026-09')).toMatchObject({ cobradoCent: 0, devueltoCent: 0, recibos: 0 })
  })
  it('los importes son los de cobradoPorMes, en céntimos', () => {
    const hechos = cobradoPorMes(m.cobros, 240)
    for (const b of barras) {
      const h = hechos.find((x) => x.clave === b.clave)
      expect(b.cobradoCent).toBe(aCent(h?.cobrado ?? 0))
      expect(b.devueltoCent).toBe(aCent(h?.devuelto ?? 0))
    }
    expect(barras.find((b) => b.clave === '2026-08')!.cobradoCent).toBe(123456)
    expect(barras.find((b) => b.clave === '2026-11')).toMatchObject({ cobradoCent: 14016, devueltoCent: 1250, recibos: 2, devueltos: 1 })
  })
  it('lo de hace más de 12 meses no sale y el pie cuenta lo que se ve', () => {
    expect(barras.some((b) => b.clave === '2025-08')).toBe(false)
    expect(pieBarras(barras)).toBe('4 recibos · 1 devuelto')
  })
})

describe('Facturas', () => {
  const cegid = [
    { company_id: 'e1', ejercicio: 2026, serie: 'A', codigo: 10, fecha_cegid: 20261117, total: '53.76', lineas: [{ tituloConcepto: 'Cuota laboral' }, { texto: 'Cuota laboral' }, { texto: 'Alta' }], leido_at: '2026-12-09T23:30:00Z' },
    { company_id: 'e1', ejercicio: 2026, serie: 'A', codigo: 11, fecha_cegid: 20261204, total: 140.16, lineas: [], leido_at: '2026-12-09T23:30:00Z' },
    { company_id: 'e1', ejercicio: 2026, serie: 'A', codigo: 12, fecha_cegid: 0, total: null, lineas: 'raro', leido_at: '2026-12-09T23:30:00Z' },
  ]
  const sumied = [{ id: 'x1', number_text: 'F-2026-3', issue_date: '2026-11-20', total: '10.10', doc_type: 'rectificativa' }]
  const f = facturasDe(cegid, sumied)
  it('la fecha de Cegid es AAAAMMDD y lo raro queda sin fecha, no inventada', () => {
    expect(fechaDeCegid(20261117)).toBe('2026-11-17')
    expect(fechaDeCegid(0)).toBeNull()
    expect(fechaDeCegid(null)).toBeNull()
    expect(f.map((x) => x.numero)).toEqual(['2026/A/11', 'F-2026-3', '2026/A/10', '2026/A/12'])
    expect(f[3]).toMatchObject({ fecha: null, mes: null, totalCent: 0 })
  })
  it('conceptos sin repetir; totales en céntimos', () => {
    expect(conceptosDe(cegid[0].lineas)).toBe('Cuota laboral · Alta')
    expect(conceptosDe('raro')).toBeNull()
    expect(f.find((x) => x.numero === '2026/A/10')!.totalCent).toBe(5376)
  })
  it('pulsar un mes filtra y quitarlo las devuelve todas: un filtro ordena, nunca esconde sin salida', () => {
    expect(facturasDelMes(f, '2026-11').map((x) => x.numero)).toEqual(['F-2026-3', '2026/A/10'])
    expect(facturasDelMes(f, null)).toHaveLength(4)
  })
  it('hora de Madrid: lo leído a las 23:30 UTC del 9 es del 10', () => {
    expect(leidoEl('2026-12-09T23:30:00Z')).toBe('10/12')
    expect(leidoEl(null)).toBeNull()
  })
  it('Cegid sin leer más de 48 h avisa; reciente, no', () => {
    expect(lecturaAntigua('2026-12-09T23:30:00Z', new Date('2026-12-13T10:00:00Z'))).toBe('leído hace 3 días')
    expect(lecturaAntigua('2026-12-15T09:00:00Z', new Date('2026-12-16T10:00:00Z'))).toBeNull()
  })
})

describe('Trabajos sueltos y banco', () => {
  it('solo los del año, el más reciente primero, en céntimos', () => {
    const s = sueltosDe([
      { id: 'a', servicio_id: 's9', detalle: null, importe_propio: '45.5', desde: '2026-03-01' },
      { id: 'b', servicio_id: null, detalle: 'Alta de autónomo', importe_propio: 60, desde: '2026-10-01' },
      { id: 'c', servicio_id: null, detalle: 'Del año pasado', importe_propio: 10, desde: '2025-12-01' },
    ], new Map([['s9', 'Declaración']]), 2026)
    expect(s.map((x) => [x.trabajo, x.importeCent])).toEqual([['Alta de autónomo', 6000], ['Declaración', 4550]])
  })
  it('el IBAN nunca sale entero', () => {
    expect(ibanTapado('es', '4821')).toBe('ES •••• 4821')
    expect(ibanTapado(null, '12 34 56 78')).toBe('IBAN •••• 5678')
    expect(ibanTapado('ES', null)).toBeNull()
  })
})

// ── Solo lectura y regla 40 ───────────────────────────────────────────────────────────────────────────────────────────────
const leer = (r: string) => readFileSync(new URL(`../../../../../${r}`, import.meta.url), 'utf8')
const FICHA = 'src/modules/conta/crm/clientes/ficha'

describe('FD5 es solo lectura', () => {
  for (const f of [`${FICHA}/secciones/SeccionContratado.tsx`, `${FICHA}/secciones/SeccionCobros.tsx`, `${FICHA}/datosCobrosFicha.ts`, `${FICHA}/modeloContratado.ts`]) {
    it(`${f.split('/').pop()}: ni escribe ni llama funciones`, () => {
      const t = leer(f)
      expect(t).not.toMatch(/\.(insert|update|upsert|delete)\(|\.rpc\(|\brpc\(|functions\.invoke|fetch\(/)
    })
  }
  it('ningún botón de cobro, alta, enlace de pago ni cambio de forma', () => {
    for (const f of [`${FICHA}/secciones/SeccionContratado.tsx`, `${FICHA}/secciones/SeccionCobros.tsx`]) {
      expect(leer(f)).not.toMatch(/<(button|Link)[^>]*>[^<]*(＋|Servicio|Cobro suelto|Enviar enlace|Cambiar forma|Cobrar)/)
    }
  })
})

describe('regla 40: cada tabla y columna entre comillas existe en las migraciones', () => {
  const dir = new URL('../../../../../supabase/migrations/', import.meta.url)
  const sql = readdirSync(dir).filter((x) => x.endsWith('.sql')).map((x) => readFileSync(new URL(x, dir), 'utf8')).join('\n').toLowerCase()
  const cuerpo = (t: string) => {
    const i = sql.indexOf(`create table if not exists public.${t} (`)
    const base = i >= 0 ? sql.slice(i, sql.indexOf('\n);', i)) : ''
    const alters = [...sql.matchAll(new RegExp(`alter table public\\.${t} add column if not exists (\\w+)`, 'g'))].map((x) => x[1]).join(' ')
    return { existe: i >= 0, texto: `${base} ${alters}` }
  }
  const usado = leer(`${FICHA}/datosCobrosFicha.ts`)
  const consultas = [...usado.matchAll(/tabla\('(\w+)'\)\.select\('([^']+)'\)/g)]
  it('encuentra las siete lecturas', () => { expect(consultas.map((c) => c[1]).sort()).toEqual(['conta_cegid_factura', 'conta_cobro_cliente', 'conta_gc_mandato', 'conta_gc_suscripcion', 'conta_linea', 'conta_servicio', 'customer_invoice']) })
  for (const [, t, cols] of consultas) {
    it(`${t}: ${cols}`, () => {
      const { existe, texto } = cuerpo(t)
      expect(existe).toBe(true)
      for (const c of cols.split(',').map((x) => x.trim())) expect(texto, `${t}.${c}`).toMatch(new RegExp(`(^|\\s)${c}(\\s|$)`))
    })
  }
})
