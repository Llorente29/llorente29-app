// src/modules/conta/automatizacion/entradas.ts
//
// AUT1 · Ajustes › Automatización: qué dice cada entrada (Drive, correo, proveedores, banco) en una línea, y si se ha
// parado. Puro: se prueba sin React ni base (tests/unit/modules/conta/automatizacion/entradas.test.ts).

import type { CarpetaDrive } from '@/modules/conta/services/driveService'
import type { DatosPuerta, DatosFuentes } from '@/modules/conta/lib/puerta'

/** bien: funciona · duda: conviene mirarlo · falta: no está entrando nada por ahí · sin: no se usa. */
export type Tono = 'bien' | 'duda' | 'falta' | 'sin'
export interface EstadoEntrada { tono: Tono; chip: string; texto: string }

/** La carpeta de Drive se mira cada 15 minutos: pasado este tiempo sin mirarla, algo va mal. */
export const HORAS_DRIVE_PARADO = 6

const nombres = (xs: readonly string[]) => (xs.length <= 2 ? xs.join(' y ') : `${xs.slice(0, 2).join(', ')} y ${xs.length - 2} más`)

export function estadoDrive(carpetas: readonly CarpetaDrive[], ahora: Date): EstadoEntrada {
  if (!carpetas.length) return { tono: 'sin', chip: 'Sin carpeta', texto: 'No se lee ninguna carpeta de esta empresa.' }
  const activas = carpetas.filter((c) => c.activa)
  const llamadas = (l: readonly CarpetaDrive[]) => nombres(l.map((c) => c.nombre ?? 'Carpeta de Drive'))
  if (!activas.length) return { tono: 'falta', chip: 'Apagada', texto: `${llamadas(carpetas)}: apagada, no se lee.` }
  const mal = activas.find((c) => c.ultimo_fallo)
  if (mal) return { tono: 'falta', chip: 'Ha fallado', texto: `${mal.nombre ?? 'Carpeta de Drive'}: ${mal.ultimo_texto ?? mal.ultimo_fallo}` }
  const parada = activas.find((c) => c.ultima_pasada_at && ahora.getTime() - Date.parse(c.ultima_pasada_at) > HORAS_DRIVE_PARADO * 3_600_000)
  if (parada) return { tono: 'duda', chip: 'Parada', texto: `${parada.nombre ?? 'Carpeta de Drive'}: lleva más de ${HORAS_DRIVE_PARADO} horas sin mirarse.` }
  if (activas.some((c) => !c.ultima_pasada_at)) return { tono: 'duda', chip: 'Sin mirar aún', texto: `${llamadas(activas)}: todavía no se ha mirado.` }
  const n = activas.reduce((s, c) => s + c.facturas, 0)
  return { tono: 'bien', chip: 'Funciona', texto: `${llamadas(activas)} · ${n} ${n === 1 ? 'factura traída' : 'facturas traídas'}` }
}

export function estadoCorreo(c: { direccion: string | null; activa?: boolean; ultimo?: string | null }, cuando: (iso: string) => string): EstadoEntrada {
  if (!c.direccion) return { tono: 'sin', chip: 'Sin crear', texto: 'Esta empresa aún no tiene su dirección de correo.' }
  if (c.activa === false) return { tono: 'falta', chip: 'Apagada', texto: `${c.direccion}: lo que llegue no se lee.` }
  return c.ultimo
    ? { tono: 'bien', chip: 'Funciona', texto: `${c.direccion} · último correo ${cuando(c.ultimo)}` }
    : { tono: 'sin', chip: 'Nada aún', texto: `${c.direccion} · aún no ha llegado ningún correo` }
}

export function estadoProveedores(patrones: readonly string[], aRevisar: number): EstadoEntrada {
  if (aRevisar > 0) {
    return { tono: 'duda', chip: `${aRevisar} por aclarar`, texto: aRevisar === 1 ? 'Un correo que no se sabe de qué empresa es.' : `${aRevisar} correos que no se sabe de qué empresa son.` }
  }
  return patrones.length
    ? { tono: 'bien', chip: `${patrones.length} ${patrones.length === 1 ? 'apuntado' : 'apuntados'}`, texto: nombres(patrones) }
    : { tono: 'sin', chip: 'Ninguno', texto: 'Ningún proveedor apuntado.' }
}

/** Se lee cada noche: pasado este tiempo sin traer nada, algo va mal. */
export const HORAS_BANCO_PARADO = 48

/** El estado lo da la base (bank_aggregator_link): «activo», «caducado» o «revocado». Revolut va por su cuenta y se ve en Bancos. */
export function estadoBanco(bancos: DatosPuerta['conectados']['bancos'], ahora: Date, cuando: (iso: string) => string): EstadoEntrada {
  if (!bancos.length) return { tono: 'sin', chip: 'Ver en Bancos', texto: 'Sin conexión de cada noche. Revolut y los extractos subidos se ven en Bancos.' }
  const sin = bancos.filter((b) => b.estado !== 'activo').length
  const cuentas = (n: number) => `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`
  if (sin) return { tono: 'falta', chip: 'Sin permiso', texto: `El permiso del banco ha caducado en ${cuentas(sin)} de ${bancos.length}: hay que renovarlo en Bancos.` }
  const primera = bancos.map((b) => b.ultima ?? '').sort()[0]
  if (!primera) return { tono: 'duda', chip: 'Sin traer aún', texto: 'Hay una cuenta conectada que todavía no ha traído movimientos.' }
  if (ahora.getTime() - Date.parse(primera) > HORAS_BANCO_PARADO * 3_600_000) return { tono: 'duda', chip: 'Parado', texto: `Hay una cuenta que no trae movimientos desde ${cuando(primera)}.` }
  return { tono: 'bien', chip: 'Funciona', texto: `${cuentas(bancos.length)} · última vez ${cuando(primera)}` }
}

export function textoEsperas(d: DatosFuentes): string {
  const n = d.fuentes.filter((f) => f.activa).length
  if (!n) return 'No se espera ningún documento concreto cada mes.'
  const que = `${n} ${n === 1 ? 'documento' : 'documentos'} cada mes`
  return d.ajustes.lo_que_falta ? `${que} · avisa si se retrasa más de ${d.ajustes.margen} ${d.ajustes.margen === 1 ? 'día' : 'días'}` : `${que} · los avisos están apagados`
}

/** Despacho: qué empresas contabilizan solas. Sin fila guardada, no (es el valor de serie de la base). */
export function repartirSolas<T extends { id: string }>(empresas: readonly T[], solas: ReadonlySet<string>): { solas: T[]; preparan: T[] } {
  return { solas: empresas.filter((e) => solas.has(e.id)), preparan: empresas.filter((e) => !solas.has(e.id)) }
}
