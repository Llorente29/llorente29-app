// src/modules/conta/crm/plantillas/respuestas.ts
//
// CRMP1 · Las respuestas que el despacho repite: se eligen con «/» al contestar un correo o un WhatsApp, salen con el nombre del cliente
// puesto y se retocan antes de mandarlas. Ninguna sale sola. Lo que va entre corchetes lo escribe la persona, y no se puede mandar sin
// haberlo escrito. Núcleo puro: tests/unit/modules/conta/crm/plantillasCrmp1.test.ts.

export interface Respuesta { id: string; nombre: string; area: string | null; texto: string; cambiado_at: string }
export interface BorradorRespuesta { id: string | null; nombre: string; area: string; texto: string }
export interface Quienes { nombre: string | null; despacho: string | null; yo: string | null }

export const HUECOS_RESPUESTA = [
  { clave: 'nombre', nombre: 'Nombre del cliente' }, { clave: 'despacho', nombre: 'Tu despacho' }, { clave: 'yo', nombre: 'Tu nombre' },
] as const

const HUECO = /\{([^{}\n]{1,40})\}/g
const POR_ESCRIBIR = /\[[^[\]\n]{2,60}\]/g

/** El texto con lo que se sabe. Lo que no se sabe desaparece sin dejar un hueco raro: «Hola {nombre}:» queda «Hola:». */
export function rellenarRespuesta(texto: string, q: Quienes): string {
  const vale: Record<string, string> = { nombre: q.nombre?.trim() ?? '', despacho: q.despacho?.trim() ?? '', yo: q.yo?.trim() ?? '' }
  return texto.replace(/([ \t]?)\{(nombre|despacho|yo)\}/gi, (_, antes: string, k: string) => (vale[k.toLowerCase()] ? antes + vale[k.toLowerCase()] : '')).trimEnd()
}
/** Lo que la persona tiene que escribir, tal como sale: «[importe]». */
export const porEscribir = (texto: string): string[] => [...new Set(texto.match(POR_ESCRIBIR) ?? [])]
/** De lo que traía la respuesta puesta, lo que sigue sin escribir. */
export const sinEscribir = (texto: string, trajo: readonly string[]): string[] => trajo.filter((x) => texto.includes(x))
export const fraseSinEscribir = (faltan: readonly string[]): string | null =>
  faltan.length ? `Antes de mandarlo, escribe ${faltan.length === 1 ? faltan[0] : `${faltan.slice(0, -1).join(', ')} y ${faltan[faltan.length - 1]}`}.` : null

/** Pone la respuesta donde está el cursor, en lugar de lo elegido o de la «/» con la que se ha buscado. */
export function meterRespuesta(actual: string, desde: number, hasta: number, puesta: string): { texto: string; desde: number; hasta: number } {
  const antes = actual.slice(0, desde), tras = actual.slice(hasta)
  const texto = antes + puesta + tras, primero = porEscribir(puesta)[0]
  const en = primero ? antes.length + puesta.indexOf(primero) : antes.length + puesta.length
  return { texto, desde: en, hasta: primero ? en + primero.length : en }
}
/** «/» al principio de una línea abre la lista, y lo que se escriba detrás busca. Devuelve dónde empieza y qué se busca. */
export function buscandoRespuesta(texto: string, cursor: number): { desde: number; busca: string } | null {
  const linea = texto.lastIndexOf('\n', cursor - 1) + 1, m = /^\/([^/\n]{0,40})$/.exec(texto.slice(linea, cursor))
  return m ? { desde: linea, busca: m[1] } : null
}

const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
/** Las que tienen todas las palabras; primero las que lo llevan en el nombre. */
export function filtrarRespuestas<T extends { nombre: string; area: string | null; texto: string }>(l: readonly T[], busca: string): T[] {
  const palabras = plano(busca).split(/\s+/).filter(Boolean)
  if (!palabras.length) return [...l]
  const enNombre = (r: T) => palabras.every((p) => plano(r.nombre).includes(p))
  return l.filter((r) => { const t = plano(`${r.nombre} ${r.area ?? ''} ${r.texto}`); return palabras.every((p) => t.includes(p)) }).sort((a, b) => Number(enNombre(b)) - Number(enNombre(a)))
}

/** Lo que falta para guardar; null si se puede. La base vuelve a mirarlo. */
export function faltaEnRespuesta(b: BorradorRespuesta): string | null {
  if (!b.nombre.trim()) return 'Ponle un nombre, para encontrarla al contestar.'
  if (b.nombre.trim().length > 80) return 'El nombre no puede pasar de 80 letras.'
  if (!b.texto.trim()) return 'Escribe el texto de la respuesta.'
  if (b.texto.trim().length > 4000) return 'El texto no puede pasar de 4.000 letras.'
  const hay = HUECOS_RESPUESTA.map((h) => h.clave as string), mal = [...b.texto.matchAll(HUECO)].map((m) => m[1]).filter((k) => !hay.includes(k.toLowerCase()))
  return mal.length ? `Hay un hueco que no existe: ${[...new Set(mal)].map((m) => `{${m}}`).join(', ')}. Los que hay son {nombre}, {despacho} y {yo}.` : null
}

/** Para empezar. Ni una cifra ni un plazo inventados: van entre corchetes. */
export const RESPUESTAS_DE_SERIE: readonly { nombre: string; area: string; texto: string }[] = [
  { nombre: 'Pedir la documentación del trimestre', area: 'Impuestos', texto: 'Hola {nombre}:\n\nPara preparar tus impuestos del trimestre necesitamos, antes del [día]:\n\n- Las facturas que has hecho.\n- Las facturas de tus gastos y compras.\n- Los extractos del banco, si no los recibimos ya.\n\nPuedes contestar a este mensaje con todo adjunto. Gracias.' },
  { nombre: 'Faltan documentos', area: 'Impuestos', texto: 'Hola {nombre}:\n\nHemos recibido lo que nos mandaste. Para poder terminar nos falta:\n\n- [qué falta]\n\nSi nos llega antes del [día], entramos en plazo sin problema.' },
  { nombre: 'Borrador para revisar', area: 'Impuestos', texto: 'Hola {nombre}:\n\nTe mandamos el borrador del [modelo y periodo]. El resultado es [importe y si es a pagar o a devolver].\n\nMíralo y dinos si está bien antes del [día], para presentarlo.' },
  { nombre: 'Impuesto presentado', area: 'Impuestos', texto: 'Hola {nombre}:\n\nYa está presentado tu [modelo y periodo]. Te adjuntamos el justificante.\n\nResultado: [importe]. [Cuándo y cómo se cobra]' },
  { nombre: 'Llamada sin contestar', area: 'General', texto: 'Hola {nombre}: te hemos llamado y no hemos podido hablar contigo. ¿Cuándo te viene bien que te llamemos?' },
  { nombre: 'Documentación recibida', area: 'General', texto: 'Hola {nombre}: hemos recibido tu documentación, gracias. La revisamos y te decimos si falta algo.' },
  { nombre: 'Lo miramos y te contestamos', area: 'General', texto: 'Hola {nombre}: hemos recibido tu consulta. La miramos y te contestamos antes del [día].' },
  { nombre: 'Proponer una cita', area: 'General', texto: 'Hola {nombre}:\n\nLo mejor es que lo hablemos. ¿Te viene bien el [día y hora]? Si no, dinos cuándo puedes y nos adaptamos.' },
  { nombre: 'Bienvenida al despacho', area: 'Clientes nuevos', texto: 'Hola {nombre}:\n\nTe damos la bienvenida a {despacho}.\n\nSoy {yo} y voy a llevar tus asuntos. Para cualquier cosa puedes contestar a este mensaje.\n\nPara empezar necesitamos:\n\n- [qué necesitamos]' },
  { nombre: 'Pedir datos para el alta de autónomo', area: 'Clientes nuevos', texto: 'Hola {nombre}:\n\nPara darte de alta como autónomo necesitamos:\n\n- Tu DNI o NIE, por las dos caras.\n- Tu número de la Seguridad Social.\n- Tu domicilio, y el del local si tienes.\n- A qué te vas a dedicar y qué día quieres empezar.\n- El número de cuenta donde cargar la cuota.\n- Tu certificado digital o Cl@ve, si lo tienes.' },
  { nombre: 'Seguimiento de un presupuesto', area: 'Clientes nuevos', texto: 'Hola {nombre}: ¿has podido mirar el presupuesto que te mandamos? Si tienes alguna duda, te la aclaramos por aquí o te llamamos.' },
  { nombre: 'Cambio de asesoría: qué necesitamos', area: 'Clientes nuevos', texto: 'Hola {nombre}:\n\nPara cambiarte a {despacho} necesitamos que tu asesoría anterior nos mande:\n\n- La contabilidad y los libros de este año y del anterior.\n- Los impuestos presentados de los últimos cuatro años.\n- Los contratos y las nóminas, si tienes trabajadores.\n\nSi prefieres, se lo pedimos nosotros: solo necesitamos su correo y que les avises.' },
  { nombre: 'Voy a contratar a alguien', area: 'Laboral', texto: 'Hola {nombre}:\n\nPara contratar a tu trabajador necesitamos, antes de que empiece:\n\n- Su DNI o NIE y su número de la Seguridad Social.\n- Su número de cuenta y su domicilio.\n- Qué día empieza, qué puesto tendrá y cuántas horas.\n- El sueldo que habéis acordado.\n\nNo puede empezar a trabajar hasta que te confirmemos el alta.' },
  { nombre: 'Pedir las incidencias de nómina', area: 'Laboral', texto: 'Hola {nombre}:\n\nVamos a preparar las nóminas de [mes]. Dinos antes del [día] si ha habido horas extra, faltas, vacaciones, anticipos o cualquier cambio.\n\nSi no hay cambios, contéstanos también para saberlo.' },
  { nombre: 'Nóminas enviadas', area: 'Laboral', texto: 'Hola {nombre}: te adjuntamos las nóminas de [mes]. Revísalas antes de pagarlas y dinos si ves algo que no cuadre.' },
  { nombre: 'Notificación de Hacienda recibida', area: 'Notificaciones', texto: 'Hola {nombre}:\n\nHemos recibido una notificación de [organismo] a tu nombre. Trata de [de qué trata].\n\nHay de plazo hasta el [día]. Nosotros nos encargamos de contestar. De tu parte necesitamos:\n\n- [qué necesitamos, o nada]' },
  { nombre: 'Recordatorio de pago', area: 'Cobros', texto: 'Hola {nombre}:\n\nTe recordamos que está pendiente la factura [número], de [importe]. Si ya la has pagado, no hagas caso de este mensaje.\n\nSi prefieres que lo veamos, contéstanos y lo hablamos.' },
  { nombre: 'Recibo devuelto', area: 'Cobros', texto: 'Hola {nombre}:\n\nEl banco nos ha devuelto el recibo de [mes], de [importe]. ¿Lo volvemos a pasar o prefieres hacer una transferencia?' },
  { nombre: 'Borrador de la renta: tu conformidad', area: 'Renta', texto: 'Hola {nombre}:\n\nTu declaración de la renta ya está preparada. El resultado es [importe y si es a pagar o a devolver].\n\nRevisa el borrador que te adjuntamos. Si estás conforme, contéstanos «de acuerdo» y la presentamos.' },
]
