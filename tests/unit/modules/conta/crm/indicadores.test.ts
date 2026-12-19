// tests/unit/modules/conta/crm/indicadores.test.ts
// IND0 · El modelo de la pantalla de indicadores: sin historia no hay cero, cada semáforo con su umbral, el puente y
// lo que llega después. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  AVISO_PRUEBAS, LLEGAN_DESPUES, PEGA_CUOTA, SIN_SERIE, origenCuota, sinFichaC5, avisos, cifrasConDato, diaMes, conSigno, filasDelPuente, leerCoste, mesAnterior, mesDelAnioAnterior, mesDelAnioAnteriorLargo, miles, moverMes,
  nombreMes, tarjetas, type Indicadores,
} from '@/modules/conta/crm/indicadores/modelo'
import { entradasDelMenu } from '@/modules/conta/crm/piel/navegacion'
import { PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'

const vacio = (): Indicadores => ({
  mes: '2026-11-01', calculado_at: '2026-12-19T12:00:00Z', meses_de_historia: 0, historia_desde: null,
  serie: Array.from({ length: 13 }, (_, i) => ({ mes: moverMes('2026-11-01', i - 12), c1: null, c3: null, c5: null, k2: null })),
  c1: { valor: null, clientes: 0, anterior: null, anio_anterior: null, crec_anual_pct: null, puente: null, estado: null, umbral: 'u-c1' },
  c3: { valor: null, detalle: null, anterior: null, anio_anterior: null, falta: 'Hace falta la cuota de hace 12 meses', umbral: 'u-c3' },
  c5: { valor: null, pct_ingresos: null, meses: 0, anterior: null, anio_anterior: null, falta: 'Hacen falta 12 meses de DiezREC (hay 0)', umbral: 'u-c5' },
  r0: { ingresos: null, coste: null, margen: null, pct: null, objetivo: 25, estado: null, falta: 'Hacen falta 12 meses', umbral: 'u-r0' },
  r2: { valor: null, clientes: null, eur_mes: null, pct: null, variante: '24 meses', falta: 'Hacen falta 24 meses de DiezREC (hay 0)', umbral: 'u-r2' },
  s1: { mes: '2026-12-01', vencen: 0, en_plazo: 0, fuera_de_plazo: 0, sin_justificante: 0, vencidas_sin_presentar: 0, por_venir: 0, desde: null, umbral: 'u-s1' },
  k2: { valor: null, detalle: null, anterior: null, anio_anterior: null, falta: 'Sin cobros de GoCardless en el mes', umbral: 'u-k2' },
  avisos: {
    concentracion: { umbral: 'Un cliente > 5 %' },
    deuda_60: { mas_60_cent: 0, mas_60_clientes: 0, viva_cent: 0, salta: false, umbral: 'Cualquier importe' },
    dias_cobro: { dias: null, salta: null, umbral: 'Más de 20 días' },
  },
})

describe('IND0 · fechas y números', () => {
  it('nombra los meses como la maqueta', () => {
    expect(nombreMes('2026-11-01')).toBe('Noviembre 2026')
    expect(mesAnterior('2026-11-01')).toBe('octubre')
    expect(mesAnterior('2026-01-01')).toBe('diciembre')
    expect(mesDelAnioAnterior('2026-11-01')).toBe('nov-25')
    expect(mesDelAnioAnteriorLargo('2026-11-01')).toBe('noviembre de 2025')
    expect(moverMes('2026-01-01', -1)).toBe('2025-12-01')
    expect(moverMes('2026-11-01', -12)).toBe('2025-11-01')
  })
  it('escribe miles con punto también en cuatro cifras, y el menos tipográfico', () => {
    expect(miles(48920)).toBe('48.920')
    expect(miles(1240)).toBe('1.240')
    expect(conSigno(875)).toBe('+875 €')
    expect(conSigno(-95)).toBe('−95 €')
    expect(conSigno(-0.3, 'pp')).toBe('−0,3 pp')
  })
})

describe('IND0 · sin historia, nunca un cero', () => {
  it('cada tarjeta sin dato dice lo que le falta y no tiene semáforo', () => {
    const ts = tarjetas(vacio())
    expect(ts.map((t) => t.id)).toEqual(['C3', 'C5', 'R0', 'R2', 'S1', 'K2'])
    for (const t of ts) {
      expect(t.valor).toBeNull()
      expect(t.estado).toBeNull()
      expect(t.falta).toBeTruthy()
      expect(t.umbral).toMatch(/^u-/)
      expect(t.serie).toBeNull()
    }
    const a = avisos(vacio())
    expect(a.find((x) => x.id === 'concentracion')?.texto).toContain(SIN_SERIE)
    expect(a.find((x) => x.id === 'dias_cobro')?.texto).toContain(SIN_SERIE)
  })
})

describe('IND0 · con datos', () => {
  const x = vacio()
  x.c3 = { ...x.c3, valor: 8.1, detalle: { perdidos: 17, base: 210, eur: 3375, eur_base: 48900 }, anterior: { perdidos: 18, base: 214, eur: 0, eur_base: 0 }, falta: null }
  x.k2 = { ...x.k2, valor: 2.6, detalle: { cargado: 48800, devuelto: 1270, recibos: 9, cobros: 220 }, falta: null }
  x.r2 = { ...x.r2, valor: 71, clientes: 212, eur_mes: 9840, pct: 33.5, falta: null }
  x.s1 = { ...x.s1, vencen: 29, en_plazo: 28, sin_justificante: 1 }
  x.serie = x.serie.map((p, i) => ({ ...p, k2: i > 9 ? 1.4 + i / 10 : null }))
  const t = Object.fromEntries(tarjetas(x).map((k) => [k.id, k]))
  it('los semáforos siguen sus tramos escritos', () => {
    expect(t.C3.estado).toBe('bien')
    expect(t.K2.estado).toBe('vigilar')
    expect(t.R2.estado).toBe('fuera')
    expect(t.S1.estado).toBe('vigilar')
    expect(t.S1.valor).toBe('28 de 29')
    expect(t.S1.objetivo).toBe('objetivo 29 de 29')
    const z = vacio(); z.s1 = { ...z.s1, vencen: 29, en_plazo: 27, vencidas_sin_presentar: 1, fuera_de_plazo: 1 }
    expect(tarjetas(z).find((k) => k.id === 'S1')?.unidad).toBe('1 vencido sin presentar · 1 presentado fuera de plazo')
    z.s1 = { ...z.s1, desde: '2026-12-19', incompleto: true }
    expect(tarjetas(z).find((k) => k.id === 'S1')?.deltas).toEqual(['Mes incompleto: modelos en Sumied desde el 19/12'])
  })
  it('el chip cuenta las cifras con dato y la deuda dice su corte', () => {
    expect(cifrasConDato(x)).toBe(4)
    expect(cifrasConDato(vacio())).toBe(0)
    expect(diaMes('2026-11-30')).toBe('30/11')
    const y = vacio(); y.avisos.deuda_60 = { ...y.avisos.deuda_60, corte: '2026-11-30', mas_60_cent: 294030, mas_60_clientes: 5, salta: true }
    expect(avisos(y).find((a) => a.id === 'deuda_60')?.texto).toBe('2.940 € de 5 clientes a 30/11.')
  })
  it('compara con el mes anterior en puntos y dibuja solo la serie que hay', () => {
    expect(t.C3.deltas[0]).toMatch(/vs octubre$/)
    expect(t.K2.serie).toHaveLength(3)
  })
  it('el puente mide cada barra contra la mayor', () => {
    const f = filasDelPuente({ altas: { n: 4, eur: 1240 }, subidas: { n: 6, eur: 410 }, bajadas: { n: 1, eur: -95 }, bajas: { n: 3, eur: -680 } })!
    expect(f.map((r) => r.ancho)).toEqual([100, 33, 8, 55])
    expect(f.filter((r) => r.resta).map((r) => r.et)).toEqual(['Bajadas', 'Bajas'])
  })
})

describe('IND0 · coste a mano, llegan después y menú', () => {
  it('un coste guardado roto o negativo no entra', () => {
    expect(leerCoste('no es json')).toEqual({ personal: null, estructura: null, objetivo: 25 })
    expect(leerCoste('{"personal":-1,"estructura":1000,"objetivo":30}')).toEqual({ personal: null, estructura: 1000, objetivo: 30 })
  })
  it('lo que aún no tiene dato está en «Llegan después», con cuándo', () => {
    const n = LLEGAN_DESPUES.map((d) => d.nombre)
    expect(n).toContain('Trabajo que aporta poco a la estructura')
    expect(n).toContain('Carga prevista')
    expect(n).toContain('Cierre del mes')
    // La deuda de más de 60 días ya sale en los avisos: no se repite aquí.
    expect(n).not.toContain('Deuda de más de 60 días')
    for (const d of LLEGAN_DESPUES) expect(d.cuando).toBeTruthy()
  })
  it('Indicadores vive en el menú, en el grupo Dirección, y sale en Ctrl+K', () => {
    const e = entradasDelMenu().find((x) => x.id === 'indicadores')
    expect(e).toMatchObject({ href: '/conta/crm/indicadores', grupo: 'direccion', color: 'ciruela', etiqueta: 'Indicadores' })
    expect(PAGINAS_CRM_EN_MENU.some((p) => p.id === 'indicadores')).toBe(true)
  })
})

describe('INDCP · la cuota por ficha o patrón: la pega, el origen y el aviso, en pantalla', () => {
  it('la pega dice cómo se mide (ficha o 3 de 4 meses) y que un alta entra al completar el patrón', () => {
    expect(PEGA_CUOTA).toBe('La cuota es lo que casa con los conceptos fijos de la ficha (los de hoy) o, sin ficha, lo facturado en 3 de los 4 meses anteriores. Un alta entra al completar el patrón; hasta entonces cuenta como no recurrente.')
  })
  it('el origen del mes: la cuota por ficha y patrón y, fuera de ella, solo las clases con importe', () => {
    const o = { ficha: 0, patron: 0, extra: 0, alta: 0, puntual: 0, sin_clasificar: 0 }
    expect(origenCuota(vacio())).toBe('')
    expect(origenCuota({ cuota: { definicion: 'ficha_o_patron_3_de_4', sin_ficha: 0, origen: o } })).toBe('')
    expect(origenCuota({ cuota: { definicion: 'ficha_o_patron_3_de_4', sin_ficha: 0, origen: { ...o, ficha: 100, patron: 210, extra: 15, puntual: 90 } } }))
      .toBe(' Este mes, la cuota: 100 € de la ficha y 210 € por patrón; fuera de ella, 90 € puntual y 15 € de extras de ficha.')
    expect(origenCuota({ cuota: { definicion: 'ficha_o_patron_3_de_4', sin_ficha: 0, origen: { ...o, patron: 66568, alta: 2240, puntual: 1520, sin_clasificar: 65 } } }))
      .toBe(' Este mes, la cuota: 66.568 € por patrón; fuera de ella, 2.240 € de altas en espera, 1.520 € puntual y 65 € sin clasificar.')
    expect(origenCuota({ cuota: { definicion: 'ficha_o_patron_3_de_4', sin_ficha: 0, origen: { ...o, alta: 80 } } }))
      .toBe(' Este mes, la cuota: nada; fuera de ella, 80 € de altas en espera.')
  })
  it('C5 dice cuánto de lo no recurrente es de clientes sin ficha (no lo infla en silencio)', () => {
    const x = vacio()
    expect(sinFichaC5(x.c5)).toBe('')
    x.c5 = { ...x.c5, valor: 105965, pct_ingresos: 15.5, meses: 12, falta: null, sin_ficha: { clientes: 5, eur: 20160 } }
    expect(sinFichaC5(x.c5)).toBe(' · 20.160 € de 5 clientes sin ficha')
    expect(tarjetas(x).find((t) => t.id === 'C5')?.unidad).toBe('15,5 % de los ingresos · 20.160 € de 5 clientes sin ficha')
    expect(sinFichaC5({ ...x.c5, sin_ficha: { clientes: 1, eur: 90 } })).toBe(' · 90 € de 1 cliente sin ficha')
  })
  it('el aviso «En pruebas» se queda y dice qué falta: los cuatro criterios del contraste con QBO', () => {
    expect(AVISO_PRUEBAS).toContain('Falta comprobarla con QBO (cuadre al céntimo, ficha frente a patrón, lo sin clasificar y la estabilidad)')
    expect(AVISO_PRUEBAS).not.toContain('concepto 001')
  })
})
