// src/modules/conta/crm/clientes/ficha/alta/modelo.ts
//
// El alta de un cliente ganado, en su ficha: los pasos y en cuál está, cómo se cuenta cada uno y el mensaje con su enlace. Núcleo puro:
// tests/unit/modules/conta/crm/alta/modelo.test.ts. Lo lee conta_alta_de_cliente (20261226T2100_3b4gtr_alta_del_cliente_ganado.sql).
import type { Identificacion, QuePapel } from '../../../../../../../supabase/functions/_shared/identificacion/datos'

export type EstadoAlta = 'esperando' | 'enviado' | 'identificado' | 'rechazado'
export type Riesgo = 'bajo' | 'normal' | 'alto'
export type Comprobacion = 'titulares' | 'sanciones'
export interface LineaCuota { nombre: string; periodo: 'mes' | 'anio'; importe: number; con_iva: boolean; desde: string; modo: 'cuota' | 'a_mano' | 'puesta'; porque: string | null }
export interface PapelAlta { id: string; que: QuePapel; nombre: string; tipo: string; bytes: number; ruta: string; subido_at: string }
export interface Alta {
  id: string; estado: EstadoAlta; puedo: boolean; cliente_nuevo: boolean; empresa: string
  presupuesto: { referencia: string; concepto: string; importe_cent: number; pagado_cent: number | null; metodo: string | null; aceptado_at: string | null }
  pagado_at: string | null; enviado_at: string | null; abierto_at: string | null; caduca_at: string; decidido_at: string | null; decidido_por: string | null; se_le_pide: string | null
  /** Vale la identificación de otra alta suya, que aún no toca revisar. */
  vale_la_de: boolean; revisar_el: string | null
  /** Con cuota_at, lo puesto; sin él, lo que se pondría hoy. */
  cuota: LineaCuota[]; cuota_at: string | null; cuota_fallo: string | null
  tareas: { id: string; titulo: string; total: number; hechas: number } | null
  /** Solo para quien puede revisarla. */
  token?: string; correo?: string | null; datos?: (Identificacion & { nif_de_otro?: boolean; iban_final?: string | null; respuesta?: string }) | null
  comprobaciones?: Partial<Record<Comprobacion, { resultado: string; at: string; quien: string | null }>>; riesgo?: Riesgo | null; riesgo_porque?: string | null
  historia?: { at: string; que: string; quien: string | null }[]; papeles?: PapelAlta[]
}

const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «enero de 2027», de «2027-01-01». */
export const mesDe = (ymd: string) => `${MESES[Number(ymd.slice(5, 7)) - 1]} de ${ymd.slice(0, 4)}`
/** «26 de diciembre de 2026», de un día suelto (sin hora: no se convierte de zona). */
export const diaDe = (ymd: string) => `${Number(ymd.slice(8, 10))} de ${mesDe(ymd)}`
export const euros = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions)} €`
const METODO: Readonly<Record<string, string>> = { tarjeta: 'con tarjeta', bizum: 'con Bizum', transferencia: 'por transferencia', efectivo: 'en efectivo' }

export type Marca = 'hecho' | 'ahora' | 'espera' | 'no'
export interface PasoAlta { id: 'acepta' | 'paga' | 'identifica' | 'cuota' | 'tareas'; titulo: string; dice: string; marca: Marca }

/** El pago, contado: «108,90 € con tarjeta el 26 de diciembre». */
export const comoPago = (a: Alta): string | null => (a.pagado_at ? [euros((a.presupuesto.pagado_cent ?? a.presupuesto.importe_cent) / 100), METODO[a.presupuesto.metodo ?? ''], `el ${dia(a.pagado_at)}`].filter(Boolean).join(' ') : null)

export function pasosDe(a: Alta): PasoAlta[] {
  const bien = a.estado === 'identificado', no = a.estado === 'rechazado', solas = a.cuota.filter((l) => l.modo === 'cuota'), aMano = a.cuota.filter((l) => l.modo === 'a_mano').length, puestas = a.cuota.length - solas.length - aMano
  const pasos: PasoAlta[] = [
    { id: 'acepta', titulo: 'Presupuesto aceptado', dice: `${a.presupuesto.referencia}: ${a.presupuesto.concepto}`, marca: 'hecho' },
    { id: 'paga', titulo: a.pagado_at ? 'Primer pago recibido' : 'Primer pago', dice: comoPago(a) ?? 'Aún no ha pagado.', marca: a.pagado_at ? 'hecho' : no ? 'no' : 'ahora' },
    { id: 'identifica', titulo: 'Identificación', marca: bien ? 'hecho' : no ? 'no' : 'ahora',
      dice: bien ? (a.vale_la_de ? `Ya estaba hecha. Se vuelve a revisar el ${diaDe(a.revisar_el!)}.` : `${a.decidido_por ? `La dio por buena ${a.decidido_por}` : 'Dada por buena'}${a.decidido_at ? ` el ${dia(a.decidido_at)}` : ''}. Se vuelve a revisar el ${diaDe(a.revisar_el!)}.`)
        : no ? `No se sigue adelante${a.decidido_por ? `. Lo decidió ${a.decidido_por}` : ''}${a.decidido_at ? ` el ${dia(a.decidido_at)}` : ''}.`
        : a.estado === 'enviado' ? `Mandó sus datos el ${dia(a.enviado_at!)}. Falta revisarlos.`
        : a.se_le_pide ? `Se le ha pedido algo más: «${a.se_le_pide}»`
        : a.abierto_at ? `Ha abierto el enlace, pero aún no ha mandado sus datos.` : 'Aún no ha abierto el enlace.' },
  ]
  if (a.cuota.length) {
    pasos.push({ id: 'cuota', titulo: 'Cuota', marca: no ? 'no' : a.cuota_at ? (aMano ? 'ahora' : 'hecho') : a.cuota_fallo ? 'ahora' : 'espera',
      dice: no ? 'No se le ha puesto ninguna.' : a.cuota_at
        ? [solas.length ? `Empieza en ${mesDe(solas.map((l) => l.desde).sort()[0])}.` : null, aMano ? `${aMano === 1 ? 'Una línea hay que ponerla' : `${aMano} líneas hay que ponerlas`} a mano.` : null, puestas ? (solas.length ? 'El resto la pusisteis a mano.' : 'La pusisteis a mano.') : null].filter(Boolean).join(' ')
        : a.cuota_fallo ?? 'En espera. No se cobra nada hasta que haya pagado y esté identificado.' })
  }
  if (a.tareas) {
    const t = a.tareas, todas = t.total > 0 && t.hechas === t.total
    pasos.push({ id: 'tareas', titulo: 'Tareas del alta', dice: `${t.hechas} de ${t.total} hechas${bien || no || todas ? '' : '. Esperan a la identificación'}.`, marca: no ? 'no' : todas ? 'hecho' : bien ? 'ahora' : 'espera' })
  }
  return pasos
}

/** Con algo por hacer sale arriba, en Actividad; acabada, solo en «Datos y contrato». Las tareas no la retienen: ya tienen su sitio. */
export const pendiente = (a: Alta): boolean => a.estado !== 'rechazado' && pasosDe(a).some((p) => p.id !== 'tareas' && p.marca !== 'hecho')
export function resumenDe(a: Alta): { texto: string; tono: 'verde' | 'ambar' | 'azul' | 'rojo' } {
  const p = pasosDe(a), hechos = p.filter((x) => x.marca === 'hecho').length
  if (a.estado === 'rechazado') return { texto: 'No se sigue', tono: 'rojo' }
  if (a.estado === 'enviado') return { texto: 'Por revisar', tono: 'ambar' }
  return pendiente(a) ? { texto: `En alta, ${hechos} de ${p.length}`, tono: 'azul' } : { texto: 'Identificado', tono: 'verde' }
}

/** Lo que falta para poder darlo por identificado, o null. La base lo vuelve a mirar. */
export function faltaPara(a: Alta, riesgo: Riesgo | null, porque: string): string | null {
  if (a.datos?.nif_de_otro) return 'Ese NIF ya es de otro cliente: únelos antes.'
  if (a.datos?.tipo === 'empresa' && !a.comprobaciones?.titulares) return 'Falta apuntar lo que dice el registro de titularidades reales.'
  if (!a.comprobaciones?.sanciones) return 'Falta apuntar si está en las listas de sanciones.'
  if (!riesgo) return 'Elige el riesgo.'
  return porque.trim() ? null : 'Escribe por qué ese riesgo.'
}

export const enlaceDe = (origen: string, token: string) => `${origen}/identificarme.html#${token}`
export const mensajeDe = (a: Alta, url: string): string => (a.se_le_pide
  ? `Hola:\n\nPara completar tu alta nos falta esto:\n${a.se_le_pide}\n\nPuedes contestarnos y subirlo aquí:\n${url}\n\nUn saludo,\n${a.empresa}`
  : `Hola:\n\nGracias por confiar en nosotros. Antes de empezar, la ley nos pide saber quién eres. Son unos cinco minutos y puedes hacerlo desde el móvil, con tu DNI a mano:\n${url}\n\nEn cuanto lo revisemos nos ponemos con lo tuyo.\n\nUn saludo,\n${a.empresa}`)
