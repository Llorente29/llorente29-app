// supabase/functions/_shared/erp10Estimacion.ts
//
// AUT1 (13/12) · SUBIR A ERP10 SIN EXCEL LAS FACTURAS DE UN AUTÓNOMO EN ESTIMACIÓN: lo que dice el Swagger de apiCON (la
// misma API que usa Sumied para ERP10; https://apicon.diezsoftware.com/swagger/docs/v1, leído el 13/12) y el cuerpo que
// se mandaría. SOLO ESTUDIO Y PREPARACIÓN: nada de aquí se llama desde Sumied. La prueba contra la EMPRESA DE PRUEBAS
// (código 99999) la lanza a mano quien coordina, con el OK de Julio (workflow erp10-prueba-estimacion.yml).
//
// Lo que declara el Swagger (13/12), y es ESCRITURA con cuerpo:
//   · POST /api/facturasestimaciones/add/emitida   (FacturaEmitida)  · PUT …/update/emitida
//   · POST /api/facturasestimaciones/add/recibida  (FacturaRecibida) · PUT …/update/recibida
//   · POST /api/facturasestimaciones/uploademitida y /uploadrecibida (DatosDocumentoEstimaciones: el PDF en base64)
//   · POST /api/otros/add/ingreso (OtroIngreso) y /api/otros/add/gasto (OtroGasto), con su PUT …/update/…
//   · POST /api/grupoingresos/add, /api/grupogastos/add y /api/actividades/add, con su PUT …/update
//   · Y para leer de vuelta: GET /api/facturasestimaciones/emitida/{ejercicio}/{numero}/{actividad} (y recibida, y otros).
//   · No hay DELETE de facturas ni de otros (solo de inmovilizado): lo que entra no se borra por la API.
// FacturaEmitida: obligatorios Ejercicio y Fecha (enteros AAAAMMDD). Empresa, Actividad y Numero enteros; NombreCliente
// (40), CifCliente (14), NumeroFactura (20), GrupoIngresos (3); Base1..4, Iva1..4, Cuota1..4; BaseRetencion,
// PorcentajeRetencion, CuotaRetencion, TipoRetencion (entero, sin documentar); Total, TotalBases, TotalCuota; hasta 5
// grupos con su concepto e importe (GrupoIngresos2..5, ConceptoIngreso..5, ImporteIngreso1..5); FechaPago, FacturaPagada.
// OtroIngreso: obligatorios Ejercicio, Empresa, Actividad y Numero; TipoIngreso (3, el grupo), Concepto (40), Fecha, Importe.
//
// SIN MEDIR (lo dirá la prueba en la 99999): si Numero hay que mandarlo o lo pone ERP10; qué es Empresa (¿el código de la
// empresa o va en el token?); si TipoRetencion 1 es «Profesionales» (como en FacturaData, X38); y si ERP10 acepta un
// NumeroFactura repetido (no hay clave de idempotencia: antes de escribir se busca por número, como erp10Escribir.ts).
//
// Puro: sin red ni base.

export const RUTAS_ESTIMACION = {
  emitida: '/api/facturasestimaciones/add/emitida',
  recibida: '/api/facturasestimaciones/add/recibida',
  otroIngreso: '/api/otros/add/ingreso',
  otroGasto: '/api/otros/add/gasto',
  leerEmitida: (ejercicio: number, numero: number, actividad: number) => `/api/facturasestimaciones/emitida/${ejercicio}/${numero}/${actividad}`,
  leerEmitidas: '/api/facturasestimaciones/emitidas',
} as const

/** La empresa de pruebas del despacho en ERP10: la única en la que se prueba (encargo AUT1). */
export const EMPRESA_PRUEBAS = '99999'

export type EmitidaEstimacion = {
  fecha: string // AAAA-MM-DD
  actividad: number
  numero: string // el n.º de factura («2026/1/574»)
  cliente: { nombre: string; nif: string }
  grupo: string // 01…09
  concepto: string
  /** En céntimos, hasta 4 tipos. RECT1 · El recargo de equivalencia, en su tramo (su % y su cuota; la base es la del tramo). */
  ivas: { pct: number; base: number; cuota: number; recargoPct?: number; recargo?: number }[]
  retencion: { base: number; pct: number; cuota: number } | null
  total: number
  cobradaEl?: string | null
  /** RECT1 · Una rectificativa: va con sus importes con su signo (en negativo lo que resta), como las de la serie 2 de ERP10. */
  rectificativa?: boolean
}

/** RECT1 · La suma del recargo de equivalencia de los tramos, en céntimos. */
export const recargoDe = (f: Pick<EmitidaEstimacion, 'ivas'>): number => f.ivas.reduce((s, x) => s + (x.recargo ?? 0), 0)

const e = (cent: number) => Math.round(cent) / 100
export const aaaammdd = (iso: string) => Number(iso.slice(0, 10).replaceAll('-', ''))

/** Por qué no puede ir (o null): lo que el modelo no admite. */
export function porQueNoVa(f: EmitidaEstimacion): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return 'Falta la fecha.'
  if (!Number.isInteger(f.actividad) || f.actividad <= 0) return 'Falta el número de la actividad en ERP10.'
  if (!/^\d{2}$/.test(f.grupo)) return 'Falta el grupo de ingresos.'
  if (f.ivas.length > 4) return `Lleva ${f.ivas.length} tipos de I.V.A.: ERP10 admite 4.`
  if (f.numero.length > 20) return 'El n.º de factura pasa de 20 letras.'
  if (f.cliente.nif.length > 14) return 'El N.I.F. del cliente pasa de 14 letras.'
  if (new Set(f.ivas.map((x) => x.pct)).size !== f.ivas.length) return 'Lleva dos tramos con el mismo tipo de I.V.A.'
  const base = f.ivas.reduce((s, x) => s + x.base, 0)
  const cuota = f.ivas.reduce((s, x) => s + x.cuota, 0)
  const recargo = recargoDe(f)
  if (base + cuota + recargo - (f.retencion?.cuota ?? 0) !== f.total) {
    return recargo ? 'El total no es base más I.V.A. y recargo menos la retención.' : 'El total no es base más I.V.A. menos la retención.'
  }
  // RECT1 · Una factura va en positivo; una rectificativa, con su signo (la que baja, en negativo; la que sube, en positivo).
  if (!f.rectificativa && f.total <= 0) return 'El total de la factura no es positivo (si corrige otra, va como rectificativa).'
  if (f.total === 0 && base === 0) return 'No lleva importes.'
  return null
}

/** El cuerpo de POST /api/facturasestimaciones/add/emitida. */
export function cuerpoEmitida(f: EmitidaEstimacion, o: { empresa?: number; numero?: number } = {}): Record<string, unknown> {
  // API1 (17/12, medido en la 99999): ERP10 NO pone el Numero (sin él guarda 0), así que lo manda quien llama; ni frena un NumeroFactura repetido.
  const c: Record<string, unknown> = {
    ...(o.empresa ? { Empresa: o.empresa } : {}), ...(o.numero ? { Numero: o.numero } : {}), Ejercicio: Number(f.fecha.slice(0, 4)), Fecha: aaaammdd(f.fecha), FechaExpedicion: aaaammdd(f.fecha), FechaOperacionFactura: aaaammdd(f.fecha),
    Actividad: f.actividad, NombreCliente: f.cliente.nombre.slice(0, 40), CifCliente: f.cliente.nif, NumeroFactura: f.numero,
    GrupoIngresos: f.grupo, ConceptoIngreso: f.concepto.slice(0, 40), ImporteIngreso1: e(f.ivas.reduce((s, x) => s + x.base, 0)),
    TotalBases: e(f.ivas.reduce((s, x) => s + x.base, 0)), TotalCuota: e(f.ivas.reduce((s, x) => s + x.cuota, 0)), Total: e(f.total),
    IncluirEn347: true, FacturaPagada: !!f.cobradaEl,
  }
  f.ivas.forEach((x, i) => {
    c[`Base${i + 1}`] = e(x.base); c[`Iva${i + 1}`] = x.pct; c[`Cuota${i + 1}`] = e(x.cuota)
    // RECT1 · El recargo de equivalencia, en el mismo tramo que su I.V.A. (BaseRecargoN = la base del tramo).
    if (x.recargo) { c[`BaseRecargo${i + 1}`] = e(x.base); c[`PorcentajeRecargo${i + 1}`] = x.recargoPct ?? 0; c[`CuotaRecargo${i + 1}`] = e(x.recargo) }
  })
  if (recargoDe(f)) c.RecargoEquivalencia = true
  // RECT1 (18/12, leído en ERP10 con el workflow erp10-prueba-estimacion.yml, «rect1»): las emitidas que ERP10 hace él mismo
  // llevan TipoFactura 1 y Clave340 1 (las 1.551 de 2025 y 2026 de la autónoma, también sus 20 rectificativas de la serie 2),
  // y las que mandaba Sumied por la API quedaban con 0 y 0 (las 57 de diciembre). Van como las suyas.
  // Y la rectificativa, como ERP10 lleva las suyas: sus importes en negativo, SIN FacturaRectificativa (0 de 20 lo llevan). Así
  // ERP10 la resta en la [07]/[09] de su tipo, como Sumied (Julio, 18/12: «En la 07/09, como ERP10»). ERP10 admite el
  // FacturaRectificativa (probado en la 99999), pero no se manda: no se sabe a qué casilla la llevaría ERP10.
  c.TipoFactura = 1
  c.Clave340 = 1
  if (f.retencion) Object.assign(c, { TipoRetencion: 1, BaseRetencion: e(f.retencion.base), PorcentajeRetencion: f.retencion.pct, CuotaRetencion: e(f.retencion.cuota) })
  if (f.cobradaEl) Object.assign(c, { FechaPago: aaaammdd(f.cobradaEl), ImporteCobrado: e(f.total) })
  return c
}

/** El cuerpo de POST /api/otros/add/ingreso u /api/otros/add/gasto (una línea: ERP10 lleva un grupo por apunte). */
export function cuerpoOtro(tipo: 'ingreso' | 'gasto', o: { empresa: number; actividad: number; numero: number; fecha: string; grupo: string; concepto: string; importe: number }): Record<string, unknown> {
  return {
    Ejercicio: Number(o.fecha.slice(0, 4)), Empresa: o.empresa, Actividad: o.actividad, Numero: o.numero, Fecha: aaaammdd(o.fecha),
    [tipo === 'ingreso' ? 'TipoIngreso' : 'TipoGasto']: o.grupo, Concepto: o.concepto.slice(0, 40), Importe: e(o.importe),
  }
}

/** La factura de prueba (inventada, 1,00 € de base) para la 99999. */
export function emitidaDePrueba(hoy: string): EmitidaEstimacion {
  return {
    fecha: hoy, actividad: 1, numero: `SUMIED-PRUEBA-${hoy.slice(0, 4)}-1`, cliente: { nombre: 'CLIENTE DE PRUEBA SUMIED', nif: '00000000T' },
    grupo: '01', concepto: 'Prueba de Sumied (AUT1)', ivas: [{ pct: 21, base: 100, cuota: 21 }], retencion: { base: 100, pct: 15, cuota: 15 }, total: 106,
  }
}

/** SUB1 · ¿Es uno el número corto del otro? En ERP10 se teclean a menudo solo las últimas cifras (como _conta_numero_corto en la base). */
export function numeroCorto(a: unknown, b: unknown): boolean {
  const [corto, entero] = [a, b].map((x) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')).sort((x, y) => x.length - y.length)
  return corto.length >= 3 && corto.length < entero.length && entero.endsWith(corto)
}
