// supabase/functions/conta-renta-hacienda/hacienda.ts
//
// REN22 (25/12) · Pedir a Hacienda los datos fiscales de una persona, con el certificado de quien apodera (instrucciones para programas, ejercicio
// 2025, v1.2). Solo lee: no presenta nada. Sin Deno ni base: las pruebas ponen su doble. Aparte de _shared/hacienda (los impuestos de las empresas).
import { llamarConCertificado, type MaterialCertificado, type Opciones } from '../_shared/certificados/mtls.ts'

export type Fallo = 'domicilio' | 'sin_permiso' | 'no_identificado' | 'no_disponible'
export type Fiscales = { ok: true; fichero: string } | { ok: false; motivo: Fallo; mensaje: string }

const DIRECCION = 'https://www1.agenciatributaria.gob.es/wlpl/DFPA-D182/'
/** Hacienda cambia la dirección cada campaña: la de un año nuevo se pone cuando la publica. */
const SERVICIO: Record<number, string> = { 2025: 'SvDesDF25Pei' }
export const EJERCICIOS = Object.keys(SERVICIO).map(Number)

/** El fichero trae nombres, y Hacienda contesta unas veces en UTF-8 y otras en Latin-1: si no es UTF-8 de verdad, se lee como Latin-1. */
export function leerTexto(b: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

/** Lo que contesta el servicio (anexo II): el fichero, o una frase con el error. */
export function leerRespuesta(cuerpo: string, ejercicio: number): Fiscales {
  if (cuerpo.startsWith(`0DDFF${ejercicio}`)) return { ok: true, fichero: cuerpo }
  if (/5001|no ha ratificado su domicilio/i.test(cuerpo)) return { ok: false, motivo: 'domicilio', mensaje: 'Hacienda pide antes que confirme su domicilio en su web. Es una vez al año.' }
  if (/no est[^ ]{1,8} autorizado a este tr/i.test(cuerpo)) return { ok: false, motivo: 'sin_permiso', mensaje: 'Falta que nos dé permiso en Hacienda para ver sus datos.' }
  if (/problemas en la identificaci/i.test(cuerpo)) return { ok: false, motivo: 'no_identificado', mensaje: 'Hacienda no encuentra a nadie con ese NIF.' }
  return { ok: false, motivo: 'no_disponible', mensaje: 'Hacienda no da ahora sus datos fiscales. Prueba más tarde.' }
}

export async function pedirFiscales(m: MaterialCertificado, p: { nif: string; ejercicio: number }, red: Opciones): Promise<Fiscales> {
  const servicio = SERVICIO[p.ejercicio]
  if (!servicio) return { ok: false, motivo: 'no_disponible', mensaje: `Hacienda aún no da los datos fiscales de ${p.ejercicio}.` }
  // Con sus datos personales (pdp=S): familia, estado civil y cuenta.
  const r = await llamarConCertificado(m, `${DIRECCION}${servicio}?${new URLSearchParams({ nif: p.nif, pdp: 'S' })}`, { method: 'GET' }, {
    ...red, pedir: async (url, init) => { const x = await red.pedir(url, init); return new Response(leerTexto(new Uint8Array(await x.arrayBuffer())), { status: x.status, headers: x.headers }) },
  })
  if (r.status === 401 || r.status === 403) return { ok: false, motivo: 'sin_permiso', mensaje: 'Hacienda no acepta nuestro certificado para ver sus datos.' }
  if (r.status >= 400) return { ok: false, motivo: 'no_disponible', mensaje: `Hacienda no ha dado sus datos fiscales (${r.status}). Prueba más tarde.` }
  return leerRespuesta(r.cuerpo, p.ejercicio)
}

/** Para el entorno de pruebas: una persona inventada con un sueldo. El NIF que acaba en 0 no ha confirmado su domicilio; en 1, no nos ha dado permiso. */
export function fiscalesDePrueba(p: { nif: string; ejercicio: number }): Fiscales {
  const cifra = p.nif.replace(/\D/g, '').slice(-1)
  if (cifra === '0') return leerRespuesta('Error 5001 Contribuyente no ha ratificado su domicilio fiscal.', p.ejercicio)
  if (cifra === '1') return leerRespuesta('No está autorizado a este Trámite.', p.ejercicio)
  const n = (v: number) => String(v).padStart(13, '0')
  const sueldo = `2RTA0001B00000000${'EMPRESA DE PRUEBA'.padEnd(40)}A  ${n(24_000_00)}${n(3_600_00)}${n(0).repeat(4)}${n(1_524_00)}${n(0).repeat(8)}`
  return leerRespuesta([`0DDFF${p.ejercicio}`, '1', sueldo, '3DG000012', `3TI00001${''.padEnd(11)}${p.nif.padEnd(9)}${'PERSONA DE PRUEBA'.padEnd(60)}  19850101H`, '999'].join('\r\n'), p.ejercicio)
}
