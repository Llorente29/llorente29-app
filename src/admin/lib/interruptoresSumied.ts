// src/admin/lib/interruptoresSumied.ts
//
// S01f · Los interruptores de Sumied de una cuenta (feature_flags conta,
// conta_impuestos, conta_laboral; desde el Q05, conta_nucleo: «Pantallas
// nuevas (en pruebas)»; y conta_crm, el CRM, que se contrata solo), tal como los enseña la ficha de la cuenta
// en la administración de la plataforma. Aquí solo lo que se puede probar
// sin pantalla: la regla «sin Contabilidad no hay Impuestos ni Laboral», la
// línea de estado de cada fila y las frases (regla 8: confirmar con contenido).

export type ClaveSumied = 'conta' | 'conta_impuestos' | 'conta_laboral' | 'conta_crm' | 'conta_nucleo'

export const CLAVES_SUMIED: readonly ClaveSumied[] = ['conta', 'conta_impuestos', 'conta_laboral', 'conta_crm', 'conta_nucleo']

/** El nombre de cada interruptor en palabras de todos los días. */
export const NOMBRE_INTERRUPTOR: Record<ClaveSumied, string> = {
  conta: 'Contabilidad',
  conta_impuestos: 'Impuestos',
  conta_laboral: 'Laboral',
  conta_crm: 'CRM',
  // Q05 (Julio, 18/11): el marco nuevo, detrás de conta_nucleo. «En pruebas» se ve, para que nadie
  // lo encienda en un cliente sin saber que está a medias.
  conta_nucleo: 'Pantallas nuevas (en pruebas)',
}

/** Lo que explica la fila debajo del nombre, si hace falta (Q05). */
export const EXPLICACION_INTERRUPTOR: Partial<Record<ClaveSumied, string>> = {
  conta_crm: 'Clientes, mensajes, tareas y embudos. Se puede contratar solo, sin Contabilidad.',
  conta_nucleo: 'El marco nuevo y las pantallas que ya estén hechas. Solo en el ordenador; en el móvil sigue lo de hoy.',
}

export interface Interruptor {
  clave: ClaveSumied
  encendida: boolean
  /** ¿Hay fila en feature_flags? Sin fila, nunca se ha encendido. */
  existe: boolean
  /** Cuándo se cambió por última vez (updated_at). */
  cambiada: string | null
  /** El nombre de quien lo cambió, si consta (granted_by → platform_admins). */
  quien: string | null
  motivo: string | null
}

export interface DatosCuenta { asientos: number; facturasRecibidas: number; impuestos: number }

export const FRASE_BLOQUEADA = 'Enciende antes la contabilidad.'

/** «Impuestos», «Laboral» y «Pantallas nuevas» no se encienden con «Contabilidad» apagada. El CRM, sí: se contrata aparte. */
export function bloqueada(i: Interruptor, todos: readonly Interruptor[]): boolean {
  if (i.clave === 'conta' || i.clave === 'conta_crm' || i.encendida) return false
  return !todos.some((x) => x.clave === 'conta' && x.encendida)
}

/** dd/mm/aaaa en Madrid. */
export function fechaCorta(iso: string): string {
  const p = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(iso))
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('day')}/${v('month')}/${v('year')}`
}

/**
 * La línea gris de cada fila: «Encendida desde el 31/10/2026 por Julio · «Alta
 * de cliente nuevo»». Lo que no consta se dice («no consta quién», «sin motivo
 * apuntado»), no se calla (Julio, 31/10: las 6 filas de antes no tienen quién).
 */
export function lineaDeEstado(i: Interruptor): string {
  // Sin fila y encendido, solo el CRM de un despacho (20270101T1150).
  if (!i.existe && i.encendida && i.clave === 'conta_crm') return 'Encendido de serie: esta cuenta es un despacho'
  if (!i.existe || !i.cambiada) return i.encendida ? 'Encendida' : 'Apagada'
  const estado = `${i.encendida ? 'Encendida' : 'Apagada'} desde el ${fechaCorta(i.cambiada)}`
  const quien = i.quien ? ` por ${i.quien}` : ' · no consta quién'
  const motivo = i.motivo ? `«${i.motivo}»` : 'sin motivo apuntado'
  return `${estado}${quien} · ${motivo}`
}

const LO: Record<ClaveSumied, { cosa: string; encendida: string; apagada: string; sale: string; noSale: string }> = {
  conta: { cosa: 'la contabilidad', encendida: 'Encendida', apagada: 'Apagada', sale: 'Ya sale Sumied en su menú.', noSale: 'Sumied ya no sale en su menú.' },
  conta_impuestos: { cosa: 'los impuestos', encendida: 'Encendidos', apagada: 'Apagados', sale: 'Ya salen en su Sumied.', noSale: 'ya no salen en su Sumied.' },
  conta_laboral: { cosa: 'lo laboral', encendida: 'Encendido', apagada: 'Apagado', sale: 'Ya sale en su Sumied.', noSale: 'ya no sale en su Sumied.' },
  conta_crm: { cosa: 'el CRM', encendida: 'Encendido', apagada: 'Apagado', sale: 'Ya sale en su Sumied.', noSale: 'ya no sale en su Sumied.' },
  conta_nucleo: { cosa: 'las pantallas nuevas', encendida: 'Encendidas', apagada: 'Apagadas', sale: 'En el ordenador ya sale el marco nuevo; en el móvil sigue lo de hoy.', noSale: 'vuelve a salir lo de hoy.' },
}

function lista(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

export interface Cambio { clave: ClaveSumied; de: boolean; a: boolean }

/**
 * La confirmación con contenido (regla 8): «Encendida la contabilidad de
 * Casa Lola. Ya sale Sumied en su menú.» Si no ha cambiado nada, también lo
 * dice: un botón que calla se lee como fallo.
 */
export function fraseConfirmacion(cuenta: string, clave: ClaveSumied, encender: boolean, cambiados: readonly Cambio[]): string {
  const l = LO[clave]
  if (cambiados.length === 0) return `No ha cambiado nada: el interruptor «${NOMBRE_INTERRUPTOR[clave]}» de ${cuenta} ya estaba ${encender ? 'encendido' : 'apagado'}.`
  if (encender) return `${l.encendida} ${l.cosa} de ${cuenta}. ${l.sale}`
  const otras = cambiados.filter((c) => c.clave !== clave).map((c) => LO[c.clave].cosa)
  // «se han» con más de una o con una en plural («los impuestos», «las pantallas nuevas»).
  const plural = otras.length > 1 || /^(los|las) /.test(otras[0] ?? '')
  return `${l.apagada} ${l.cosa} de ${cuenta}: ${l.noSale}${otras.length ? ` También se ha${plural ? 'n' : ''} apagado ${lista(otras)}.` : ''} No se ha borrado nada.`
}

const n = (x: number, uno: string, varios: string) => `${new Intl.NumberFormat('es-ES').format(x)} ${x === 1 ? uno : varios}`

/**
 * El aviso de apagar «Contabilidad» con datos dentro: qué deja de verse.
 * Sin datos, no hay aviso (solo el motivo).
 */
export function avisoApagar(cuenta: string, datos: DatosCuenta, todos: readonly Interruptor[]): { titulo: string; texto: string } | null {
  const partes = [
    datos.asientos ? n(datos.asientos, 'asiento', 'asientos') : null,
    datos.facturasRecibidas ? n(datos.facturasRecibidas, 'factura recibida', 'facturas recibidas') : null,
    datos.impuestos ? n(datos.impuestos, 'impuesto', 'impuestos') : null,
  ].filter((x): x is string => !!x)
  if (!partes.length) return null
  const otras = todos.filter((x) => x.clave !== 'conta' && x.clave !== 'conta_crm' && x.encendida).map((x) => `«${NOMBRE_INTERRUPTOR[x.clave]}»`)
  const conCrm = todos.some((x) => x.clave === 'conta_crm' && x.encendida)
  return {
    titulo: `${cuenta} tiene datos en Sumied`,
    texto: `${lista(partes)}. Al apagar la contabilidad, ${conCrm ? 'su parte de Sumied' : 'Sumied'} deja de salir en su menú y nadie de la cuenta los ve${otras.length ? `; también se apaga${otras.length > 1 ? 'n' : ''} ${lista(otras)}` : ''}.${conCrm ? ' El CRM sigue encendido.' : ''} No se borra nada: al volver a encenderla, todo sigue ahí.`,
  }
}
