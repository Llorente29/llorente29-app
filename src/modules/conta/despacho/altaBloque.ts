// src/modules/conta/despacho/altaBloque.ts
//
// ALT7d · Las reglas de la pantalla «Alta en bloque» (ALT7_especificacion.md §7). PURAS: reciben lo que guardan ALT7a–c
// (conta_alta_bloque, conta_alta_bloque_item) y el semáforo, y devuelven textos y listas. Sin base, sin pantalla.
// Regla 7: el panel enseña todos los lotes y todos los ítems; nada se oculta.
import { diasDesde, NOMBRE_SITUACION, type FilaCalculada } from '@/modules/conta/despacho/semaforo'

/** Solo un límite de cordura (Julio 21/12: entran todos los que puedan; lo que no cabe una noche sigue la siguiente). */
export const TOPE_LOTE = 2000
/** Tramo de facturación «Más de 300.000 €» (semaforo.ts NOMBRE_TRAMO[6]): sin modalidad por defecto, la elige una persona. */
export const TRAMO_SIN_DEFECTO = 6

export type Modalidad = 'simplificada' | 'normal' | 'modulos'
export type EstadoLote = 'esperando' | 'en_marcha' | 'frenado' | 'acabado' | 'anulado'
export type EstadoItem = 'pendiente' | 'en_curso' | 'en_prueba' | 'en_salida' | 'saltado' | 'fallo' | 'anulado'

export type Lote = {
  id: string; estado: EstadoLote; n_items: number; ok_por_nombre: string; ok_en: string; ok_texto: string
  frenado_causa: string | null; frenado_n: number | null; frenado_en: string | null; acabado_en: string | null; creado_en: string
}
/** COM1 · `no_entran`: lo leído de ERP10 que no entró (entonces el paso no está hecho). */
export type Paso = { ok?: boolean; n?: number; no_entran?: number; avisos?: string[] }
export type Item = {
  id: string; lote_id: string; codigo: string; orden: number; regimen: Modalidad; estado: EstadoItem
  pasos: Partial<Record<'alta' | 'recibidas' | 'ingresos' | 'bienes', Paso>> | null
  causa: string | null; causa_texto: string | null; company_id: string | null
  cuadre_estado: string | null; cuadre_diferencias: number | null; en_salida_en: string | null
}

export const LOTE_ABIERTO: readonly EstadoLote[] = ['esperando', 'en_marcha', 'frenado']
export const hayLoteAbierto = (lotes: readonly Lote[]): boolean => lotes.some((l) => LOTE_ABIERTO.includes(l.estado))

export type Eleccion = {
  fila: FilaCalculada; facturas: number; aplazado: boolean
  /** Por qué no se puede marcar; vacío si se puede. */
  porQueNo: string
}

/** Por qué no se puede marcar. El color no deja a nadie fuera; desde el 28/12 (Julio), los de módulos tampoco se quedan fuera. */
export function porQueNoSePuede(x: FilaCalculada, hoy: Date): string {
  const f = x.fila
  if (!f.leido_en) return 'Sin leer de ERP10'
  if (f.error) return 'La última lectura de ERP10 falló'
  if (![1, 2, 3].includes(f.tipo_contabilidad ?? 0)) return 'ERP10 no dice si va en directa o en módulos'
  if ((diasDesde(f.leido_en, hoy) ?? 99) >= 30) return 'Leído hace 30 días o más: hay que volver a leerlo'
  return ''
}

/**
 * La lista para elegir: TODOS los que no están en Sumied (regla 7), más facturas del despacho esperando primero y después por código.
 */
export function paraElegir(activos: readonly FilaCalculada[], facturas: Readonly<Record<string, number>>, hoy: Date = new Date()): Eleccion[] {
  return activos.filter((x) => !x.enSumied)
    .map((x) => ({ fila: x, facturas: facturas[x.fila.codigo] ?? 0, aplazado: !!x.fila.aplazado_en, porQueNo: porQueNoSePuede(x, hoy) }))
    .sort((a, b) => b.facturas - a.facturas || a.fila.fila.codigo.localeCompare(b.fila.fila.codigo, 'es', { numeric: true }))
}

/** La cifra y su desglose, que suma exactamente la cifra (regla 9 del proyecto). */
export function resumenDeEleccion(l: readonly Eleccion[]): string {
  const despues = l.filter((e) => e.aplazado).length
  const no = l.filter((e) => !e.aplazado && e.porQueNo).length
  return `${l.length} fuera de Sumied: ${l.length - despues - no} se pueden marcar · ${no} todavía no · ${despues} para mirar después`
}

/** Lo que habrá que mirar de uno que no está en verde: lo que usa y Sumied no hace, y lo que falta confirmar. */
export function porMirar(x: FilaCalculada): string {
  const de = (c: 'rojo' | 'ambar') => x.estados.filter((e) => e.color === c).map((e) => NOMBRE_SITUACION[e.clave]).join(', ')
  const rojo = de('rojo'), ambar = de('ambar')
  return [rojo && `Sumied aún no lo hace: ${rojo}`, ambar && `por confirmar: ${ambar}`].filter(Boolean).join('; ')
}

/** Las modalidades que admite cada uno: módulos (2) y directa normal (3) las dice ERP10; en la directa simplificada (1) elige la persona. */
export const modalidades = (tipo: number | null | undefined): Modalidad[] => (tipo === 2 ? ['modulos'] : tipo === 3 ? ['normal'] : ['simplificada', 'normal'])
/** Modalidad por defecto: la que dice ERP10 o, en directa, simplificada; en el tramo de más de 300.000 € no hay valor por defecto (§7). */
export const modalidadPorDefecto = (tramo: number | undefined, tipo?: number | null): Modalidad | '' => {
  const m = modalidades(tipo)
  return m.length === 1 ? m[0] : tramo === TRAMO_SIN_DEFECTO ? '' : 'simplificada'
}
export const NOMBRE_MODALIDAD: Readonly<Record<Modalidad, string>> = { simplificada: 'Simplificada', normal: 'Normal', modulos: 'Módulos' }

/** La frase exacta que se confirma y que queda guardada con el OK (la misma que enseña la ventana). */
export const fraseDeConfirmacion = (n: number): string =>
  `Se darán de alta ${n} autónomo${n === 1 ? '' : 's'} en prueba, empezando enseguida (de 07:30 a 02:45; los que no quepan siguen los días siguientes): entran con sus facturas, otros gastos/ingresos, bienes y PDF, y no sale nada a ERP10. ` +
  'A las 03:00 se cuadran; los que cuadren al céntimo se quedan en prueba hasta que un administrador pulse «Pasar a salida real» (la salida a ERP10 no se enciende sola). Se para solo si más de 3 (o más del 10 %) fallan por lo mismo.'

export const textoDelBoton = (n: number): string => (n ? `Dar de alta ${n === 1 ? 'el marcado' : `los ${n} marcados`}` : 'Marca a quién dar de alta')

export const NOMBRE_ESTADO_LOTE: Record<EstadoLote, string> = {
  esperando: 'Esperando para empezar', en_marcha: 'En marcha', frenado: 'Parado', acabado: 'Acabado', anulado: 'Anulado',
}
export const NOMBRE_ESTADO_ITEM: Record<EstadoItem, string> = {
  pendiente: 'Esperando su turno', en_curso: 'Dándose de alta', en_prueba: 'En prueba', en_salida: 'En salida a ERP10', saltado: 'Saltado', fallo: 'Falló', anulado: 'Anulado',
}

const CAUSAS: Record<string, string> = {
  erp10_claves: 'las claves de ERP10 no valen', cuenta_demo: 'la cuenta es de demostración', ok_sin_permiso: 'quien dio el OK ya no es administrador',
  sin_cron_secret: 'falta la clave del proceso nocturno', base_caida: 'la base no contestó', erp10_tarde: 'ERP10 tardó más de 90 s',
  erp10_5xx: 'ERP10 dio un error de servidor', erp10_repetidas: 'ERP10 devolvió datos repetidos', erp10_no_existe: 'ese código no existe en ERP10',
  cortada: 'la noche se cortó a medias', ya_en_sumied: 'ya estaba en Sumied', nif_en_cuenta: 'su NIF ya está en la cuenta',
  territorio: 'su territorio no se puede dar de alta así', modalidad_600k: 'pasa de 600.000 € y necesita la modalidad normal', modulos: 'ERP10 lo lleva por módulos',
  cambio_desde_ok: 'cambió desde el OK',
}
/** La causa (catálogo cerrado de la base) en palabras. Lo que no está en el catálogo se explica por su familia, sin enseñar nada técnico. */
export function causaEnPalabras(causa: string | null, texto?: string | null): string {
  if (!causa) return ''
  if (CAUSAS[causa]) return CAUSAS[causa]
  if (/^propuesta_/.test(causa)) return 'ERP10 no dio lo necesario para proponer el alta'
  if (/^alta_/.test(causa)) return `el alta falló (ref. ${causa.slice(5)})`
  if (/^traer_recibidas_fuera$/.test(causa)) return texto?.trim() || 'hay compras de ERP10 que no han entrado'
  const t = /^traer_(recibidas|ingresos|bienes)_/.exec(causa)
  if (t) return `no se pudieron traer ${t[1] === 'recibidas' ? 'las recibidas' : t[1] === 'ingresos' ? 'las emitidas y otros ingresos' : 'los bienes'}`
  if (/^cuadre_/.test(causa)) return 'el cuadre de la noche no se pudo hacer'
  return texto?.trim() || causa
}

/** «Parado: 4 fallaron por “ERP10 tardó más de 90 s” · Seguir» (el «Seguir» es el botón). */
export const textoDelFreno = (l: Pick<Lote, 'frenado_causa' | 'frenado_n'>): string =>
  `Parado: ${l.frenado_n ?? 0} fallaron por “${causaEnPalabras(l.frenado_causa)}”`

/** Recuentos del lote por estado de ítem, con su nombre, sin ocultar ninguno que tenga algo. */
export function recuentos(items: readonly Pick<Item, 'estado'>[]): string {
  const orden: EstadoItem[] = ['pendiente', 'en_curso', 'en_prueba', 'en_salida', 'saltado', 'fallo', 'anulado']
  const partes = orden.map((e) => [e, items.filter((i) => i.estado === e).length] as const).filter(([, n]) => n > 0)
  return partes.length ? partes.map(([e, n]) => `${n} ${NOMBRE_ESTADO_ITEM[e].toLowerCase()}`).join(' · ') : 'Sin ítems'
}

const ORDEN_PASOS = ['alta', 'recibidas', 'ingresos', 'bienes'] as const
const NOMBRE_PASO: Record<(typeof ORDEN_PASOS)[number], string> = { alta: 'el alta', recibidas: 'las recibidas', ingresos: 'las emitidas y otros ingresos', bienes: 'los bienes' }
/** El paso en el que está un ítem en curso: el primero sin hacer. */
export function pasoActual(i: Pick<Item, 'estado' | 'pasos'>): string {
  if (i.estado === 'pendiente') return 'Aún no ha empezado'
  const p = i.pasos ?? {}
  const falta = ORDEN_PASOS.find((k) => p[k]?.ok !== true)
  if (!falta) return 'Todos los pasos hechos'
  return i.estado === 'en_curso' ? `Trayendo ${NOMBRE_PASO[falta]}` : `Falta ${NOMBRE_PASO[falta]}`
}

/** «recibidas 964 · emitidas y otros ingresos 168 · bienes 1» (solo los pasos hechos; son recuentos, sin importes). */
export function documentosTraidos(pasos: Item['pasos']): string {
  const p = pasos ?? {}
  const t: string[] = []
  if (p.recibidas?.no_entran) t.push(`recibidas ${p.recibidas.n ?? 0} (${p.recibidas.no_entran} sin entrar)`)
  else if (p.recibidas?.ok) t.push(`recibidas ${p.recibidas.n ?? 0}`)
  if (p.ingresos?.ok) t.push(`emitidas y otros ingresos ${p.ingresos.n ?? 0}`)
  if (p.bienes?.ok) t.push(`bienes ${p.bienes.n ?? 0}`)
  return t.length ? t.join(' · ') : 'Nada traído aún'
}

/** El cuadre de la primera noche (§7). */
export function textoDelCuadre(i: Pick<Item, 'cuadre_estado' | 'cuadre_diferencias'>): string {
  if (i.cuadre_estado === 'cuadra') return 'Cuadra al céntimo'
  if (i.cuadre_estado === 'no_cuadra') { const n = i.cuadre_diferencias ?? 0; return `${n} diferencia${n === 1 ? '' : 's'}` }
  if (i.cuadre_estado === 'no_se_pudo') return 'No se pudo cuadrar'
  return 'Aún sin cuadrar'
}

/** «PDF 12 de 14» (los «sin PDF en ERP10» cuentan como resueltos y no son fallo). */
export function textoDePdf(p: { total: number; resueltos: number; sinPdf: number } | undefined): string {
  if (!p || p.total === 0) return 'Sin PDF que traer'
  return `PDF ${p.resueltos} de ${p.total}${p.sinPdf ? ` (${p.sinPdf} sin PDF en ERP10)` : ''}`
}

/** El texto de «Ajustes › Salida a ERP10» de una empresa en prueba (§7). */
export const textoEnPrueba = (fecha: string): string =>
  `En prueba (alta en bloque del ${fecha}): no sale nada a ERP10 hasta que cuadre al céntimo.`

/** Los ítems de un lote, en su orden. */
export const itemsDe = (items: readonly Item[], lote: string): Item[] => items.filter((i) => i.lote_id === lote).sort((a, b) => a.orden - b.orden)
