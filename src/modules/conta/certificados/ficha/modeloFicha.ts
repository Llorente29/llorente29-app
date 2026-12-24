// FD15 · «Certificados y notificaciones» de la ficha del cliente (§4.13): lo que pinta la sección, sin red ni pantalla.
// Los datos son los de conta_cyn_ficha (20261211T2125_crt01_certificados): certificados, apoderamientos, servicio y
// notificaciones. Los días se cuentan en hora de Madrid (regla 4) con diasHasta de certificados/modelo.ts.
import { diasHasta, fecha, ESTADOS, PARA, ORGANISMOS_APODERAMIENTO, TIPOS_NOTIFICACION, type Apoderamiento, type Certificado, type FichaCliente } from '@/modules/conta/certificados/modelo'
import type { TonoChip } from '@/modules/conta/crm/piel/Piel'

export interface FilaEstado { id: string; que: string; estado: string; tono: TonoChip; dato: string; urgente: boolean }

/** Un certificado ya dado de baja no cuenta: el vigente con la fecha más cercana es «el» certificado. */
export function certificadoVigente(cs: readonly Certificado[]): Certificado | null {
  return [...cs].filter((c) => !c.baja).sort((a, b) => a.caduca_el.localeCompare(b.caduca_el))[0] ?? null
}

export function filaCertificado(c: Certificado | null, ahora: Date): FilaEstado {
  if (!c) return { id: 'certificado', que: 'Certificado de la sociedad', estado: 'Sin dato', tono: 'gris', dato: 'No hay ningún certificado apuntado', urgente: false }
  const q = diasHasta(c.caduca_el, ahora)
  if (q < 0) return { id: 'certificado', que: 'Certificado de la sociedad', estado: 'Caducado', tono: 'rojo', dato: `Caducó el ${fecha(c.caduca_el)}`, urgente: true }
  if (q < 30) return { id: 'certificado', que: 'Certificado de la sociedad', estado: q === 0 ? 'Caduca hoy' : `Caduca en ${q} ${q === 1 ? 'día' : 'días'}`, tono: 'ambar', dato: `Caduca el ${fecha(c.caduca_el)}`, urgente: false }
  return { id: 'certificado', que: 'Certificado de la sociedad', estado: 'Vigente', tono: 'verde', dato: `Caduca el ${fecha(c.caduca_el)}`, urgente: false }
}

export function filaVigilancia(f: FichaCliente): FilaEstado {
  return f.servicio.vigilancia
    ? { id: 'vigilancia', que: 'Vigilancia (AEAT y DEHú)', estado: 'Contratada', tono: 'verde', dato: f.servicio.vigilancia_desde ? `Desde el ${fecha(f.servicio.vigilancia_desde)}` : 'Vigilando sus buzones', urgente: false }
    : { id: 'vigilancia', que: 'Vigilancia (AEAT y DEHú)', estado: 'No contratada', tono: 'gris', dato: 'Nadie vigila sus buzones', urgente: false }
}

const vigente = (a: Apoderamiento, ahora: Date) => a.estado === 'vigente' && (!a.hasta || diasHasta(a.hasta, ahora) >= 0)

export function filaApoderamiento(as: readonly Apoderamiento[], ahora: Date): FilaEstado {
  const q = 'Apoderamiento al despacho'
  const notif = as.filter((a) => a.para === 'notificaciones' || a.para === 'tramites')
  const ok = notif.find((a) => vigente(a, ahora))
  if (ok) return { id: 'apoderamiento', que: q, estado: 'Vigente', tono: 'verde', dato: `${ORGANISMOS_APODERAMIENTO[ok.organismo] ?? ok.organismo} · ${PARA[ok.para] ?? ok.para}${ok.hasta ? ` · hasta el ${fecha(ok.hasta)}` : ''}`, urgente: false }
  const pedido = notif.find((a) => a.estado === 'pedido')
  if (pedido) return { id: 'apoderamiento', que: q, estado: 'Pedido, sin firmar', tono: 'ambar', dato: pedido.pedido_at ? `Pedido el ${fecha(pedido.pedido_at)}` : 'Pedido al cliente', urgente: false }
  const malo = notif[0]
  if (malo) return { id: 'apoderamiento', que: q, estado: malo.estado === 'vigente' ? 'Caducado' : malo.estado.charAt(0).toUpperCase() + malo.estado.slice(1), tono: 'rojo', dato: malo.hasta ? `Hasta el ${fecha(malo.hasta)}` : 'Sin fecha', urgente: true }
  return { id: 'apoderamiento', que: q, estado: 'Sin dato', tono: 'gris', dato: 'Nunca lo ha dado ni se ha pedido', urgente: false }
}

export function filasEstado(f: FichaCliente, ahora: Date): FilaEstado[] {
  return [filaCertificado(certificadoVigente(f.certificados), ahora), filaVigilancia(f), filaApoderamiento(f.apoderamientos, ahora)]
}

/** «1 caducado» en rojo si lo hay; si no, lo que hay que mirar; si no, «todo en orden». */
export function resumenCyn(filas: readonly FilaEstado[], pendientes: number): { texto: string; rojo: boolean } {
  const rojas = filas.filter((x) => x.urgente).length
  if (rojas) return { texto: `${rojas} ${rojas === 1 ? 'caducado' : 'caducados'}`, rojo: true }
  const sinDato = filas.filter((x) => x.estado === 'Sin dato').length
  if (sinDato) return { texto: `${sinDato} sin dato`, rojo: false }
  return { texto: pendientes ? `${pendientes} ${pendientes === 1 ? 'notificación' : 'notificaciones'} por mirar` : 'Todo en orden', rojo: false }
}

export interface FilaNotificacion { id: string; titulo: string; estado: string; tono: TonoChip; plazo: string }

/** Las últimas 5, más recientes primero (regla 7: ordena; «Ver las N» llega en la tabla si hay más de 8). */
export function ultimasNotificaciones(f: FichaCliente, ahora: Date, max = 5): { filas: FilaNotificacion[]; total: number; sinAbrir: number } {
  const orden = [...f.notificaciones].sort((a, b) => b.puesta_at.localeCompare(a.puesta_at))
  const filas = orden.slice(0, max).map((n): FilaNotificacion => {
    const tono: TonoChip = n.estado_ver === 'sin_abrir' || n.estado_ver === 'por_revisar' ? 'ambar' : n.estado_ver === 'caducada' ? 'rojo' : n.estado_ver === 'abierta' ? 'azul' : 'gris'
    const plazo = n.estado_ver === 'por_revisar' ? 'Falta ponerlo: puede estar corriendo' : n.estado_ver === 'sin_abrir' ? `Abrir antes del ${fecha(n.abrir_hasta)}`
      : n.plazo_hasta ? `Contestar antes del ${fecha(n.plazo_hasta)}${diasHasta(n.plazo_hasta, ahora) < 0 ? ' · vencido' : ''}` : '—'
    return { id: n.id, titulo: `${TIPOS_NOTIFICACION[n.tipo] ?? n.tipo} · ${n.asunto}`, estado: ESTADOS[n.estado_ver] ?? n.estado_ver, tono, plazo }
  })
  return { filas, total: orden.length, sinAbrir: orden.filter((n) => n.estado_ver === 'sin_abrir' || n.estado_ver === 'por_revisar').length }
}
