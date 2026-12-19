// tests/e2e/conta/crm/indicadores-datos.ts
//
// IND0 · La respuesta de conta_desp_indicadores con los números INVENTADOS de la maqueta (noviembre de 2026,
// docs/conta/despacho/indicadores_maqueta_v2.html y §10 del diseño). La e2e la sirve en lugar de la base: la función
// llega a staging con la tanda (desde la rama solo pasa en ROLLBACK), y su SQL la prueba
// supabase/staging/sql/20261219_indf0_indicadores_lectura_prueba.sql. Así la captura se pone al lado de la maqueta
// con las mismas cifras.
const C1 = [44.71, 44.98, 45.30, 45.62, 45.80, 46.14, 46.35, 46.60, 47.10, 47.52, 47.80, 48.045, 48.92]
const C3 = [10.9, 10.6, 10.4, 10.1, 9.8, 9.6, 9.3, 9.0, 8.8, 8.6, 8.5, 8.4, 8.1]
const C5 = [58.5, 59, 59.6, 60, 60.4, 60.9, 61.5, 62, 62.3, 62.6, 62.9, 63.1, 63.4]
const K2 = [1.8, 1.9, 1.6, 1.5, 1.7, 1.4, 1.5, 1.6, 1.3, 1.5, 1.4, 1.4, 2.6]
const mes = (i: number) => { const t = 2025 * 12 + 10 + i; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01` }

export const INDICADORES_MAQUETA = {
  mes: '2026-11-01', calculado_at: '2026-12-19T11:00:00Z', meses_de_historia: 35, historia_desde: '2024-01-01',
  serie: C1.map((v, i) => ({ mes: mes(i), c1: Math.round(v * 1000), c3: C3[i], c5: Math.round(C5[i] * 1000), k2: K2[i] })),
  c1: {
    valor: 48920, clientes: 212, anterior: 48045, anio_anterior: 44710, crec_anual_pct: 9.4, estado: 'bien',
    puente: { altas: { n: 4, eur: 1240 }, subidas: { n: 6, eur: 410 }, bajadas: { n: 1, eur: -95 }, bajas: { n: 3, eur: -680 } },
    umbral: 'En objetivo con ≥ +8 % al año · vigilar entre 0 y +8 % · fuera si baja',
  },
  c3: {
    valor: 8.1, detalle: { perdidos: 17, base: 210, eur: 3375, eur_base: 48900 }, anterior: { perdidos: 42, base: 500, eur: 0, eur_base: 0 },
    anio_anterior: { perdidos: 105, base: 1000, eur: 0, eur_base: 0 }, falta: null,
    umbral: 'En objetivo ≤ 10 % · vigilar hasta 12,5 % · fuera por encima',
  },
  c5: { valor: 63400, pct_ingresos: 10.0, meses: 12, anterior: 63100, anio_anterior: 58500, falta: null, umbral: 'Sin objetivo de nivel · aviso si pasa del 25 % de los ingresos' },
  r0: { ingresos: 635900, coste: 480100, margen: 155800, pct: 24.5, objetivo: 25, estado: 'vigilar', falta: null, umbral: 'En objetivo ≥ 25 % · vigilar desde el 20.0 % · fuera por debajo' },
  r2: { valor: 71, clientes: 212, eur_mes: 4120, pct: 33.5, variante: '24 meses sin tocar (el IPC llega en la fase 1)', falta: null, umbral: 'En objetivo < 10 % de los clientes · vigilar hasta el 20 % · fuera por encima' },
  s1: { mes: '2026-12-01', vencen: 29, en_plazo: 28, fuera_de_plazo: 0, sin_justificante: 1, vencidas_sin_presentar: 0, por_venir: 0, desde: '2026-11-22', umbral: 'En objetivo: todas con justificante en plazo · fuera: alguna vencida sin presentar o fuera de plazo' },
  k2: {
    valor: 2.6, detalle: { cargado: 48850, devuelto: 1270, recibos: 9, cobros: 214 }, anterior: { cargado: 100, devuelto: 1.4, recibos: 3, cobros: 210 },
    anio_anterior: { cargado: 100, devuelto: 1.8, recibos: 4, cobros: 200 }, falta: null, umbral: 'En objetivo < 2 % · vigilar hasta el 3 % · fuera por encima',
  },
  avisos: {
    concentracion: { top1_pct: 4.1, top10_pct: 24.0, salta: false, mayores: [{ cliente: '9001', nombre: 'Talleres Inventados SL', eur: 2010, pct: 4.1 }], umbral: 'Un cliente > 5 % de la cuota, o los diez mayores > 30 %' },
    deuda_60: { mas_60_cent: 294000, mas_60_clientes: 5, viva_cent: 2480000, salta: true, umbral: 'Cualquier importe con más de 60 días' },
    dias_cobro: { dias: 14.2, salta: false, umbral: 'Deuda viva de más de 20 días de facturación' },
  },
}
