// src/modules/conta/despacho/semaforo.ts
//
// SEM1b · Las reglas del semáforo de autónomos (SEM1_especificacion.md §3). PURAS: reciben lo guardado por SEM1a
// (conta_semaforo_autonomo, conta_semaforo_marca) y devuelven color, texto y «¿puede pasar?». Sin base, sin pantalla.
// Regla cero (cambiada por Julio 20/12): deciden los libros. Sin ninguna operación de una clase en ERP10 en el año en curso y el anterior, «no lo usa»; sin leer esos dos años, o con señal, ámbar hasta que una persona lo confirme.

export type Color = 'verde' | 'ambar' | 'rojo'
export type Soporte = 'hecho' | 'plan' | 'no'

export const SITUACIONES_MARCABLES = [
  'recargo', 'caja', 'prorrata', 'trabajadores', 'existencias', 'alquiler_paga', 'profesionales_paga',
  'ue_compras', 'ue_ventas', 'bienes_usados', 'agricola', 'venta_distancia', 'alquiler_cobra',
] as const
export type SituacionMarcable = (typeof SITUACIONES_MARCABLES)[number]
export type ClaveSemaforo = 'regimen' | SituacionMarcable
export const CLAVES_SEMAFORO: readonly ClaveSemaforo[] = ['regimen', ...SITUACIONES_MARCABLES]

export const NOMBRE_SITUACION: Record<ClaveSemaforo, string> = {
  regimen: 'Régimen',
  recargo: 'Recargo de equivalencia',
  caja: 'Criterio de caja',
  prorrata: 'Prorrata',
  trabajadores: 'Trabajadores',
  existencias: 'Existencias',
  alquiler_paga: 'Paga alquiler con retención (115)',
  profesionales_paga: 'Paga a profesionales con retención (111)',
  ue_compras: 'Compras en la UE (349)',
  ue_ventas: 'Ventas en la UE',
  bienes_usados: 'Bienes usados (REBU)',
  agricola: 'Régimen agrícola',
  venta_distancia: 'Ventas a distancia (OSS)',
  alquiler_cobra: 'Alquila un local (arrendador)',
}

/**
 * Lo que Sumied ya hace de cada situación (§3). Cada PR que construya una de estas filas (REQ1, RET2, 349a, prorrata,
 * caja…) cambia aquí su entrada a `hecho`. `cubre` dice qué PR o fila de la fase C la cubre; nulo = «sin PR en el plan».
 * Una entrada `hecho` no cita PR (ya está hecho).
 */
export const SOPORTE_SEMAFORO: Record<ClaveSemaforo, { soporte: Soporte; cubre: string | null }> = {
  regimen: { soporte: 'no', cubre: 'presentar el modelo 131 de módulos igual que ERP10' },
  // REQ1 (19/12) el 303, REQ2 (21/12) el 390 y facturar con recargo, y REQ3 (21/12) las COMPRAS de un minorista en recargo (lo que
  // tienen los autónomos de ERP10 con recargo: la marca de la recibida no se deduce en el 303, y el 130 cuenta lo que ERP10 lleva al gasto).
  recargo: { soporte: 'hecho', cubre: null },
  // CAJ1 (22/12): las facturas de un PROVEEDOR acogido sí (evidencia «solo_proveedor», abajo); el autónomo acogido, no: no lo usa nadie.
  caja: { soporte: 'no', cubre: 'el criterio de caja' },
  prorrata: { soporte: 'hecho', cubre: null },   // PRO1: general o especial en el 303 y el 390, con su regularización en el 4T
  trabajadores: { soporte: 'hecho', cubre: null },   // TRA1a/b: personal, ficha por trabajador, 111 y 190
  existencias: { soporte: 'hecho', cubre: null },   // ENT1/EXI1: existencias en el 130
  alquiler_paga: { soporte: 'hecho', cubre: null },   // RET2a/b: 115 desde los libros
  profesionales_paga: { soporte: 'hecho', cubre: null },   // RET2a/b: 111 desde los libros y 190
  ue_compras: { soporte: 'hecho', cubre: null },   // 349a2: el 349 con su fichero y «Ya lo presenté fuera»
  ue_ventas: { soporte: 'hecho', cubre: null },   // UEV1: 303 a la [59] (Julio 23/12: ERP10 igual, 623 3T 2026); UEV2: 349 con clave E/S por la actividad
  bienes_usados: { soporte: 'no', cubre: 'los bienes usados (REBU)' },
  agricola: { soporte: 'no', cubre: null },
  venta_distancia: { soporte: 'no', cubre: null },
  alquiler_cobra: { soporte: 'no', cubre: null },
}

export type Evidencia = {
  n: number; por_ejercicio?: Record<string, number>; detalle?: string
  /** CAJ1 · Criterio de caja: solo en recibidas. No está acogido él, sino un proveedor suyo. */
  solo_proveedor?: boolean
}
export type Lectura = {
  ejercicios?: number[]
  evidencias?: Partial<Record<SituacionMarcable, Evidencia>>
  actividades?: { codigo: string; epigrafe: string }[]
  /** Cuánto mueve (lo escribe la edge): tramo de facturación 0–6 y nº de documentos del ejercicio. Sin importes. */
  actividad?: { ejercicio: number; tramo: number; movimientos: number }
}
export type FilaAutonomo = {
  codigo: string
  nombre: string | null
  nif: string | null
  origen: 'pegado' | 'lista_despacho'
  tipo_contabilidad: number | null
  lectura: Lectura | null
  leido_en: string | null
  error: string | null
  quitado_en: string | null
  /** Apartado a «Para mirar después» del alta en bloque. */
  aplazado_en?: string | null
  quitado_motivo: 'a_mano' | 'no_es_autonomo' | null
  /** La lista de ERP10 dice que no se le llevan obligaciones ni facturación. */
  sinServicios?: boolean
}

/**
 * ERP10 no lleva sus libros: al abrirla contestó error 500 (no tiene parámetros de estimación) y en la lista del despacho no
 * tiene obligaciones ni facturación (medido 21/12: ni una de esas se ha podido leer como autónomo). No se vuelve a leer.
 */
export const sinLibros = (f: FilaAutonomo) => !!f.sinServicios && !f.leido_en && /\(500\)/.test(f.error ?? '')
export type Marca = { codigo: string; situacion: SituacionMarcable; valor: 'si' | 'no'; nota: string | null; marcado_por: string | null; marcado_en: string }

export type Estado = { clave: ClaveSemaforo; color: Color; texto: string; prueba: string | null; marca: Marca | null; cubre: string | null }

const DIA = 86_400_000
export const diasDesde = (iso: string | null, hoy: Date): number | null => (iso ? Math.max(0, Math.floor((hoy.getTime() - new Date(iso).getTime()) / DIA)) : null)
const fechaCorta = (iso: string) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' }).format(new Date(iso))

/** «Lo usa · espera a REQ1 (fase B)» / «Lo usa · sin PR en el plan» / «Lo usa · Sumied lo hace». */
function textoUsa(clave: ClaveSemaforo): { color: Color; texto: string } {
  const { soporte, cubre } = SOPORTE_SEMAFORO[clave]
  if (soporte === 'hecho') return { color: 'verde', texto: 'Lo usa · Sumied lo hace' }
  if (soporte === 'plan') return { color: 'rojo', texto: `Lo usa · Sumied aún no lo hace: falta ${cubre}` }
  return { color: 'rojo', texto: `Lo usa · Sumied aún no lo hace${cubre ? `: falta ${cubre}` : ' (sin fecha prevista)'}` }
}

/** El estado de UNA situación de un autónomo (§3, en este orden). `quien` pone el nombre de quien marcó. */
export function estadoDeSituacion(
  clave: ClaveSemaforo, a: FilaAutonomo, marca: Marca | null, hoy: Date, quien: (id: string | null) => string = () => 'una persona del despacho',
): Estado {
  const cubre = SOPORTE_SEMAFORO[clave].cubre
  const base = { clave, marca, cubre }
  // 1 · Sin lectura buena (nunca leído, o la última falló): todo ámbar.
  if (!a.leido_en || a.error) return { ...base, color: 'ambar', texto: 'Sin leer de ERP10', prueba: a.error }
  if (clave === 'regimen') {
    if (a.tipo_contabilidad === 1) return { ...base, color: 'verde', texto: 'Estimación directa', prueba: null }
    if (a.tipo_contabilidad === 3) return { ...base, color: 'verde', texto: 'Estimación directa normal', prueba: null }
    if (a.tipo_contabilidad === 2) return { ...base, color: 'rojo', texto: 'Módulos · sin cuadrar aún el 131 y el 303', prueba: 'ERP10 la lleva por módulos' }
    return { ...base, color: 'ambar', texto: 'Sin dato · confírmalo', prueba: null }
  }
  const ev = a.lectura?.evidencias?.[clave]
  const hayPrueba = !!ev && ev.n > 0
  const prueba = hayPrueba ? (ev!.detalle?.trim() || `${ev!.n} documento${ev!.n === 1 ? '' : 's'}`) : null
  // CAJ1 · Solo recibe facturas de un proveedor en criterio de caja: Sumied lo hace (salvo que una persona diga que él también lo está).
  if (clave === 'caja' && hayPrueba && ev!.solo_proveedor === true && marca?.valor !== 'si') {
    return { ...base, color: 'verde', texto: 'Solo un proveedor suyo · Sumied lo hace', prueba }
  }
  // 2 · Hay prueba de que lo usa, o una persona marcó «sí».
  if (hayPrueba || marca?.valor === 'si') {
    const u = textoUsa(clave)
    if (marca?.valor === 'no' && hayPrueba) {
      return { ...base, ...u, prueba, texto: `${u.texto}. Marcaste que no el ${fechaCorta(marca.marcado_en)}, pero ERP10 tiene ${prueba}` }
    }
    return { ...base, ...u, prueba: prueba ?? `Lo marcó ${quien(marca?.marcado_por ?? null)}, ${fechaCorta(marca!.marcado_en)}` }
  }
  // 3 · Sin prueba y una persona marcó «no».
  if (marca?.valor === 'no') {
    const dias = diasDesde(marca.marcado_en, hoy) ?? 0
    if (dias > 365) return { ...base, color: 'ambar', texto: 'Confirmado hace más de un año: vuelve a mirarlo', prueba: null }
    return { ...base, color: 'verde', texto: `No lo usa · ${quien(marca.marcado_por)}, ${fechaCorta(marca.marcado_en)}`, prueba: null }
  }
  // 4 · Sin prueba ni marca. Deciden los libros (Julio 20/12): si la lectura cubre el año en curso y el anterior y ERP10 no tiene ni
  //     una operación de esta clase, «no lo usa» sin preguntar. Solo se pregunta con una señal: existencias y bienes usados no se ven
  //     en los libros de ERP10, y su señal es una actividad de comercio (epígrafe 61–66). Lo que se escapase, lo para el cuadre del alta.
  const comercio = (a.lectura?.actividades ?? []).some((x) => /^6[1-6]/.test(String(x.epigrafe).trim()))
  const pista = (clave === 'existencias' || clave === 'bienes_usados') && comercio
  const anio = hoy.getUTCFullYear()
  const ejs = a.lectura?.ejercicios ?? []
  if (!pista && ejs.includes(anio) && ejs.includes(anio - 1)) {
    return { ...base, color: 'verde', texto: `No lo usa · nada en los libros de ERP10 de ${anio - 1} y ${anio}`, prueba: null }
  }
  return { ...base, color: 'ambar', texto: pista ? 'Sin dato · confírmalo (probable: es comercio)' : 'Sin dato · confírmalo', prueba: null }
}

export type Veredicto = { color: Color; texto: string; rojas: ClaveSemaforo[]; ambar: number; resueltas: number }

/** Las 14 situaciones de un autónomo. */
export function estadosDe(a: FilaAutonomo, marcas: readonly Marca[], hoy: Date, quien?: (id: string | null) => string): Estado[] {
  const m = new Map(marcas.filter((x) => x.codigo === a.codigo).map((x) => [x.situacion, x]))
  return CLAVES_SEMAFORO.map((c) => estadoDeSituacion(c, a, c === 'regimen' ? null : (m.get(c as SituacionMarcable) ?? null), hoy, quien))
}

/** ¿Puede pasar a Sumied? (§3, columna final). `enSumied` antepone «Ya en Sumied ·». */
export function veredicto(a: FilaAutonomo, estados: readonly Estado[], hoy: Date, enSumied = false): Veredicto {
  const rojas = estados.filter((e) => e.color === 'rojo').map((e) => e.clave)
  const ambar = estados.filter((e) => e.color === 'ambar').length
  const resueltas = estados.filter((e) => e.color === 'verde').length
  const pre = enSumied ? 'Ya en Sumied · ' : ''
  const dias = diasDesde(a.leido_en, hoy)
  if (rojas.length) {
    const quien = [...new Set(rojas.map((c) => SOPORTE_SEMAFORO[c].cubre ?? 'algo sin fecha prevista'))]
    return { color: 'rojo', texto: `${pre}Aún no puede pasar: falta ${quien.join(', ')}`, rojas, ambar, resueltas }
  }
  if (!a.leido_en || a.error) return { color: 'ambar', texto: `${pre}Sin leer de ERP10`, rojas, ambar, resueltas }
  if (dias !== null && dias > 30) return { color: 'ambar', texto: `${pre}Leído hace ${dias} días: vuelve a leer`, rojas, ambar, resueltas }
  if (ambar) return { color: 'ambar', texto: `${pre}Falta confirmar ${ambar}`, rojas, ambar, resueltas }
  return { color: 'verde', texto: `${pre}Puede pasar`, rojas, ambar, resueltas }
}

export type FilaCalculada = { fila: FilaAutonomo; estados: Estado[]; v: Veredicto; enSumied: boolean; puesto: number }

const PESO: Record<Color, number> = { verde: 0, ambar: 1, rojo: 2 }
export const NOMBRE_TRAMO = ['Sin facturación', 'Menos de 10.000 €', '10.000–30.000 €', '30.000–60.000 €', '60.000–100.000 €', '100.000–300.000 €', 'Más de 300.000 €']
const tramoDe = (f: FilaAutonomo) => f.lectura?.actividad?.tramo ?? -1
const movsDe = (f: FilaAutonomo) => f.lectura?.actividad?.movimientos ?? -1
/** Cuántos se preseleccionan para pasar (los primeros puestos en verde). */
export const PRESELECCION = 3
const porCodigo = (x: string, y: string) => (Number(x) - Number(y)) || x.localeCompare(y)

/** La lista: verdes primero, luego ámbar y rojo; dentro de cada color, más facturación (tramo de ERP10), luego más movimientos, luego código. Los quitados, aparte y al final. NO se oculta nada (regla 7). */
export function calcular(
  filas: readonly FilaAutonomo[], marcas: readonly Marca[], enSumied: ReadonlySet<string>, hoy: Date, quien?: (id: string | null) => string,
): { activos: FilaCalculada[]; quitados: FilaAutonomo[]; sinLibros: FilaAutonomo[] } {
  const activos: FilaCalculada[] = []
  const quitados: FilaAutonomo[] = []
  const aparte: FilaAutonomo[] = []
  for (const fila of filas) {
    if (fila.quitado_en) { quitados.push(fila); continue }
    if (sinLibros(fila)) { aparte.push(fila); continue }
    const estados = estadosDe(fila, marcas, hoy, quien)
    const es = enSumied.has(fila.codigo)
    activos.push({ fila, estados, v: veredicto(fila, estados, hoy, es), enSumied: es, puesto: 0 })
  }
  activos.sort((x, y) => PESO[x.v.color] - PESO[y.v.color] || tramoDe(y.fila) - tramoDe(x.fila) || movsDe(y.fila) - movsDe(x.fila) || porCodigo(x.fila.codigo, y.fila.codigo))
  activos.forEach((x, i) => { x.puesto = i + 1 })
  quitados.sort((x, y) => porCodigo(x.codigo, y.codigo))
  aparte.sort((x, y) => porCodigo(x.codigo, y.codigo))
  return { activos, quitados, sinLibros: aparte }
}

export type Resumen = { total: number; pasan: number; esperan: number; porConfirmar: number; sinLibros: number; pasanYa: number; esperanYa: number; porConfirmarYa: number }
/** Una cifra (total) y su desglose, que la suma exactamente. Los «…Ya» son los de cada parte que ya están en Sumied: no suman aparte. */
export const resumen = (a: readonly FilaCalculada[], sinLibrosN = 0): Resumen => {
  const de = (c: Color) => a.filter((x) => x.v.color === c)
  const ya = (c: Color) => de(c).filter((x) => x.enSumied).length
  return {
    total: a.length + sinLibrosN,
    sinLibros: sinLibrosN,
    pasan: de('verde').length, esperan: de('rojo').length, porConfirmar: de('ambar').length,
    pasanYa: ya('verde'), esperanYa: ya('rojo'), porConfirmarYa: ya('ambar'),
  }
}

/** La línea de arriba: «pueden pasar» dice cuántos ya están dentro y cuántos quedan; los demás, cuántos ya están. */
export function fraseDelResumen(r: Resumen): string {
  const ya = (n: number) => (n ? ` (${n} ya en Sumied)` : '')
  return [
    `${r.total} autónomo${r.total === 1 ? '' : 's'}`,
    `${r.pasan} pueden pasar${r.pasanYa ? ` (${r.pasanYa} ya en Sumied, quedan ${r.pasan - r.pasanYa})` : ''}`,
    `${r.esperan} usan algo que Sumied no hace${ya(r.esperanYa)}`,
    `${r.porConfirmar} por confirmar${ya(r.porConfirmarYa)}`,
    ...(r.sinLibros ? [`${r.sinLibros} sin libros en ERP10`] : []),
  ].join(' · ')
}

/** «Lo que hace falta»: una fila por situación con algún rojo, con quiénes y qué PR la cubre. */
export function loQueHaceFalta(a: readonly FilaCalculada[]): { clave: ClaveSemaforo; nombre: string; autonomos: { codigo: string; nombre: string | null }[]; cubre: string }[] {
  const r: ReturnType<typeof loQueHaceFalta> = []
  for (const c of CLAVES_SEMAFORO) {
    const quienes = a.filter((x) => x.estados.some((e) => e.clave === c && e.color === 'rojo')).map((x) => ({ codigo: x.fila.codigo, nombre: x.fila.nombre }))
    if (quienes.length) r.push({ clave: c, nombre: NOMBRE_SITUACION[c], autonomos: quienes, cubre: SOPORTE_SEMAFORO[c].cubre ?? 'sin fecha prevista' })
  }
  return r.sort((x, y) => y.autonomos.length - x.autonomos.length)
}

/** Las situaciones en ámbar de un autónomo que «No usa nada de lo que falta» marcaría «no» (no toca regimen ni las que no se pueden marcar). */
export const ambarMarcables = (estados: readonly Estado[]): SituacionMarcable[] =>
  estados.filter((e) => e.color === 'ambar' && e.clave !== 'regimen').map((e) => e.clave as SituacionMarcable)

/** «1, 22 78» o líneas: separa por coma, espacio o salto. */
export const separarCodigos = (t: string): string[] => t.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)

/** «Leídos 14: 12 bien, 2 fallaron (50: …; 99: …)» (regla 8). */
export function textoDeLectura(r: { codigo: string; bien: boolean; texto: string }[]): string {
  const mal = r.filter((x) => !x.bien)
  const cola = mal.length ? `, ${mal.length} fallaron (${mal.map((x) => `${x.codigo}: ${x.texto}`).join('; ')})` : ''
  return `Leídos ${r.length}: ${r.length - mal.length} bien${cola}`
}

export type ResultadoAnadir = { anadidos: number; ya_estaban: number; no_validos: string[]; sociedades?: number; de_baja?: number; fuera_de_erp10?: number }
export function textoDeAnadir(r: ResultadoAnadir): string {
  const saltadas = [
    r.sociedades ? `${r.sociedades} sociedad${r.sociedades === 1 ? '' : 'es'}` : '',
    r.de_baja ? `${r.de_baja} de baja` : '',
    r.fuera_de_erp10 ? `${r.fuera_de_erp10} que ya no salen de ERP10` : '',
  ].filter(Boolean)
  return `Añadidos ${r.anadidos}; ya estaban ${r.ya_estaban}${r.no_validos.length ? `; no válidos: ${r.no_validos.join(', ')}` : ''}${saltadas.length ? `; sin traer: ${saltadas.join(', ')}` : ''}`
}

/**
 * Los códigos que «Leer de ERP10» lee: los marcados; si no hay marcas, los que aún no se han leído o dieron error (así una
 * lectura cortada se retoma donde quedó) y, si ya están todos leídos, todos. Primero los nunca intentados a los que se les
 * lleva algo, luego los que fallaron y al final los nunca intentados sin obligaciones ni facturación (casi nunca tienen libros).
 */
export function codigosALeer(activos: readonly FilaCalculada[], marcados: ReadonlySet<string>): string[] {
  if (marcados.size) return [...marcados]
  const turno = (f: FilaAutonomo) => (f.error ? 1 : f.sinServicios ? 2 : 0)
  const pendientes = activos.filter((x) => !x.fila.leido_en || !!x.fila.error).map((x) => x.fila).sort((a, b) => turno(a) - turno(b)).map((f) => f.codigo)
  return pendientes.length ? pendientes : activos.map((x) => x.fila.codigo)
}

/** Los códigos preseleccionados: los primeros puestos que pueden pasar y aún no están en Sumied. */
export const preseleccion = (activos: readonly FilaCalculada[]): string[] =>
  activos.filter((x) => x.v.color === 'verde' && !x.enSumied).slice(0, PRESELECCION).map((x) => x.fila.codigo)

export const textoDeActividad = (f: FilaAutonomo): string => {
  const a = f.lectura?.actividad
  return a ? `${NOMBRE_TRAMO[a.tramo] ?? '—'} · ${a.movimientos} movimientos` : 'Sin leer'
}
