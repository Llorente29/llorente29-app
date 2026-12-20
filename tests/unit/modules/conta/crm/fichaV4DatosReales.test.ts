// Ficha v4 con datos reales (19/12). Un cliente INVENTADO con la forma de uno real recién importado: tres servicios en
// doce suscripciones repetidas, una nota de cargo que no suma lo mismo, siete trámites de Bitrix24 sin tareas, nueve
// «Creada en Bitrix24» y ningún contacto en Bitrix24. Y el caso lleno. Con los dos, la ficha nunca queda vacía ni engaña.
import { describe, expect, it } from 'vitest'
import { contratadoDeFicha, desdeReal, serviciosDeCuotas, serviciosDeNota, trabajadoresPorServicio } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import type { CuotasContratado } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { avisosDeTramites, repartirAtencion } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'
import { sugeridas } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { CAMPOS_TECNICOS, fraseImportacion, hayBitrixAparte, momentosDeFacturas, momentosDeNotas, plegarImportacion, sinCambiosTecnicos } from '@/modules/conta/crm/clientes/ficha/v4/momentosReales'
import { datosFiscalesLado, esLaEmpresa, personasDeOtrasFuentes, type DatosReales } from '@/modules/conta/crm/clientes/ficha/v4/datosReales'
import { ivaDeFactura, ivaPctDe, nifLimpio } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { sinRepetirAvisos } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { notasDelUltimoMes, servicioDeLinea, eurV4 } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { tramitesDe } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import { leerPreferenciaVerComo, guardarPreferenciaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/preferencia'
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'

const fila = (servicio: string, cent: number, i: number) => ({ gcId: `SB-INVENTADA-${i}`, servicio, detalle: null, comoSeCobra: null, desde: '2026-11-01', alMesCent: cent, precio: null })
/** Doce cuotas crudas: 3 «Servicios Contables - Fiscal», 6 «Gestión laboral» y 3 «Vigilancia de Notificaciones». */
const doce: CuotasContratado = {
  filas: [
    ...[0, 1, 2].map((i) => fila('Servicios Contables - Fiscal', 15000, i)),
    ...[3, 4, 5, 6, 7, 8].map((i) => fila('Gestión laboral', 6533, i)),
    ...[9, 10, 11].map((i) => fila('Vigilancia de Notificaciones', 1360, i)),
  ],
  totalCent: 3 * 15000 + 6 * 6533 + 3 * 1360, conTarifa: 0,
}

describe('Contratado y «Al mes»: una sola cifra (regla 30), una línea por servicio', () => {
  it('agrupa las doce cuotas en tres servicios, con el detalle en gris', () => {
    const s = serviciosDeCuotas(doce, new Map([['Gestión laboral', 6]]))
    expect(s.map((x) => [x.servicio, x.alMesCent, x.detalle])).toEqual([
      ['Servicios Contables - Fiscal', 45000, '3 cuotas'],
      ['Gestión laboral', 39198, '6 trabajadores · 6 cuotas'],
      ['Vigilancia de Notificaciones', 4080, '3 cuotas'],
    ])
  })

  it('con nota de cargo, la cifra es la de la nota y lo contratado son sus líneas; la otra fuente se dice, no se esconde', () => {
    const nota = { mes: '2026-12', numero: 'NC-INVENTADA-1', estado: 'preparado', total_cent: 43560, cobrar_cent: null, lineas: [
      { texto: 'Servicios Contables - Fiscal', importeCent: 15000, cuenta: '150,00 €', trabajadores: null },
      { texto: 'Gestión laboral', importeCent: 24420, cuenta: '6 × 40,70 €', trabajadores: [1, 2, 3, 4, 5, 6] },
      { texto: 'Vigilancia de Notificaciones', importeCent: 4140, cuenta: '41,40 €', trabajadores: null },
    ] }
    const c = contratadoDeFicha([nota], doce)
    expect(c.origen).toBe('nota')
    expect(c.alMesCent).toBe(43560)
    expect(c.servicios.reduce((t, x) => t + x.alMesCent, 0)).toBe(43560)
    expect(c.servicios.find((x) => x.servicio === 'Gestión laboral')?.detalle).toBe('6 trabajadores · 6 × 40,70 €')
    expect(c.otraFuente).toMatch(/^Las cuotas de GoCardless suman .* se cobra lo de la nota de cargo\.$/)
    expect(c.deDonde).toBe('Nota de cargo de diciembre · NC-INVENTADA-1')
  })

  it('sin nota, la cifra es la suma de las cuotas («según contrato»); sin nada, null y no un cero', () => {
    expect(contratadoDeFicha([], doce)).toMatchObject({ origen: 'cuotas', alMesCent: doce.totalCent, otraFuente: null })
    expect(contratadoDeFicha([], { filas: [], totalCent: 0, conTarifa: 0 })).toMatchObject({ origen: null, alMesCent: null, servicios: [] })
  })

  it('las líneas repetidas de una nota se suman en su servicio', () => {
    const s = serviciosDeNota([
      { texto: 'Gestión laboral', importeCent: 4000, cuenta: '1 × 40,00 €', trabajadores: [1] },
      { texto: 'Gestión laboral', importeCent: 4000, cuenta: '1 × 40,00 €', trabajadores: [2] },
      { texto: 'Alta', importeCent: null, cuenta: '', trabajadores: null },
    ])
    expect(s).toEqual([
      { servicio: 'Gestión laboral', alMesCent: 8000, detalle: '2 trabajadores · 2 líneas', sinPrecio: false },
      { servicio: 'Alta', alMesCent: 0, detalle: 'sin precio', sinPrecio: true },
    ])
  })

  it('cuenta los trabajadores vivos de cada servicio', () => {
    const m = trabajadoresPorServicio([
      { servicio_id: 's1', baja_el: null, employee_id: 'e1' }, { servicio_id: 's1', baja_el: null, empleado_nombre: 'Persona Inventada' },
      { servicio_id: 's1', baja_el: '2026-10-01', employee_id: 'e2' }, { servicio_id: 's2', baja_el: null },
    ], new Map([['s1', 'Gestión laboral'], ['s2', 'Fiscal']]))
    expect([...m]).toEqual([['Gestión laboral', 2]])
  })
})

describe('«Cliente desde»: la fecha de verdad, no la de la importación', () => {
  it('gana la primera factura si es anterior a la suscripción importada', () => {
    expect(desdeReal('2026-11-01', '2019-03-12')).toBe('2019-03-12')
    expect(desdeReal('2026-11-01', null)).toBe('2026-11-01')
    expect(desdeReal(null, null)).toBeNull()
  })
})

const tramite = (i: number, dias: number | null, parado: boolean | null = null) =>
  ({ id: `reg-${i}`, titulo: `Trámite inventado ${i}`, embudo: 'Altas', estado: 'abierto', paso: 'Documentación', desde: '2026-12-01T10:00:00Z', dias, parado })

describe('«Necesita atención» con los trámites abiertos', () => {
  it('de siete trámites abiertos, solo el parado entra (por revisar); los que van al día, no (opción b, 19/12)', () => {
    const ts = [tramite(1, 45), ...[2, 3, 4, 5, 6, 7].map((i) => tramite(i, 18))]
    const a = repartirAtencion({ fd9: [], vencimientos: [], deuda: null, pospuestos: [], suspendido: false, tramites: ts })
    expect(a.total).toBe(1)
    expect(a.arriba[0].gravedad).toBe('revisar')
    expect(a.arriba[0].titulo).toBe('«Trámite inventado 1» lleva 45 días en «Documentación»')
    expect(a.urgentes).toBe(0)
  })

  it('un trámite parado que ya avisa FD9 no se cuenta dos veces (se queda el de FD9)', () => {
    const ts = [tramite(1, 45), tramite(2, 18)]
    const fd9 = [{ llave: 'tramite_parado:reg-1', avisoId: 'tramite_parado', clave: 'reg-1', huella: 'h', tono: 'ambar', titulo: 'Trámite parado 45 días', texto: '', origen: 'Embudos del CRM', fecha: null, descarte: null }] as unknown as Parameters<typeof repartirAtencion>[0]['fd9']
    const a = repartirAtencion({ fd9, vencimientos: [], deuda: null, pospuestos: [], suspendido: false, tramites: ts })
    expect(a.total).toBe(1)
    expect(a.arriba.filter((x) => x.llave === 'tramite:reg-1')).toHaveLength(0)
  })

  it('el plazo del embudo manda sobre los 30 días', () => {
    expect(avisosDeTramites([tramite(1, 10, true)])[0].gravedad).toBe('revisar')
    expect(avisosDeTramites([tramite(1, 40, false)])).toEqual([])   // su paso le da más tiempo: va al día
    expect(avisosDeTramites([{ ...tramite(1, 40), estado: 'hecho' }])).toEqual([])
  })
})

describe('Sugeridas: nunca vacías con plazos o trámites', () => {
  const base = { revisar: false, revisarPorque: null, devueltos: 0, activas: 3, proximo: null, relaciones: 0, abiertas: [], hoy: '2026-12-19' }
  it('salen de los plazos (4–30 días) y de los trámites sin tarea, como mucho tres', () => {
    const s = sugeridas({ ...base,
      plazos: [{ form_code: '303', cadence: 'quarterly', periodo: '4T', ejercicio: 2026, presentacion: '2027-01-14', dias: 26, estado: 'pendiente', atrasada: false },
        { form_code: '111', cadence: 'quarterly', periodo: '4T', ejercicio: 2026, presentacion: '2026-12-21', dias: 2, estado: 'pendiente', atrasada: false }],
      tramites: [{ id: 'reg-1', titulo: 'Alta inventada', paso: 'Documentación' }, { id: 'reg-2', titulo: 'Otra', paso: null }, { id: 'reg-3', titulo: 'Tercera', paso: null }] } as Parameters<typeof sugeridas>[0])
    // Revisión 2 (j) · El título limpio, como la maqueta: sin «Avanzar «…»».
    expect(s.map((x) => x.titulo)).toEqual(['Preparar el 303 del 4T', 'Alta inventada', 'Otra'])
    expect(s[0].vence).toBe('2027-01-14')
  })
  it('no repite una tarea abierta', () => {
    const s = sugeridas({ ...base, abiertas: ['Alta inventada'], tramites: [{ id: 'reg-1', titulo: 'Alta inventada', paso: null }] })
    expect(s).toEqual([])
  })
})

const m = (i: number, clase: Momento['clase'], at: string): Momento => ({ id: `m${i}`, at, clase, titulo: `Momento ${i}`, texto: null, de: null })

describe('Actividad: el ruido de importación, plegado; lo real, dentro', () => {
  it('nueve «Creada en Bitrix24» en una línea; un cambio de verdad en Bitrix24 queda fuera del pliegue (D4)', () => {
    const xs = [...Array.from({ length: 9 }, (_, i) => ({ ...m(i, 'crm', `2026-12-${String(2 + i).padStart(2, '0')}T09:00:00Z`), importado: true })),
      m(20, 'nota', '2026-12-18T09:00:00Z'), m(21, 'crm', '2026-12-18T10:00:00Z')]
    const p = plegarImportacion(xs, false)
    expect(p.importados).toHaveLength(9)
    expect(p.resto.map((x) => x.id)).toEqual(['m20', 'm21'])
    expect(fraseImportacion(p.importados)).toBe('Importado de Bitrix24 · 9 elementos · del 2/12 al 10/12')
    expect(plegarImportacion(xs, true).importados).toEqual([])
  })
  it('las notas de cargo y las facturas son momentos', () => {
    expect(momentosDeNotas([{ company_id: 'c', mes: '2026-12', numero: null, estado: 'preparado', total_cent: 43560, cobrar_cent: null, preparado_at: '2026-12-15T08:00:00Z' },
      { company_id: 'c', mes: '2026-11', numero: null, estado: 'cancelado', total_cent: 1, cobrar_cent: null, preparado_at: '2026-11-15T08:00:00Z' }]))
      .toEqual([{ id: 'nota-cargo:c:2026-12', at: '2026-12-15T08:00:00Z', clase: 'cobro', titulo: 'Nota de cargo de diciembre de 2026', texto: '435,60 € · preparada', de: null, llano: true }])
    expect(momentosDeFacturas([{ clave: 'c-1', origen: 'Cegid', numero: '2026/A/7', fecha: '2026-10-31', mes: '2026-10', conceptos: 'Cuota', totalCent: 15000 }])[0])
      .toMatchObject({ clase: 'documento', titulo: 'Factura 2026/A/7 · DiezREC', texto: '150,00 € · Cuota', llano: true })
    // Revisión 2 (j) · Con la forma de cobro del cliente, la línea llana de la maqueta: «185,00 € · domiciliación».
    expect(momentosDeFacturas([{ clave: 'c-2', origen: 'Cegid', numero: '2026/A/8', fecha: '2026-11-30', mes: '2026-11', conceptos: 'Cuota', totalCent: 18500 }], 'Domiciliación')[0])
      .toMatchObject({ texto: '185,00 € · domiciliación', de: 'Cuota', llano: true })
  })
  // Revisión 2 (k) · La píldora «Bitrix24» solo si hay algo que no sea la importación (la línea plegada ya la dice).
  it('la píldora de Bitrix24 sale solo con algo que no es la importación', () => {
    const imp = { id: 'a', at: '2026-12-01T00:00:00Z', clase: 'crm' as const, titulo: 'Creada en Bitrix24: x', texto: null, de: null, importado: true }
    expect(hayBitrixAparte([imp, { ...imp, id: 'b' }])).toBe(false)
    expect(hayBitrixAparte([imp, { ...imp, id: 'c', titulo: 'Cambio en Bitrix24: el paso', importado: undefined }])).toBe(true)
    expect(hayBitrixAparte([{ ...imp, clase: 'nota' as const, importado: undefined }])).toBe(false)
  })
})

const reales = (x: Partial<DatosReales>): DatosReales => ({ fiscal: null, formasCobro: [], certificados: [], gc: [], cegid: [], ...x })

describe('Datos y personas de contacto de otras fuentes', () => {
  // Revisión 2 (n) · Antes bastaba una palabra en común: «María García» se tomaba por «Talleres García, S.L.».
  it('esLaEmpresa compara el nombre entero sin la forma societaria, no una palabra', () => {
    expect(esLaEmpresa('María García', 'Talleres García, S.L.')).toBe(false)
    expect(esLaEmpresa('Talleres García', 'Talleres García, S.L.')).toBe(true)
    expect(esLaEmpresa('TALLERES GARCIA', 'Talleres García, S.L.')).toBe(true)
    expect(esLaEmpresa('Talleres García S.L.', 'Otra Cosa, S.A.')).toBe(true)
    expect(esLaEmpresa('Talleres Levante', 'Talleres Ejemplo del Levante, S.L.')).toBe(true)
    expect(esLaEmpresa('María García López', 'García López Asesores, S.L.')).toBe(false)
    const r = personasDeOtrasFuentes(reales({ gc: [{ nombre: 'María García', correo: 'maria@ejemplo.invalid' }, { nombre: 'Talleres García', correo: 'taller@ejemplo.invalid' }] } as Partial<DatosReales>), [], 'Talleres García, S.L.')
    expect(r.map((p) => p.nombre)).toEqual(['María García'])
  })
  it('IVA y retención de la última factura de DiezREC, dicho; la retención de Sumied manda', () => {
    const d = datosFiscalesLado(reales({ formasCobro: ['gocardless'], certificados: [{ tipo: 'representante_pj', caduca_el: '2026-12-01' }] }), { iva: '21 % y exento', retencionPct: 15, fecha: '2026-11-30' }, '2026-12-19')
    // D2 · La fuente va aparte (al title), no en el texto; el tipo del certificado, traducido.
    expect(d).toEqual({
      iva: { valor: '21 % y exento', fuente: 'Última factura de DiezREC (30/11/2026)' },
      retencion: { valor: '15 %', fuente: 'Última factura de DiezREC (30/11/2026)' },
      formaCobro: { valor: 'Domiciliación (GoCardless)', fuente: 'Cobros y ficha fiscal de Sumied' },
      certificado: { valor: 'Representante de persona jurídica · caducó el 01/12/2026', fuente: 'Certificados del despacho' }, certificadoCaducado: true })
    expect(datosFiscalesLado(reales({ fiscal: { payment_method: null, equivalence_surcharge: false, retencion: { rate: 7, name: 'Profesional inicio' } } }), null, '2026-12-19').retencion)
      .toEqual({ valor: '7 % · Profesional inicio', fuente: 'Ficha fiscal de Sumied' })
    expect(datosFiscalesLado(null, null, '2026-12-19')).toEqual({ iva: null, retencion: null, formaCobro: null, certificado: null, certificadoCaducado: false })
  })
  it('sin contactos en Bitrix24, los de GoCardless y DiezREC, sin repetir', () => {
    const p = personasDeOtrasFuentes(reales({ gc: [{ nombre: 'Titular Inventado', correo: 'cobros@ejemplo.invalid' }],
      cegid: [{ nombre_comercial: 'Empresa Inventada', email: 'COBROS@ejemplo.invalid', telefonos: '600 000 000; 910 000 000' }] }), [], 'Empresa Inventada')
    expect(p.map((x) => [x.nombre, x.papel, x.dato])).toEqual([
      ['Titular Inventado', 'Paga los recibos · GoCardless', 'cobros@ejemplo.invalid'],
      ['Empresa Inventada', 'Ficha de DiezREC', '600 000 000'],
    ])
  })
  it('el NIF se casa limpio y el IVA sale de base e IVA', () => {
    expect(nifLimpio(' b-00.000.000 ')).toBe('B00000000')
    expect(ivaPctDe(100, 21)).toBe(21)
    expect(ivaPctDe(null, 21)).toBeNull()
    expect(ivaPctDe(0, 0)).toBeNull()
  })
})


describe('revisión de los expertos (19/12)', () => {
  it('C2 · las líneas se agrupan por servicio sin « · N trabajadores»', () => {
    expect(servicioDeLinea('Gestión laboral · 6 trabajadores')).toBe('Gestión laboral')
    expect(servicioDeLinea('Gestión laboral · 1 trabajador')).toBe('Gestión laboral')
    const s = serviciosDeNota([
      { texto: 'Gestión laboral · 6 trabajadores', importeCent: 14520, cuenta: '', trabajadores: [1, 2, 3, 4, 5, 6] },
      { texto: 'Gestión laboral · 2 trabajadores', importeCent: 4840, cuenta: '', trabajadores: [1, 2] },
    ])
    expect(s.map((x) => [x.servicio, x.alMesCent])).toEqual([['Gestión laboral', 19360]])
  })
  it('C3 · «Al mes» suma una nota por empresa del último mes vivo, con cobrar_cent si lo hay', () => {
    const n = (company_id: string, mes: string, total_cent: number, cobrar_cent: number | null, numero: string | null = null) =>
      ({ company_id, mes, numero, estado: 'emitido', lineas: [], total_cent, cobrar_cent })
    const notas = [n('e1', '2026-12', 10000, 9000, 'A-1'), n('e2', '2026-12', 5000, null, 'B-1'), n('e1', '2026-11', 99999, null, 'A-0')]
    expect(notasDelUltimoMes(notas).map((x) => x.numero).sort()).toEqual(['A-1', 'B-1'])
    expect(contratadoDeFicha(notas, null).alMesCent).toBe(14000)
    expect(contratadoDeFicha(notas, null).deDonde).toBe('2 notas de cargo de diciembre · A-1, B-1')
  })
  it('D1 · los importes enteros van sin decimales', () => {
    expect(eurV4(18500)).toBe('185 €')
    expect(eurV4(2420)).toBe('24,20 €')
  })
  it('V3 · el IVA son los tipos distintos de las líneas; el cociente, solo sin líneas', () => {
    expect(ivaDeFactura([{ porcentajeIva: 21 }, { porcentajeIva: 21 }], 100, 21)).toBe('21 %')
    expect(ivaDeFactura([{ porcentajeIva: 21 }, { porcentajeIva: 0 }], 200, 21)).toBe('21 % y exento')
    expect(ivaDeFactura([], 256.12, 53.78)).toBe('21 %')
    expect(ivaDeFactura(null, null, null)).toBeNull()
  })
  it('D3 · una sugerida no repite una fila viva de atención (por su llave)', () => {
    const sug = [{ clave: 'tramite:r1', titulo: 'Avanzar «Uno»', porque: '', vence: null }, { clave: 'revisar', titulo: 'Revisar', porque: '', vence: null }]
    expect(sinRepetirAvisos(sug, new Set(['tramite', 'tramite:r1'])).map((x) => x.clave)).toEqual(['revisar'])
  })
  it('V1 · los días de un trámite importado salen del MOVED_TIME de Bitrix24, si no de paso_desde', () => {
    const r = { id: 'r1', titulo: 'Trámite', externo_id: 't4000:9', externo_url: null, importe: null, creado_at: '2026-12-01T00:00:00Z', archivado_at: null,
      paso_desde: '2026-12-18T00:00:00Z', paso: { nombre: 'Nuevo', cierre: null }, embudo: { nombre: 'Trámites' } }
    const ahora = new Date('2026-12-19T00:00:00Z')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [sin] = tramitesDe([r as any], [], [], ahora)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [con] = tramitesDe([r as any], [], [], ahora, new Map([['r1', '2026-11-01T00:00:00Z']]))
    expect(sin.dias).toBe(1)
    expect(con.dias).toBe(48)
    expect(avisosDeTramites([con])[0].gravedad).toBe('revisar')
  })
  it('C7 · un «Laboral» guardado antes se migra a «Todo» una vez; lo elegido después se respeta', () => {
    const datos = new Map<string, string>()
    const ls = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => { datos.set(k, v) } }
    Object.defineProperty(globalThis, 'window', { value: { localStorage: ls }, configurable: true })
    datos.set('crm.ficha.verComo.c.p', 'laboral')
    expect(leerPreferenciaVerComo('c', 'p')).toBe('todo')
    guardarPreferenciaVerComo('c', 'p', 'laboral')
    expect(leerPreferenciaVerComo('c', 'p')).toBe('laboral')
  })
})

describe('Actividad: un cambio de un campo técnico no es actividad (20/12)', () => {
  it('fuera «Cambio en Bitrix24: externo_id»; dentro el paso, aunque cambie también un campo técnico', () => {
    const xs: Momento[] = [
      { ...m(1, 'crm', '2026-12-20T00:00:00Z'), titulo: 'Cambio en Bitrix24: externo_id', campos: ['externo_id'] },
      { ...m(2, 'crm', '2026-12-20T00:00:00Z'), titulo: 'Cambio en Bitrix24: el paso, externo_id', campos: ['paso_id', 'externo_id'] },
      { ...m(3, 'cambio', '2026-12-20T00:00:00Z'), titulo: 'Cambio', campos: [] },
      m(4, 'nota', '2026-12-20T00:00:00Z'),
    ]
    expect(sinCambiosTecnicos(xs).map((x) => x.id)).toEqual(['m2', 'm3', 'm4'])
    expect(CAMPOS_TECNICOS).toContain('externo_id')
    expect(CAMPOS_TECNICOS).not.toContain('paso_id')
  })
})
