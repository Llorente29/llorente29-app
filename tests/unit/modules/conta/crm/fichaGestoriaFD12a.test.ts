// FD12a · Obligaciones del cliente: el modelo de la vista mínima (sin red ni pantalla) y el calendario de plazos como DATOS.
// Datos inventados (T11). El cálculo de plazos con fines de semana y festivos vive en la base (conta_crm_plazo); su prueba,
// por los caminos, es supabase/staging/sql/20261217_fd12a_obligaciones_prueba.sql. Aquí se comprueba que la migración lo
// guarda como datos (las reglas, las fechas leídas en la sede con su URL, el traslado al primer hábil) y lo que pinta la
// ficha. Nombres de tabla, columna y función entre comillas, contra la migración (regla 40).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  cuandoVence, diaLargo, etiquetaPeriodo, fraseObligaciones, lineaPlazo, nombreModelo, ordenar, origenPlazo, resumir, tonoDe,
  type FilaModeloCliente, type FilaVence,
} from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'

const MIG = readFileSync('supabase/migrations/20261217T1340_fd12a_obligaciones.sql', 'utf8')
const PRUEBA = readFileSync('supabase/staging/sql/20261217_fd12a_obligaciones_prueba.sql', 'utf8')

const fila = (o: Partial<FilaVence>): FilaVence => ({
  party_id: 'p1', modelo_id: 'm1', form_code: '303', cadence: 'quarterly', ejercicio: 2026, periodo: '4T',
  presentacion: '2027-02-01', domiciliacion: '2027-01-27', inicio: null, estado_plazo: 'calculado', regla: 'RIVA, art. 71.4', fuente: null,
  estado: 'pendiente', motivo: null, hecho_por_nombre: null, hecho_at: null, registro_id: null, dias: 46, atrasada: false, ...o,
})

describe('FD12a · el calendario de la AEAT es DATOS, no código', () => {
  it('reutiliza el de I01a sin tocarlo: ni insert ni update en tax_form_deadline, tax_holiday ni conta_impuesto_plazo', () => {
    expect(MIG).not.toMatch(/insert into public\.tax_form_deadline/i)
    expect(MIG).not.toMatch(/insert into public\.tax_holiday/i)
    expect(MIG).not.toMatch(/update public\.tax_/i)
    expect(MIG).not.toMatch(/create or replace function public\.conta_impuesto_/i)
    expect(MIG).toMatch(/public\.conta_impuesto_plazo\(p_modelo, p_cadencia, p_ejercicio, p_periodo, 'ES'\)/)
  })
  it('la regla del 130 (1-20 y el 4T hasta el 30 de enero) está en la tabla, con su norma', () => {
    expect(MIG).toContain("('130', 'quarterly', '*',  1, 20, true, 'RIRPF (RD 439/2007), art. 110.1")
    expect(MIG).toContain("('130', 'quarterly', '4T', 1, 30, true, 'RIRPF (RD 439/2007), art. 110.1")
  })
  it('las fechas de la sede llevan URL de sede.agenciatributaria.gob.es, cita y día de consulta; la renta 2025, la del 30/06', () => {
    expect(MIG).toMatch(/source_url ~ '\^https:\/\/sede\\\.agenciatributaria\\\.gob\\\.es\/'/)
    expect(MIG).toMatch(/\('100', 'annual', 2025, '0A', '2026-04-08', '2026-06-30', '2026-06-25'/)
    // El 4T de 2026 del 130: el 30/01/2027 es sábado; la sede dice «1 de enero al 1 de febrero».
    expect(MIG).toMatch(/\('130', 'quarterly', 2026, '4T', '2027-01-01', '2027-02-01', '2027-01-27'/)
    expect((MIG.match(/'2026-12-17'\)/g) ?? []).length).toBe(5)
  })
  it('sábado, domingo o fiesta nacional pasa al primer hábil (ámbito ES), y la prueba lo ensaya con los tres casos', () => {
    expect(MIG).toMatch(/while not public\.conta_impuesto_habil\(presentacion, array\['ES'\]\) loop presentacion := presentacion \+ 1/)
    expect(PRUEBA).toContain("'2027-02-01'") // sábado 30/01 → lunes
    expect(PRUEBA).toContain("'2026-12-21'") // domingo 20/12 → lunes
    expect(PRUEBA).toContain("'2026-04-21'") // festivo inventado el lunes 20/04 → martes
  })
  it('sin regla o sin festivos del año no se inventa: «por_confirmar», sin fecha', () => {
    expect(MIG).toMatch(/estado := 'por_confirmar'/)
    expect(PRUEBA).toMatch(/festivos de 2028/)
  })
  it('regla 40: lo que lee el front existe en la migración', () => {
    for (const n of ['conta_crm_cliente_modelo (', 'conta_crm_obligaciones_cliente(', 'conta_crm_obligaciones_cartera(', 'conta_crm_cartera_de(']) expect(MIG).toContain(n)
    for (const c of ['form_code', 'cadence', 'valid_from', 'valid_to', 'origen']) expect(MIG).toMatch(new RegExp(`\\n  ${c} +`))
    const api = readFileSync('src/modules/conta/crm/clientes/ficha/apiObligaciones.ts', 'utf8')
    expect(api).toContain("rpc<FilaVence[] | null>('conta_crm_obligaciones_cliente', { p_cuenta: cuenta, p_party: partyId, p_dias: dias })")
    expect(MIG).toMatch(/conta_crm_obligaciones_cliente\(p_cuenta uuid, p_party uuid, p_dias int default 30, p_desde date default null\)/)
    expect(api).toMatch(/\.eq\('account_id', cuenta\)\.eq\('party_id', partyId\)/)
  })
  it('las tablas de cada cuenta llevan RLS por account_id y los catálogos se leen enteros', () => {
    expect(MIG).toMatch(/conta_crm_cliente_modelo_ver on public\.conta_crm_cliente_modelo for select to authenticated\s+using \(account_id = any/)
    expect(MIG).toMatch(/conta_crm_plazo_aeat_ver on public\.conta_crm_plazo_aeat for select to authenticated using \(true\)/)
    expect(MIG).toMatch(/revoke insert, update, delete on public\.conta_crm_cliente_modelo, public\.conta_crm_cliente_modelo_periodo from authenticated/)
  })
})

describe('FD12a · lo que pinta la ficha', () => {
  it('nombres y periodos en palabras de oficina', () => {
    expect(nombreModelo('303')).toBe('303 · IVA')
    expect(nombreModelo('100')).toBe('100 · Renta')
    expect(etiquetaPeriodo('quarterly', '4T', 2026)).toBe('4T 2026')
    expect(etiquetaPeriodo('monthly', '11', 2026)).toBe('Noviembre 2026')
    expect(etiquetaPeriodo('annual', '0A', 2025)).toBe('2025')
    expect(diaLargo('2027-02-01')).toBe('1 feb 2027')
  })
  it('la línea del plazo dice el día trasladado y la domiciliación; sin fecha, por qué', () => {
    expect(lineaPlazo(fila({}))).toBe('Hasta el 1 feb 2027 · domiciliada, hasta el 27 ene')
    expect(lineaPlazo(fila({ domiciliacion: null }))).toBe('Hasta el 1 feb 2027')
    expect(lineaPlazo(fila({ presentacion: null, domiciliacion: null, estado_plazo: 'por_confirmar', regla: 'No tengo la regla del plazo del 100' })))
      .toBe('Plazo por confirmar: No tengo la regla del plazo del 100')
    expect(origenPlazo({ estado_plazo: 'confirmado' })).toBe('Fecha leída en la sede de la AEAT')
    expect(origenPlazo({ estado_plazo: 'calculado' })).toBe('Calculada con la norma y los festivos nacionales')
  })
  it('cuándo vence y su color (rojo ≤ 2 días o atrasada; ámbar ≤ 15 o sin fecha; verde lo hecho)', () => {
    expect([0, 1, 46, -1, -3].map(cuandoVence)).toEqual(['Hoy', 'Mañana', 'En 46 días', 'Ayer', 'Hace 3 días'])
    expect(tonoDe(fila({ dias: 2 }))).toBe('rojo')
    expect(tonoDe(fila({ dias: -5, atrasada: true }))).toBe('rojo')
    expect(tonoDe(fila({ dias: 15 }))).toBe('ambar')
    expect(tonoDe(fila({ dias: 16 }))).toBe('neutro')
    expect(tonoDe(fila({ dias: null, presentacion: null, estado_plazo: 'por_confirmar' }))).toBe('ambar')
    expect(tonoDe(fila({ dias: -5, estado: 'presentada' }))).toBe('verde')
  })
  it('ordena: atrasadas primero, luego por fecha, sin fecha al final; no quita ninguna (regla 7)', () => {
    const l = [
      fila({ form_code: '303', periodo: '4T', presentacion: '2027-02-01' }),
      fila({ form_code: '100', cadence: 'annual', periodo: '0A', presentacion: null, dias: null, estado_plazo: 'por_confirmar' }),
      fila({ form_code: '130', periodo: '3T', presentacion: '2026-10-20', dias: -58, atrasada: true }),
      fila({ form_code: '111', cadence: 'monthly', periodo: '11', presentacion: '2026-12-21', dias: 4 }),
    ]
    expect(ordenar(l).map((f) => f.form_code)).toEqual(['130', '111', '303', '100'])
    expect(ordenar(l)).toHaveLength(4)
  })
  it('resumen y frase de la sección', () => {
    const modelos: FilaModeloCliente[] = [
      { id: 'a', form_code: '303', cadence: 'quarterly', valid_from: '2026-01-01', valid_to: null, origen: 'manual' },
      { id: 'b', form_code: '130', cadence: 'quarterly', valid_from: '2026-01-01', valid_to: null, origen: 'manual' },
      { id: 'c', form_code: '111', cadence: 'quarterly', valid_from: '2025-01-01', valid_to: '2026-06-30', origen: 'manual' },
    ]
    const l = [
      fila({ form_code: '130', periodo: '3T', presentacion: '2026-10-20', dias: -58, atrasada: true }),
      fila({ form_code: '303', periodo: '3T', presentacion: '2026-10-20', dias: -58, estado: 'presentada' }),
      fila({}),
    ]
    expect(resumir(l)).toMatchObject({ atrasadas: 1, proximas: 1, porConfirmar: 0, hechas: 1 })
    expect(fraseObligaciones(modelos, l, 60)).toBe('Presenta 130, 303 · 1 fuera de plazo · próximo: 303 4T 2026, 1 feb')
    expect(fraseObligaciones(modelos, [], 30)).toBe('Presenta 130, 303 · nada vence en 30 días')
    expect(fraseObligaciones([], null, 30)).toBe('No hay modelos apuntados')
  })
})
