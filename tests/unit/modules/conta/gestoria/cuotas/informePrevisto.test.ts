// PREV4 · El informe de «Lo previsto del mes»: las casillas cuadran entre sí (cuotas + fuera de cuota = previsto; − dejados fuera =
// a cobrar), el detalle por cliente suma lo mismo y el Excel lleva sus tres hojas. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { cuotasDelMes, type Pantalla, type SuscripcionGc } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'
import { hojasExcelPrevisto, informePrevisto, nombreInforme } from '@/modules/conta/gestoria/cuotas/resumenPrevisto'

const E = 'e0000000-0000-4000-8000-000000000001'
const S = 's0000000-0000-4000-8000-000000000001'
const MES = '2027-01'
const linea = (n: string, cliente: string, gc: string) => ({
  id: `linea:${n}`, empresa_id: E, cliente_id: cliente, tipo: 'cuota', servicio_id: S, nivel_id: null, paquete_id: null, detalle: null, empleado_nombre: null,
  importe_propio: null, periodo: 'mes', desde: '2026-01-01', hasta: null, alta_el: null, baja_el: null, origen: 'gocardless', suscripcion_gc_id: gc,
})
const p: Pantalla = {
  clientes: [
    { empresa_id: E, cliente_id: 'p1', cliente: 'Alfa Inventada SL', nif: 'B00000001', ficha_en_el_crm: 'C-1', cliente_en_gocardless: 'CU1' },
    { empresa_id: E, cliente_id: 'p2', cliente: 'Beta Inventada SL', nif: 'B00000002', ficha_en_el_crm: 'C-2', cliente_en_gocardless: 'CU2' },
  ],
  asignaciones: [linea('1', 'p1', 'SB1'), linea('2', 'p2', 'SB2')], niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [],
  servicios: [{ id: S, company_id: E, clave: 'g', nombre: 'Gestión inventada', forma: 'fija', activo: true }],
  precios: [{ id: 'pr', empresa_id: E, servicio_id: S, nivel_id: null, paquete_id: null, cliente_id: null, forma: 'fija', periodo: 'mes', importe: 100, desde: '2026-01-01', hasta: null, tramos: [] }],
  fiscal: { empresas: [{ company_id: E, precios_con_iva: false, iva_pct: 21, retiene_por_cliente: true }], retienen: [], servicios_sin_retencion: [] },
}
const sub = (id: string, cli: string, importe: number): SuscripcionGc => ({ gcId: id, gcClienteId: cli, nombre: `Gestión ${id}`, importe, fecha: '2027-01-04', estado: 'active' })
const gcCli = [{ gcId: 'CU1', nombre: 'Alfa', partyId: 'p1' }, { gcId: 'CU2', nombre: 'Beta', partyId: 'p2' }]
const sueltos = [{ gcId: 'PM1', gcClienteId: 'CU1', fecha: '2027-01-04', importe: 50, descripcion: 'Trabajo extra inventado', estado: 'pending_submission' }]
const filas = cuotasDelMes(p, [sub('SB1', 'CU1', 121), sub('SB2', 'CU2', 121)], gcCli as never, E, MES, sueltos)
const anterior = { mes: 'diciembre de 2026', cargos: 2, cent: 24200, deCuotas: 2, deCuotasCent: 24200 }

describe('las casillas del resumen', () => {
  const inf = informePrevisto(filas, [{ partyId: 'p2', motivo: 'Baja inventada' }], anterior, 'enero de 2027')
  const c = Object.fromEntries(inf.casillas.map((x) => [x.clave, x]))

  it('cuotas + fuera de cuota = previsto; previsto − dejados fuera = a cobrar', () => {
    expect(c.cuotas!.cent).toBe(24200)
    expect(c.sueltos!.cent).toBe(5000)
    expect(c.previsto!.cent).toBe(c.cuotas!.cent + c.sueltos!.cent)
    expect(c.fuera!.cent).toBe(-12100)
    expect(c.a_cobrar!.cent).toBe(c.previsto!.cent + c.fuera!.cent)
    expect(c.a_cobrar!.n).toBe(2)
  })

  it('el mes anterior y la diferencia con él', () => {
    expect(c.anterior!.cent).toBe(24200)
    expect(c.variacion!.cent).toBe(5000)
  })

  it('por cliente suma lo mismo que el previsto, con el motivo del que está fuera', () => {
    expect(inf.clientes.reduce((t, x) => t + x.gcCent, 0)).toBe(c.previsto!.cent)
    expect(inf.clientes.find((x) => x.cliente.startsWith('Alfa'))!.sueltosCent).toBe(5000)
    expect(inf.clientes.find((x) => x.cliente.startsWith('Beta'))!.fuera).toBe('Baja inventada')
  })

  it('dice lo que se va a hacer en frases', () => {
    expect(inf.frases[0]).toMatch(/Se cobrarán 171,00 € por GoCardless en enero de 2027/)
    expect(inf.frases.join(' ')).toMatch(/factura por el mismo importe/)
  })
})

describe('el Excel', () => {
  const inf = informePrevisto(filas, [], null, 'enero de 2027')
  const h = hojasExcelPrevisto(inf, filas, [], 'Empresa Inventada', 'enero de 2027')
  it('tres hojas: resumen, por cliente (con total) y por cuota', () => {
    expect(h.map((x) => x.nombre)).toEqual(['Resumen', 'Por cliente', 'Por cuota'])
    expect(h[1]!.filas.at(-1)![0]).toBe('TOTAL · 2 clientes')
    expect(h[1]!.filas.at(-1)![8]).toBe(292)
    expect(h[2]!.filas).toHaveLength(filas.length + 1)
    expect(h[2]!.filas.every((f) => f.length === h[2]!.filas[0]!.length)).toBe(true)
  })
  it('sin mes anterior no hay casillas de comparación; nombre de fichero sin acentos', () => {
    expect(inf.casillas.some((x) => x.clave === 'anterior')).toBe(false)
    expect(nombreInforme('Anny Zerpa Ñ', MES, 'pdf')).toBe('previsto_Anny_Zerpa_N_2027-01.pdf')
  })
})
