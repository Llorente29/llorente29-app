// src/modules/conta/notificaciones/cliente/sospecha.ts
//
// VER1 · «¿Es de verdad?»: mira un correo o un SMS que dice venir de un organismo. Reglas a la vista, sin abrir ningún enlace. Nunca dice que
// uno es bueno por su remitente, que se puede falsificar: solo si lo que anuncia consta en el buzón. Lo que falta lo decide una persona.
// Fuentes (30/12/2026): los casos de 2026 de la AEAT (sede.agenciatributaria.gob.es, «Información sobre casos de phishing») e INCIBE.
import type { Notificacion } from '../modelo'

export type Propuesta = 'falsa' | 'en_buzon' | 'sin_confirmar'
export interface Senal { peso: 'fuerte' | 'debil' | 'dato'; texto: string }
export interface Dictamen { propuesta: Propuesta; senales: Senal[]; notificacion_id: string | null }

const OFICIALES = ['gob.es', 'redsara.es', 'seg-social.es', 'aeat.es']
const ACORTADORES = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'is.gd', 'ow.ly', 'rebrand.ly', 'goo.gl', 'shorturl.at', 'acortar.link', 't.ly', 'rb.gy', 'n9.cl']
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const es = (dominio: string, base: string) => dominio === base || dominio.endsWith(`.${base}`)
export const oficial = (dominio: string): boolean => OFICIALES.some((o) => es(dominio, o))
/** «correo-gob.es» o «agenciatributaria.gob.es.otra.com»: lleva el nombre de un organismo y no es suyo. */
export const imita = (dominio: string): boolean => !oficial(dominio)
  && (dominio.split(/[.-]/).some((p) => ['gob', 'aeat', 'dehu', 'tgss', 'inss'].includes(p)) || /agenciatributaria|redsara|segsocial|seguridadsocial/.test(dominio.replace(/[.-]/g, '')))

/** Los dominios de las direcciones de correo y de los enlaces que aparecen escritos. */
export function dominios(texto: string): string[] {
  const fuera = new Set<string>(), t = texto.toLowerCase()
  for (const m of t.matchAll(/https?:\/\/([^\s/?#"'<>)\]]+)/g)) fuera.add(m[1].split('@').pop()!.replace(/:\d+$/, ''))
  for (const m of t.matchAll(/(?:^|[\s<("'@])((?:[a-z0-9-]+\.)+[a-z]{2,24})(?=$|[\s>)"',;:/?.!])/g)) fuera.add(m[1])
  return [...fuera].map((d) => d.replace(/\.+$/, '')).filter(Boolean)
}
export const dominioDe = (remitente: string): string | null => /@((?:[a-z0-9-]+\.)+[a-z]{2,24})/i.exec(remitente)?.[1].toLowerCase() ?? null

const PIDE: [RegExp, Senal][] = [
  [/bitcoin|\bbtc\b|ethereum|\berc-?20\b|cripto|\bwallet\b|\bbizum\b|tarjeta regalo/, { peso: 'fuerte', texto: 'Pide pagar con criptomonedas, Bizum o tarjetas regalo.' }],
  [/\bcvv\b|numero de (tu |su |la )?tarjeta|datos bancarios|datos de (tu |su |la )?tarjeta|contrasena|\bpin\b/, { peso: 'debil', texto: 'Habla de contraseñas, tarjetas o datos bancarios. Hacienda y la Seguridad Social no los piden por correo ni por SMS.' }],
  [/24 horas|48 horas|inmediatamente|de inmediato|ultimo aviso|bloque(o|ar|ara|ada)/, { peso: 'debil', texto: 'Mete prisa o amenaza.' }],
  [/reembolso|devolucion (de|pendiente)/, { peso: 'debil', texto: 'Promete un reembolso, un gancho habitual.' }],
]

export function examinar(m: { remitente: string; texto: string }, suyas: readonly Notificacion[]): Dictamen {
  const senales: Senal[] = [], de = dominioDe(m.remitente), t = llano(m.texto)
  if (de && imita(de)) senales.push({ peso: 'fuerte', texto: `El remitente imita a un organismo: ${de} no es una dirección oficial.` })
  else if (de && oficial(de)) senales.push({ peso: 'dato', texto: `El remitente dice ser ${de}, que es oficial. No basta: se puede falsificar.` })
  else if (de) senales.push({ peso: 'debil', texto: `El remitente es ${de}, que no está entre los oficiales que conoce Sumied.` })
  for (const d of dominios(m.texto)) {
    if (d === de) continue
    if (imita(d)) senales.push({ peso: 'fuerte', texto: `Lleva a ${d}, que imita a un organismo y no es suyo.` })
    else if (ACORTADORES.some((a) => es(d, a))) senales.push({ peso: 'fuerte', texto: `Usa un enlace acortado (${d}), que esconde a dónde lleva.` })
    else if (!oficial(d)) senales.push({ peso: 'debil', texto: `Menciona ${d}, que no está entre los oficiales que conoce Sumied.` })
  }
  for (const [r, s] of PIDE) if (r.test(t)) senales.push(s)
  const junto = (s: string) => llano(s).replace(/[^a-z0-9]/g, ''), entero = junto(m.texto)
  const consta = suyas.find((n) => n.referencia && junto(n.referencia).length >= 6 && entero.includes(junto(n.referencia))) ?? null
  if (consta) senales.push({ peso: 'dato', texto: `La referencia ${consta.referencia} está en el buzón de este cliente: ${consta.organismo}, «${consta.asunto}».` })
  const fuerte = senales.some((s) => s.peso === 'fuerte')
  return { propuesta: fuerte ? 'falsa' : consta ? 'en_buzon' : 'sin_confirmar', senales, notificacion_id: consta?.id ?? null }
}

export const DICTAMEN: Record<Propuesta, { titulo: string; tono: 'falta' | 'seguro' | 'duda'; que: string }> = {
  falsa: { titulo: 'Tiene señales de ser falsa', tono: 'falta', que: 'No abras sus enlaces ni sus archivos. Decide tú si la das por falsa.' },
  en_buzon: { titulo: 'Lo que anuncia está en el buzón', tono: 'seguro', que: 'La notificación existe. Aun así, entra escribiendo tú la dirección de la sede, no por el enlace.' },
  sin_confirmar: { titulo: 'No se puede confirmar', tono: 'duda', que: 'Sumied no ha encontrado ni una señal clara de engaño ni la notificación en el buzón. Míralo en la DEHú antes de contestar al cliente.' },
}

export function respuesta(decision: 'falsa' | 'verdadera'): string {
  return decision === 'falsa'
    ? 'Hola: hemos mirado el mensaje que te ha llegado y es falso. No abras sus enlaces ni sus archivos, no contestes y bórralo. Si ya has metido una contraseña o los datos de tu banco, avísanos y llama a tu banco cuanto antes.'
    : 'Hola: hemos mirado el mensaje que te ha llegado y la notificación existe. No hace falta que uses el enlace del mensaje. Ya la tenemos y te diremos si necesitamos algo de ti.'
}

/** Cuántos clientes más han traído uno del mismo remitente: si se repite, es una campaña. */
export function repetidas(filas: readonly { id: string; party_id: string | null; remitente: string | null }[], f: { id: string; party_id: string | null; remitente: string | null }): number {
  const d = f.remitente && dominioDe(f.remitente)
  return d && !oficial(d) ? new Set(filas.filter((x) => x.id !== f.id && x.party_id && x.party_id !== f.party_id && x.remitente && dominioDe(x.remitente) === d).map((x) => x.party_id)).size : 0
}
