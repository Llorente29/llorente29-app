// tests/unit/modules/conta/e6p/datosBalanceTesoreria.ts
//
// E6b y E6t · Los datos de las pruebas de «Balance y ratios» y «Tesorería» (unitarias, e2e y arnés de capturas): lo que
// dan conta_informe_cliente y conta_tesoreria_prevision para Llorente29 Food, medido en PRODUCCIÓN en solo lectura el
// 08/12/2026 (el balance y los ratios a 31/10/2026; la tesorería, a 08/12/2026). Solo datos: sin importar nada de src.

// El balance de Llorente29 Food a 31/10/2026 y a 31/10/2025 (modelo abreviado), como lo da la base.
export const BALANCE_FOODINT: [string, number, number][] = [
  ['ACT.A', 48199.16, 27701.16], ['ACT.A.I', 37554.14, 19554.14], ['ACT.A.II', 4496, 2648], ['ACT.A.V', 6150, 5500], ['ACT.A.VI', -0.98, -0.98],
  ['ACT.B', 92581.24, 59084.91], ['ACT.B.II', 3757.02, 2476.89], ['ACT.B.III', 40301.52, 19873.16], ['ACT.B.III.1', 14064.01, 9480.81], ['ACT.B.III.3', 26237.51, 10392.35],
  ['ACT.B.V', 33096.59, 35068.33], ['ACT.B.VII', 15426.11, 1666.53], ['=ACT.TOTAL', 140780.4, 86786.07],
  ['PNP.A', -37569.17, 15313.97], ['PNP.A.A1', -37569.17, 15313.97], ['PNP.B', 58072.48, 0], ['PNP.B.II', 58072.48, 0], ['PNP.B.II.1', 33913.79, 0], ['PNP.B.II.3', 24158.69, 0],
  ['PNP.C', 120277.09, 71472.1], ['PNP.C.III', 30109.94, 14084.06], ['PNP.C.III.1', 11118.8, 0], ['PNP.C.III.3', 18991.14, 14084.06],
  ['PNP.C.V', 90167.15, 57388.04], ['PNP.C.V.1', 50408.72, 38000.77], ['PNP.C.V.2', 39758.43, 19387.27], ['=PNP.TOTAL', 140780.4, 86786.07],
]
export const RATIOS_FOODINT = {
  actual: { roa: { valor: -0.2617, motivo: null }, roe: { valor: null, motivo: 'El patrimonio neto es negativo o cero: no tiene sentido.' }, dias: 304, activo: 140780.4, pasivo: 178349.57, clientes: 14064.01,
    liquidez: { valor: 0.77, motivo: null }, autonomia: { valor: null, motivo: 'x' }, dias_pago: { valor: 92, motivo: null }, resultado: -39158.17, dias_cobro: { valor: 9, motivo: null }, proveedores: 50408.72,
    endeudamiento: { valor: 1.2669, motivo: null }, cifra_negocios: 471737.68, fondo_maniobra: { valor: -27695.85, motivo: null }, fondos_propios: -37569.17, patrimonio_neto: -37569.17,
    activo_corriente: 92581.24, pasivo_corriente: 120277.09, aprovisionamientos: 166569.54, resultado_explotacion: -36846.71 },
  anterior: { roa: { valor: -0.0601, motivo: null }, roe: { valor: -0.3533, motivo: null }, dias: 304, activo: 86786.07, pasivo: 71472.1, clientes: 9480.81,
    liquidez: { valor: 0.83, motivo: null }, autonomia: { valor: 0.2143, motivo: null }, dias_pago: { valor: 66, motivo: null }, resultado: -5410.69, dias_cobro: { valor: 9, motivo: null }, proveedores: 38000.77,
    endeudamiento: { valor: 0.8235, motivo: null }, cifra_negocios: 325193.48, fondo_maniobra: { valor: -12387.19, motivo: null }, fondos_propios: 15313.97, patrimonio_neto: 15313.97,
    activo_corriente: 59084.91, pasivo_corriente: 71472.1, aprovisionamientos: 175872.18, resultado_explotacion: -5219.81 },
}

/** La prueba de E6d (el JSON de conta_informe_cliente) con el balance y los ratios de Foodint a 31/10/2026. */
export function informeFoodint(base: unknown): unknown {
  const j = structuredClone(base) as { balance: { lineas: { codigo: string; actual: number; anterior: number }[] }; ratios: unknown }
  const m = new Map(BALANCE_FOODINT.map(([c, a, b]) => [c, [a, b]]))
  j.balance.lineas = j.balance.lineas.map((l) => ({ ...l, actual: m.get(l.codigo)?.[0] ?? 0, anterior: m.get(l.codigo)?.[1] ?? 0 }))
  j.ratios = RATIOS_FOODINT
  return j
}

// Lo que devuelve conta_tesoreria_prevision para Llorente29 Food a 08/12/2026 (medido en producción, solo lectura).
export const TESORERIA_FOODINT = {
  hoy: '2026-12-08', hasta: '2027-03-08',
  bancos: [
    { id: 'a', nombre: 'Cuenta principal', saldo: 0, fecha: '2026-11-30' }, { id: 'b', nombre: 'BBVA ···0133', saldo: 1.41, fecha: '2026-12-04' },
    { id: 'c', nombre: 'BBVA ···4525', saldo: 0, fecha: '2026-12-04' }, { id: 'd', nombre: 'Revolut · Cuenta', saldo: null, fecha: null },
    { id: 'e', nombre: 'Revolut · Main', saldo: -35, fecha: '2026-12-02' },
  ],
  ritmo: { desde: '2026-09-15', hasta: '2026-12-07', semanas: 12, entradas: 4451.21, salidas: 2504.04 },
  salidas: [
    { tipo: 'nominas', fecha: '2026-12-31', cuenta: '465', importe: -7215.22, concepto: 'Nóminas', mes: '2026-12', estimado: true },
    { tipo: 'seguridad_social', fecha: '2026-12-31', cuenta: '476', importe: -4771.62, concepto: 'Seguros sociales', mes: '2026-11', estimado: true },
    { tipo: 'aplazamiento', fecha: '2026-12-31', cuenta: '52100002', importe: -1048.47, concepto: 'Aplazamiento Seguridad Social', mes: null, estimado: false },
    { tipo: 'alquiler', fecha: '2027-01-01', cuenta: '41000027', importe: -730.32, concepto: 'Alquiler de Carabanchel (Camichi 4)', mes: null, estimado: false },
    { tipo: 'prestamo', fecha: '2027-01-03', cuenta: '52000001', importe: -674.36, concepto: 'Préstamo BBVA 0830149268', mes: null, estimado: false },
    { tipo: 'hacienda', fecha: '2027-01-20', cuenta: '4751', importe: -1647.53, concepto: 'Retenciones · 111 y 115', mes: null, estimado: true },
    { tipo: 'nominas', fecha: '2027-01-31', cuenta: '465', importe: -7215.22, concepto: 'Nóminas', mes: '2027-01', estimado: true },
    { tipo: 'seguridad_social', fecha: '2027-01-31', cuenta: '476', importe: -4771.62, concepto: 'Seguros sociales', mes: '2026-12', estimado: true },
    { tipo: 'hacienda', fecha: '2027-02-01', cuenta: '477', importe: -1441.88, concepto: 'Modelo 303 · 4.º trimestre', mes: null, estimado: true },
    { tipo: 'alquiler', fecha: '2027-02-01', cuenta: '41000027', importe: -730.32, concepto: 'Alquiler de Carabanchel (Camichi 4)', mes: null, estimado: false },
    { tipo: 'prestamo', fecha: '2027-02-03', cuenta: '52000001', importe: -674.36, concepto: 'Préstamo BBVA 0830149268', mes: null, estimado: false },
    { tipo: 'nominas', fecha: '2027-02-28', cuenta: '465', importe: -7215.22, concepto: 'Nóminas', mes: '2027-02', estimado: true },
    { tipo: 'seguridad_social', fecha: '2027-02-28', cuenta: '476', importe: -4771.62, concepto: 'Seguros sociales', mes: '2027-01', estimado: true },
    { tipo: 'alquiler', fecha: '2027-03-01', cuenta: '41000027', importe: -730.32, concepto: 'Alquiler de Carabanchel (Camichi 4)', mes: null, estimado: false },
    { tipo: 'prestamo', fecha: '2027-03-03', cuenta: '52000001', importe: -674.36, concepto: 'Préstamo BBVA 0830149268', mes: null, estimado: false },
  ],
}
