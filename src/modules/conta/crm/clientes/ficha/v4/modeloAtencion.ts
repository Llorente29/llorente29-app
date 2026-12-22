// src/modules/conta/crm/clientes/ficha/v4/modeloAtencion.ts
//
// Ficha v4 · PR 2 · «Necesita atención», regla (a) de docs/conta/crm/ficha_v4_diseno.md. Lo PURO, sin React ni base: se
// prueba en tests/unit/modules/conta/crm/fichaV4.test.ts.
//
// ENTRA lo que el despacho ha detectado y que impide o pone en riesgo algo:
//   0. Plazo legal vencido o en riesgo (de conta_crm_obligaciones_cliente): sin presentar y fuera de plazo, o que vence en 3
//      días o menos. SIEMPRE urgente y SIEMPRE el primero: los vencidos del más antiguo al más reciente y después los que
//      están en riesgo, del más cercano al más lejano. Su botón lleva a Obligaciones.
//   1–4. Los de FD9 (bloqueo, discrepancia, espera vencida) y la deuda vencida (Debe > 0), que entra sola salvo si el cliente
//      está suspendido (ya está en la banda). Con la deuda como aviso, el de «recibo devuelto» de FD9 no se repite.
// GRAVEDAD: urgente (rojo), por revisar (ámbar) y de aviso (gris). ORDEN: plazos legales; por gravedad; por fecha límite, la
// más cercana primero; sin fecha, el más antiguo primero.
// REGLA 7: ordena, no esconde. Se ven los tres primeros y la fila «N más · x por revisar · y de aviso» los enseña todos. Lo
// pospuesto sale de la cuenta hasta su fecha, pero sigue a la vista en su propio desplegable, con quién, hasta cuándo y por qué.
// POSPONER: 1 día, 7 días o hasta una fecha, con motivo; lo urgente, 7 días como mucho (la base lo comprueba también).
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { etiquetaPeriodo, type FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import type { AvisoPintado, TonoAviso } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'

export type Gravedad = 'urgente' | 'revisar' | 'aviso'

/** Una fila de conta_crm_ficha_primera.pospuestos (los vivos: hasta > hoy). */
export interface FilaPospuesto {
  id: string; aviso_id: string; clave: string; hasta: string; urgente: boolean; motivo: string; por_nombre: string | null; at: string
}

export interface ItemAtencion {
  llave: string
  avisoId: string
  clave: string
  gravedad: Gravedad
  titulo: string
  texto: string
  origen: string
  principal: { etiqueta: string; ir: string } | null
  /** La fecha límite (plazo, caducidad…) o, sin ella, la de cuando empezó: ordena dentro de cada gravedad. */
  fecha: string | null
  plazo: 'vencido' | 'riesgo' | null
  /** El aviso de FD9 del que sale (para «Ya está…»), si sale de uno. */
  fd9: AvisoPintado | null
  /** Un teléfono para «Llamar» junto al botón principal (la deuda, si la ficha tiene teléfono: telefonoDe, regla 30). */
  llamar?: string | null
  pospuesto: FilaPospuesto | null
}

export const VISIBLES_ATENCION = 3
export const DIAS_RIESGO = 3
export const MAX_DIAS_URGENTE = 7
export const MAX_DIAS_POSPONER = 90
const PESO: Record<Gravedad, number> = { urgente: 0, revisar: 1, aviso: 2 }
export const NOMBRE_GRAVEDAD: Record<Gravedad, { uno: string; varios: string }> = {
  urgente: { uno: 'urgente', varios: 'urgentes' }, revisar: { uno: 'por revisar', varios: 'por revisar' }, aviso: { uno: 'de aviso', varios: 'de aviso' },
}

export const gravedadDeTono = (t: TonoAviso): Gravedad => (t === 'rojo' ? 'urgente' : t === 'ambar' ? 'revisar' : 'aviso')

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const euros = (cent: number) => `${(cent / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** «del 3T», «de noviembre», «de 2026»: el periodo de una obligación, en corto, para la frase del aviso. */
export function periodoCorto(f: Pick<FilaVence, 'cadence' | 'periodo' | 'ejercicio'>): string {
  if (f.cadence === 'annual') return `de ${f.ejercicio}`
  const e = etiquetaPeriodo(f.cadence, f.periodo, f.ejercicio).replace(` ${f.ejercicio}`, '')
  return f.cadence === 'monthly' ? `de ${e.toLowerCase()}` : `del ${e}`
}

/** 0 · Los plazos legales vencidos o en riesgo, ya en su orden (vencidos, del más antiguo; en riesgo, del más cercano). */
export function avisosDePlazo(filas: readonly FilaVence[]): ItemAtencion[] {
  const abiertas = filas.filter((f) => (f.estado === 'pendiente' || f.estado === 'preparada') && f.presentacion && f.dias != null)
  const vencidas = abiertas.filter((f) => f.atrasada || (f.dias ?? 0) < 0).sort((a, b) => (a.presentacion ?? '').localeCompare(b.presentacion ?? ''))
  const riesgo = abiertas.filter((f) => !f.atrasada && (f.dias ?? 99) >= 0 && (f.dias ?? 99) <= DIAS_RIESGO)
    .sort((a, b) => (a.presentacion ?? '').localeCompare(b.presentacion ?? ''))
  const item = (f: FilaVence, plazo: 'vencido' | 'riesgo'): ItemAtencion => {
    const d = f.dias ?? 0
    const cuando = plazo === 'vencido' ? `está fuera de plazo desde hace ${plural(-d || 1, 'día', 'días')}`
      : d === 0 ? 'vence hoy y no está presentado' : d === 1 ? 'vence mañana y no está presentado' : `vence en ${d} días y no está presentado`
    const clave = `${f.form_code}:${f.ejercicio}:${f.periodo}`
    return {
      llave: `plazo_legal:${clave}`, avisoId: 'plazo_legal', clave, gravedad: 'urgente', plazo,
      titulo: `El ${f.form_code} ${periodoCorto(f)} ${cuando}`,
      // Corto, como la maqueta: cuándo venció o vence y qué pasa si no.
      texto: plazo === 'vencido'
        ? `Venció el ${diaMes(f.presentacion!)} · cada mes que pasa suma recargo`
        : `Vence el ${diaMes(f.presentacion!)} · sin presentar`,
      origen: 'Calendario de Obligaciones (AEAT)', principal: { etiqueta: `Abrir el ${f.form_code}`, ir: 'obligaciones' },
      fecha: f.presentacion, fd9: null, pospuesto: null,
    }
  }
  return [...vencidas.map((f) => item(f, 'vencido')), ...riesgo.map((f) => item(f, 'riesgo'))]
}

const diaMes = (iso: string) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}` }

/**
 * 2 · La deuda vencida, como aviso. Urgente con más de 30 días; si no, de aviso. Sin deuda, o con el cliente suspendido
 * (la deuda ya está en la banda), no entra.
 */
export function avisoDeDeuda(a: { debeCent: number | null; diasDeuda: number | null; suspendido: boolean; devueltos: number | null; telefono?: string | null }): ItemAtencion | null {
  if (a.suspendido || a.debeCent == null || a.debeCent <= 0) return null
  const vieja = a.diasDeuda != null && a.diasDeuda > 30
  const de = a.devueltos ? ` de ${plural(a.devueltos, 'cuota devuelta', 'cuotas devueltas')}` : ''
  return {
    llave: 'deuda:vencida', avisoId: 'deuda', clave: 'vencida', gravedad: vieja ? 'urgente' : 'aviso', plazo: null,
    titulo: `Debe ${euros(a.debeCent)}${de}`,
    // Dice solo lo que la ficha ofrece: ver los cobros y, si hay teléfono, llamar. El enlace de pago no se manda desde aquí
    // (cobros es de la cuenta A y nada sale a clientes sin el visto bueno de Julio).
    texto: `${vieja ? 'Lleva más de 30 días sin pagar' : 'Vencido y sin cobrar'} · revisa los cobros${a.telefono ? ' o llama' : ''}`,
    origen: 'Recibos del despacho', principal: { etiqueta: 'Ver cobros', ir: 'cobros' }, fecha: null, fd9: null, pospuesto: null, llamar: a.telefono ?? null,
  }
}

/** Lo que se usa de un trámite (Tramite de modeloTramites.ts). */
export interface TramiteAtencion { id: string; titulo: string; embudo: string; estado: string; paso: string | null; desde: string | null; dias: number | null; parado: boolean | null; diasMax?: number | null }
/** Un trámite abierto lleva más de esto en su paso sin plazo propio del embudo: espera vencida. */
export const DIAS_TRAMITE_PARADO = 30

/**
 * 4 · Datos reales (19/12) · Los trámites abiertos. Con un cliente real recién importado, «Necesita atención» no salía
 * aunque tenía siete trámites vivos. La espera vencida (parado más de lo que dice su paso o, sin plazo, más de 30 días) es
 * «por revisar»; el resto, «de aviso», que ordena detrás (regla 7: no se esconden). Su botón lleva a Trámites.
 */
/** ¿Lleva más de lo que dice su paso (o, sin plazo, más de 30 días)? Los días salen de MOVED_TIME (V1). */
export const tramiteParado = (t: TramiteAtencion): boolean => t.estado === 'abierto' && (t.parado ?? (t.dias != null && t.dias > DIAS_TRAMITE_PARADO))

// 19/12 (coordinadora, opción b) · «Necesita atención» es solo lo que urge: entran los trámites PARADOS. Los que van al día
// salen como sugerida «Avanzar…» (modeloLado.ts) y su cuenta, en el pie («N trámites abiertos en curso»): no se pierden.
export function avisosDeTramites(ts: readonly TramiteAtencion[]): ItemAtencion[] {
  // Revisión 2 (20/12) · Solo entran los parados (tramiteParado): cada fila es una espera vencida, sin rama «de aviso».
  return ts.filter(tramiteParado).map((t): ItemAtencion => ({
    llave: `tramite:${t.id}`, avisoId: 'tramite', clave: t.id, gravedad: 'revisar', plazo: null,
    titulo: `«${t.titulo}» lleva ${plural(t.dias ?? 0, 'día', 'días')}${t.paso ? ` en «${t.paso}»` : ''}`,
    // Revisión 4 · El mismo detalle y el mismo origen que el aviso de FD9 (modeloAvisos.ts), venga de donde venga.
    texto: t.diasMax != null ? `Plazo vencido: su paso da ${plural(t.diasMax, 'día', 'días')}` : `Espera vencida: más de ${DIAS_TRAMITE_PARADO} días`,
    origen: 'Trámites', principal: { etiqueta: 'Ver trámite', ir: 'tramites' }, fecha: t.desde, fd9: null, pospuesto: null,
  }))
}

/**
 * QUITAR cuando la 0750 esté en producción (y, con la fusión, en staging): entonces FD9 ya cuenta desde MOVED_TIME y esto
 * sobra.
 *
 * Revisión 2 (20/12, regla 30) · El aviso «Trámite parado» de FD9 con la vara de la ficha (useTramitesFicha: MOVED_TIME de
 * Bitrix24, si no paso_desde; y dias_max de su paso). Una base sin la 0750 (staging desde una rama, o el rato entre el real y
 * el despliegue) cuenta desde paso_desde: el mismo trámite diría dos cifras. Revisión 3: no solo los días; si la ficha dice
 * que el trámite NO está parado, el aviso de FD9 sale (si no, entraba en «Necesita atención» uno que la ficha da por al día).
 * Lo descartado se queda (es historial). Si el servidor y la ficha no coinciden, se dice en la consola.
 */
/** Una vez por trámite y cifras: el useMemo de la atención vuelve a pasar y no se repite en la consola. */
const YA_AVISADOS = new Set<string>()
export function conDiasDeLaFicha<F extends { aviso_id: string; clave: string; fecha: string | null; datos: Record<string, unknown> | null; descarte?: unknown }>(
  filas: readonly F[], ts: readonly TramiteAtencion[]): F[] {
  const por = new Map(ts.filter((t) => t.dias != null).map((t) => [t.id, t]))
  const out: F[] = []
  for (const f of filas) {
    const t = f.aviso_id === 'tramite_parado' ? por.get(f.clave) : undefined
    if (!t) { out.push(f); continue }
    const diasServidor = f.datos?.dias == null || f.datos.dias === '' ? NaN : Number(f.datos.dias)
    const k = `${t.id}:${diasServidor}:${t.dias}`
    if (Number.isFinite(diasServidor) && diasServidor !== t.dias && !YA_AVISADOS.has(k)) {
      YA_AVISADOS.add(k)
      console.warn(`Ficha · el aviso «Trámite parado» de la base dice ${diasServidor} días para el trámite ${t.id} y la ficha, ${t.dias} (MOVED_TIME de Bitrix24). Se enseñan los de la ficha.`)
    }
    if (!tramiteParado(t) && !f.descarte) continue
    out.push({ ...f, fecha: t.desde ? hoyEnMadrid(new Date(t.desde)) : f.fecha, datos: { ...(f.datos ?? {}), dias: t.dias } })
  }
  return out
}

/** 1–4 · Un aviso de FD9 como fila de «Necesita atención». */
export const deFd9 = (a: AvisoPintado): ItemAtencion => ({
  llave: a.llave, avisoId: a.avisoId, clave: a.clave, gravedad: gravedadDeTono(a.tono), titulo: a.titulo, texto: a.texto, origen: a.origen,
  principal: a.principal, fecha: a.fecha, plazo: null, fd9: a, pospuesto: null,
})

/** Plazos primero (en su orden); después por gravedad, fecha (la más cercana o la más antigua primero) y llave. */
export function ordenarAtencion(xs: readonly ItemAtencion[]): ItemAtencion[] {
  const plazos = xs.filter((x) => x.plazo)
  const resto = xs.filter((x) => !x.plazo)
    .sort((a, b) => PESO[a.gravedad] - PESO[b.gravedad] || (a.fecha ?? '9999').localeCompare(b.fecha ?? '9999') || a.llave.localeCompare(b.llave))
  const orden = (p: ItemAtencion['plazo']) => (p === 'vencido' ? 0 : 1)
  return [...[...plazos].sort((a, b) => orden(a.plazo) - orden(b.plazo) || (a.fecha ?? '').localeCompare(b.fecha ?? '')), ...resto]
}

export interface Atencion {
  /** Los tres primeros, a la vista. */
  arriba: ItemAtencion[]
  /** El resto, tras la fila «N más · …» (regla 7: se ven todos al pulsarla). */
  mas: ItemAtencion[]
  /** Los pospuestos: fuera de la cuenta, a la vista en su desplegable. */
  pospuestos: ItemAtencion[]
  /** Los descartados de FD9 («Ya está…»), aparte y a la vista, como hasta ahora. */
  descartados: AvisoPintado[]
  total: number
  urgentes: number
  /** El recuento por gravedad de «mas», para la fila «12 más · 7 por revisar · 5 de aviso». */
  resto: { gravedad: Gravedad; n: number }[]
  /** El primero lleva el fondo tintado y el botón principal solo si es urgente y el cliente no está suspendido. */
  protagonista: string | null
}

/** Reúne todo, aparta lo pospuesto y lo descartado, ordena y reparte. */
export function repartirAtencion(a: {
  fd9: readonly AvisoPintado[]; vencimientos: readonly FilaVence[] | null; deuda: ItemAtencion | null; pospuestos: readonly FilaPospuesto[]
  suspendido: boolean; visibles?: number; tramites?: readonly TramiteAtencion[]
}): Atencion {
  const vivosFd9 = a.fd9.filter((x) => !x.descarte && !(a.deuda && x.avisoId === 'devuelto'))
  const todos = [...avisosDePlazo(a.vencimientos ?? []), ...(a.deuda ? [a.deuda] : []), ...vivosFd9.map(deFd9),
    // Un trámite parado ya lo avisa FD9 (tramite_parado, con su «Ya ha avanzado»): no se cuenta dos veces. Cuenta también el descartado.
    ...avisosDeTramites(a.tramites ?? []).filter((t) => !a.fd9.some((x) => x.avisoId === 'tramite_parado' && x.clave === t.clave))]
  const pos = new Map(a.pospuestos.map((p) => [`${p.aviso_id}:${p.clave}`, p]))
  const vivos: ItemAtencion[] = []
  const pospuestos: ItemAtencion[] = []
  for (const x of todos) {
    const p = pos.get(x.llave)
    if (p) pospuestos.push({ ...x, pospuesto: p }); else vivos.push(x)
  }
  const ordenados = ordenarAtencion(vivos)
  const n = a.visibles ?? VISIBLES_ATENCION
  const mas = ordenados.slice(n)
  const resto = (['urgente', 'revisar', 'aviso'] as Gravedad[]).map((g) => ({ gravedad: g, n: mas.filter((x) => x.gravedad === g).length })).filter((x) => x.n > 0)
  const primero = ordenados[0]
  return {
    arriba: ordenados.slice(0, n), mas, pospuestos: ordenarAtencion(pospuestos), descartados: a.fd9.filter((x) => !!x.descarte),
    total: ordenados.length, urgentes: ordenados.filter((x) => x.gravedad === 'urgente').length, resto,
    protagonista: primero && primero.gravedad === 'urgente' && !a.suspendido ? primero.llave : null,
  }
}

/** «12 más · 7 por revisar · 5 de aviso». */
export function fraseResto(mas: number, resto: Atencion['resto']): string {
  return [`${mas} más`, ...resto.map((r) => `${r.n} ${r.n === 1 ? NOMBRE_GRAVEDAD[r.gravedad].uno : NOMBRE_GRAVEDAD[r.gravedad].varios}`)].join(' · ')
}

/** Suma días a un día «AAAA-MM-DD» (sin horas: no le afecta el cambio de hora). */
export function masDias(dia: string, n: number): string {
  const [y, m, d] = dia.split('-').map(Number)
  const f = new Date(Date.UTC(y, m - 1, d + n))
  return f.toISOString().slice(0, 10)
}

/** Las opciones de «Posponer este aviso» y la fecha máxima del «Hasta una fecha…». */
export function opcionesPosponer(hoy: string, urgente: boolean): { uno: string; siete: string; max: string; min: string } {
  return { uno: masDias(hoy, 1), siete: masDias(hoy, 7), min: masDias(hoy, 1), max: masDias(hoy, urgente ? MAX_DIAS_URGENTE : MAX_DIAS_POSPONER) }
}

/** Lo que valida la pantalla antes de mandarlo (la base lo vuelve a comprobar). Null = vale. */
export function posponerValido(a: { hoy: string; hasta: string; urgente: boolean; motivo: string }): string | null {
  const t = a.motivo.trim()
  if (t.length < 3) return 'Escribe por qué lo pospones (al menos 3 letras).'
  if (t.length > 200) return 'El motivo va en 200 letras como mucho.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.hasta) || a.hasta <= a.hoy) return 'Elige una fecha a partir de mañana.'
  const max = masDias(a.hoy, a.urgente ? MAX_DIAS_URGENTE : MAX_DIAS_POSPONER)
  if (a.hasta > max) return a.urgente ? `Un aviso urgente se pospone 7 días como mucho (hasta el ${diaMes(max)}).` : 'Un aviso se pospone 90 días como mucho.'
  return null
}

/** Días desde la deuda más antigua (las fechas de sus cuotas devueltas) hasta hoy. Null si no hay fechas. */
export function diasDeLaDeuda(fechas: readonly string[], hoy: string): number | null {
  const vieja = [...fechas].filter((f) => /^\d{4}-\d{2}-\d{2}/.test(f)).sort()[0]
  if (!vieja) return null
  return Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${vieja.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
}
