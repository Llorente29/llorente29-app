// tests/e2e/conta/gre1/datos.ts
//
// GRE1 · Un grupo inventado, con la forma en que contestan conta_grupos, conta_grupo_saldos y conta_grupo_iva (migración 20261226T1400).
// Norte ha facturado a Sur 4.840,00 € (4.000 + I.V.A.) y todavía no los ha cobrado. Sur y Este no casan por 121,00 €.

type Fila = Record<string, unknown>
type Saldo = [codigo: string, nombre: string, saldo: number]

export const NORTE = 'a7e10000-0000-4000-8000-000000000001'
export const SUR = 'a7e10000-0000-4000-8000-000000000002'
export const ESTE = 'a7e10000-0000-4000-8000-000000000003'
export const AUTONOMA = 'a7e10000-0000-4000-8000-000000000004'
export const SUELTA = 'a7e10000-0000-4000-8000-000000000005'
export const GRUPO = 'a7e10000-0000-4000-8000-0000000000f1'

const empresa = (id: string, nombre: string, nif: string) => ({ id, nombre, nif })
export const EMPRESAS = [
  empresa(AUTONOMA, 'Autónoma De Prueba', '00000000T'), empresa(ESTE, 'Este Inventada, S.L.', 'B00000003'), empresa(NORTE, 'Norte Inventada, S.L.', 'B00000001'),
  empresa(SUELTA, 'Suelta De Ejemplo, S.L.', 'B00000005'), empresa(SUR, 'Sur Inventada, S.L.', 'B00000002'),
]
const enElGrupo = (id: string) => ({ ...EMPRESAS.find((e) => e.id === id)!, estimacion: id === AUTONOMA, ve: true })
export const grupoInventado = (empresas: readonly string[] = [NORTE, SUR, ESTE, AUTONOMA], nombre = 'Grupo Inventado', id = GRUPO) => ({ id, nombre, empresas: empresas.map(enElGrupo) })

const fila = ([code, name, saldo]: Saldo): Fila => ({
  code, name, template_code: null, inicial_debe: 0, inicial_haber: 0, apertura_debe: 0, apertura_haber: 0, periodo_debe: Math.max(saldo, 0), periodo_haber: Math.max(-saldo, 0),
  regularizacion_debe: 0, regularizacion_haber: 0, cierre_debe: 0, cierre_haber: 0,
})
/** Con el capital que hace que la empresa cuadre: el balance de una empresa de verdad siempre cuadra. */
const cuadrada = (saldos: Saldo[]): Saldo[] => [['10000000', 'Capital social', -Math.round(saldos.reduce((a, s) => a + s[2], 0) * 100) / 100], ...saldos]
const saldos = (suyos: Saldo[], entre: [con: string, ...Saldo][]) => ({
  ejercicio: { inicio: '2026-01-01', fin: '2026-12-31' }, modelo: 'pymes', saldos: cuadrada(suyos).map(fila), entre: entre.map(([con, ...s]) => ({ ...fila(s), con })), mezclados: 0, mapeo: [],
})

export const SALDOS: Record<string, Fila> = {
  [NORTE]: saldos([
    ['21300000', 'Maquinaria', 38400], ['28130000', 'Amortización acumulada de maquinaria', -9600], ['40000001', 'Proveedor De Prueba', -6352.5], ['43000001', 'Cliente De Prueba', 9680],
    ['43000002', 'Sur Inventada', 4840], ['47500000', 'Hacienda, acreedora por I.V.A.', -3210.4], ['57200001', 'Banco de prueba', 41230.55],
    ['60000000', 'Compras de mercaderías', 52300], ['62100000', 'Arrendamientos', 14400], ['64000000', 'Sueldos y salarios', 48200], ['64200000', 'Seguridad Social', 15100], ['70000000', 'Ventas', -168400], ['70500000', 'Servicios al grupo', -4000],
  ], [[SUR, '43000002', 'Sur Inventada', 4840], [SUR, '70500000', 'Servicios al grupo', -4000]]),
  [SUR]: saldos([
    ['21600000', 'Mobiliario', 12600], ['28160000', 'Amortización acumulada de mobiliario', -3150], ['40000001', 'Proveedor De Ejemplo', -2178], ['41000001', 'Norte Inventada', -4840],
    ['43000001', 'Cliente De Ejemplo', 1331], ['43000003', 'Este Inventada', 121], ['57200001', 'Banco de prueba', 12874.2],
    ['60000000', 'Compras de mercaderías', 31750.25], ['62300000', 'Servicios de profesionales', 4000], ['64000000', 'Sueldos y salarios', 27300], ['70000000', 'Ventas', -71940.6],
  ], [[NORTE, '41000001', 'Norte Inventada', -4840], [NORTE, '62300000', 'Servicios de profesionales', 4000], [ESTE, '43000003', 'Este Inventada', 121], [ESTE, '70000000', 'Ventas', -100]]),
  [ESTE]: saldos([
    ['40000001', 'Proveedor Inventado', -935.4], ['57200001', 'Banco de prueba', 5120], ['60000000', 'Compras de mercaderías', 18240], ['62800000', 'Suministros', 2310.8], ['70000000', 'Ventas', -16900],
  ], []),
}
export const IVA: Record<string, Fila> = {
  [NORTE]: { estado: 'presentado', repercutido: 9120.5, soportado: 4310.2 }, [SUR]: { estado: 'libros', repercutido: 3777.3, soportado: 2205.15 },
  [ESTE]: { estado: 'libros', repercutido: 886.4, soportado: 1120 }, [AUTONOMA]: { estado: 'libros', repercutido: 640.5, soportado: 188.3 },
}
