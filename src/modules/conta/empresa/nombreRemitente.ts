// src/modules/conta/empresa/nombreRemitente.ts
//
// A16 · El nombre que ve el cliente como remitente de las facturas por correo: las mismas reglas que la base
// (conta_envio_gmail_nombre), para decirlo en pantalla antes de guardar. Una sola línea, sin caracteres de control y
// 70 letras como mucho; los espacios de más se quitan. Vacío: el nombre de la empresa.

export const NOMBRE_REMITENTE_MAX = 70

export type NombreRevisado = { ok: true; nombre: string | null } | { ok: false; porque: string }

// eslint-disable-next-line no-control-regex -- se buscan justo los caracteres de control, que no pueden ir en un correo
const CONTROL = /[\u0000-\u001f\u007f]/

export function revisarNombreRemitente(texto: string): NombreRevisado {
  if (/[\r\n]/.test(texto)) return { ok: false, porque: 'Va en una sola línea.' }
  const n = texto.replace(/\s+/g, ' ').trim()
  if (CONTROL.test(n)) return { ok: false, porque: 'Lleva caracteres que no se pueden poner en un correo.' }
  const largo = Array.from(n).length
  if (largo > NOMBRE_REMITENTE_MAX) return { ok: false, porque: `Es demasiado largo: ${NOMBRE_REMITENTE_MAX} letras como mucho (lleva ${largo}).` }
  return { ok: true, nombre: n || null }
}
