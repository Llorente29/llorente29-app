// src/modules/conta/automatizacion/porQueFalta.ts
//
// CTL1 · Lo que dice la pantalla de cada correo con documentos que no han llegado a su sitio: el porqué, qué hacer y en qué grupo va.
import type { ApunteAdjunto, ControlCorreo, CorreoControl } from '@/modules/conta/services/driveControlService'

const DEL_CORREO: Record<string, string> = {
  sin_cliente: 'No sé de qué cliente es este remitente. Dímelo y lo copio.',
  varios_clientes: 'Este remitente tiene varios clientes. Elige de cuál es.',
  carpeta_dudosa: 'No hay una carpeta con su nombre, pero sí alguna que se le parece. Dime cuál es y sigo solo.',
  cliente_apagado: 'Este cliente tiene apagado el guardado en Drive.',
  a_revisar: 'Es de un proveedor que factura a varias empresas. Elige cuál en Ajustes › Automatización de la empresa.',
  enlace: 'No trae adjuntos: manda los documentos con un enlace. Ábrelo y guárdalos tú.',
  spam: 'Gmail lo ha metido en Spam. Si es bueno, sácalo de Spam y pulsa Reintentar.',
  fallo: 'Ha fallado tres veces. Lo vuelvo a probar solo cada 6 horas.',
  borrado: 'El correo se ha borrado de Gmail antes de poder mirarlo.',
  automatico: 'Lo manda una dirección automática que no es de ningún cliente.',
  despacho: 'Lo manda alguien del despacho: no sé de qué cliente es.',
}
const DEL_ADJUNTO: Record<string, string> = {
  grande: 'pesa más de 40 MB', formato: 'es un tipo de fichero que no se guarda', vacio: 'está vacío o no se puede descargar', otro_documento: 'por su nombre es una nómina, un DNI, un modelo o un contrato',
  zip_clave: 'tiene contraseña: está en Drive, pero hay que abrirlo a mano', zip_roto: 'está dañado y no se puede abrir', zip_grande: 'es demasiado grande para abrirlo', zip_sin_abrir: 'es un ZIP sin abrir',
  formato_raro: 'está en Drive, pero Sumied no puede leer ese tipo de fichero: hay que mirarlo a mano',
  cerrado: 'no es un ZIP y no lo sé abrir: está en Drive, hay que abrirlo a mano',
}

export const porqueDelCorreo = (c: Pick<CorreoControl, 'motivo'>) => DEL_CORREO[c.motivo ?? ''] ?? 'Algún fichero no se ha podido guardar.'

export const porqueDelAdjunto = (m: string) => DEL_ADJUNTO[m] ?? 'no se ha podido guardar'

/** Los ficheros que cuentan: los que no han llegado, con su porqué. Si falta el correo entero, solo los nombres. */
export function ficherosDe(c: Pick<CorreoControl, 'motivo' | 'adjuntos'>): string[] {
  return c.adjuntos.filter((a: ApunteAdjunto) => a.e === 'falta' || a.e === 'a_mano' || a.e === 'otro').map((a) => (a.m && DEL_ADJUNTO[a.m] ? `${a.n} (${DEL_ADJUNTO[a.m]})` : a.n))
}

export type Grupo = 'faltan' | 'curso' | 'aparte' | 'otros'
export function grupoDe(c: Pick<CorreoControl, 'estado' | 'motivo'>): Grupo {
  if (c.estado === 'reintentar' || c.estado === 'mirando') return 'curso'
  if (c.estado === 'otros') return 'otros'
  return c.motivo === 'automatico' || c.motivo === 'despacho' ? 'aparte' : 'faltan'
}

/** Los totales de verdad, de la base: la lista puede venir cortada. */
export function totales(c: ControlCorreo): Record<Grupo | 'bien', number> {
  const r = { faltan: 0, curso: 0, aparte: 0, otros: 0, bien: 0 }
  for (const [k, n] of Object.entries(c.cuentas ?? {})) {
    const [estado, motivo] = k.split(':')
    if (estado === 'completo') r.bien += n
    else if (estado !== 'cerrado') r[grupoDe({ estado: estado as CorreoControl['estado'], motivo: motivo ?? null })] += n
  }
  return r
}

/** ¿Se puede fiar uno de la lista? Si el control no ha cuadrado en 2 horas, no. */
export function controlParado(c: ControlCorreo, ahora: Date): boolean {
  return !!c.activa && (!c.mirado_at || ahora.getTime() - Date.parse(c.mirado_at) > 2 * 3_600_000)
}

export const enGmail = (c: Pick<CorreoControl, 'gmail_id' | 'en'>) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(c.en ?? '')}#all/${encodeURIComponent(c.gmail_id)}`
