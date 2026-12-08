// tests/e2e/conta/e6ci/impuestosFoodint.ts
//
// E6ci · Lo que contestan las funciones de Impuestos para una empresa como Llorente29 Food en noviembre de 2026
// (importes y plazos de tax_return medidos en producción solo lectura el 08/12; lo demás, lo mínimo). Sin tipos de src
// para que la e2e no arrastre el front: los tipos los pone tests/unit/modules/conta/e6ci/datosImpuestos.ts.
/* eslint-disable @typescript-eslint/no-explicit-any */

const fila = (modelo: string, nombre: string, periodo: string, presentacion: string, cadencia: string, estado: string | null): any => ({
  obligacion: `o-${modelo}`, modelo, nombre, cadencia, ejercicio: 2026, periodo, presentacion, domiciliacion: null, provisional: null, atrasado: false,
  domicilia: false, cuenta_final: null, se_calcula: modelo === '303',
  declaracion: estado === null ? null : { id: `d-${modelo}-${periodo}`, estado, estado_texto: '', resultado: 'zero',
    importe: 0, anterior: null, no_hace_falta: estado === 'not_required' ? 'El 200 de 2025 salió a cero.' : null, presentada: null, por: null, errores: 0, avisos: 0, aviso: null, cuadra: false },
})

export const calendarioFoodint = (): any => ({
  hoy: '2026-12-01', ventana: '2027-01-01', desde: '2026-01-01', puede_gestionar: true,
  filas: [
    fila('202', 'Pago fraccionado IS', '3P', '2026-12-21', 'instalments_202', 'not_required'),
    fila('111', 'Retenciones', '4T', '2027-01-20', 'quarterly', null),
    fila('115', 'Alquileres', '4T', '2027-01-20', 'quarterly', null),
    fila('303', 'IVA', '4T', '2027-02-01', 'quarterly', 'draft'),
    fila('390', 'Resumen anual IVA', '0A', '2027-02-01', 'annual', null),
  ],
  siguiente: [], presentados: { ano: 2026, desde: null, vencidos: 0, presentados: 0, en_plazo: 0, contabilizados: 0 },
  modelos: ['111', '115', '200', '202', '303', '390'].map((m) => ({ modelo: m, nombre: m, por_que: '', origen: 'rule' })),
  no_presenta: [], se_pueden_anadir: [], certificado: null, pagos_sin_llegar: [],
})

const pres = (modelo: string, periodo: string, plazo: string, estado: string, resultado: string, importe: number, presentada: string): any => ({
  id: `p-${modelo}-${periodo}`, cuenta: 'c', modelo, nombre: modelo, cadencia: modelo === '202' ? 'instalments_202' : 'quarterly', ejercicio: 2026, periodo,
  estado, estado_texto: '', resultado, importe, presentada: `${presentada}T10:00:00Z`, presentada_por: null, por: 'outside', plazo,
  csv: null, justificante: null, justificante_pdf: `c/impuestos/${modelo}-${periodo}.pdf`, contabilizada: true, casada: true, comprobada: true,
})

export const presentadosFoodint = (): any[] => [
  pres('202', '1P', '2026-04-20', 'filed', 'to_pay', 563.05, '2026-04-20'),
  pres('303', '1T', '2026-04-20', 'offset', 'to_offset', 2134.18, '2026-04-20'),
  pres('111', '1T', '2026-04-20', 'filed', 'to_pay', 671.87, '2026-04-13'),
  pres('115', '1T', '2026-04-20', 'filed', 'to_pay', 1069.02, '2026-04-13'),
  pres('303', '2T', '2026-07-20', 'booked', 'zero', 0, '2026-07-20'),
  pres('303', '3T', '2026-10-20', 'offset', 'to_offset', 3723.44, '2026-10-20'),
  pres('111', '3T', '2026-10-20', 'paid', 'to_pay', 578.01, '2026-10-13'),
  pres('115', '3T', '2026-10-20', 'paid', 'to_pay', 1069.02, '2026-10-13'),
]

export const ivaFoodint = (): any => ({ desde: '2026-10-01', hasta: '2026-12-31', apuntes: 751, '27': 11456.2, '45': 8463.23, '46': 2992.97 })

const suma = (retenido: number) => ({ asientos: 1, base: 0, retenido })
export const retencionesFoodint = (): any => ({
  desde: '2026-10-01', hasta: '2026-12-31', asientos: [],
  sumas: { '115': { ...suma(1069.02), perceptores: 1 }, '111_nomina': suma(500.01), '111_profesional': suma(78), sin_modelo: { asientos: 0, retenido: 0 }, pagos: 0, aperturas: 0 },
  lineas_640: [], cuenta_621: 0, cuentas_4751: [],
})
