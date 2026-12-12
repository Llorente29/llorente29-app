// src/modules/conta/gestoria/r21/textoFactura.ts
//
// R21t (Julio, 12/12) · «Texto en la factura»: lo que ve el cliente en la línea, separado del concepto de Cegid (que decide
// la cuenta de ingresos, la serie y el código que va a ERP10). Puro: no lee ni escribe nada.
//   · textoLimpio: el texto de GoCardless, legible, para proponerlo ya escrito. Si viene en MAYÚSCULAS, a frase (la primera
//     en mayúscula, el resto en minúscula), con las siglas (IVA, IRPF, SL…) y los nombres de organismos (Seguridad Social,
//     Hacienda…) como se escriben, y las tildes de las palabras de siempre de una gestoría (trámite, gestión, -ción…). Una
//     fecha «17 11 26» (o «17-11-26», «17.11.2026») pasa a «17/11/26» si es clara: día de 1 a 31 y mes de 1 a 12; si no,
//     tal cual. Si no viene en mayúsculas, solo se quitan los espacios de más (y las fechas).
//   · fraseConcepto: la confirmación con contenido (regla 8): «Se facturará con el 0039 Otros trámites y gestiones:
//     "Aplazamiento de deuda Seguridad Social 17/11/26", 60,50 €.»
//   · avisoErp10: si el texto pasa de las 45 letras del título de una línea de ERP10, lo que se queda en el título.
// Lo prueba tests/unit/modules/conta/r21/textoFactura.test.ts.

import { TEXTO_ERP10, TITULO_ERP10 } from '../../../../../supabase/functions/_shared/cegidMandar'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'

/** El largo máximo del «Texto en la factura» (lo que guarda ERP10 en la descripción de la línea; la base pide lo mismo). */
export const MAX_TEXTO_FACTURA = TEXTO_ERP10

/** El concepto que se propone cuando no hay propuesta o la propuesta es el comodín: el 0039 «Otros trámites y gestiones». */
export const CONCEPTO_COMODIN = '0039'

/** Las siglas que se dejan en mayúsculas. */
const SIGLAS = new Set(['IVA', 'IRPF', 'AEAT', 'SL', 'SLU', 'SA', 'SAU', 'SC', 'CB', 'NIF', 'CIF', 'NIE', 'DNI', 'VAT', 'IAE', 'ERE', 'ERTE', 'TGSS',
  'SEPE', 'ROI', 'IGIC', 'ITP', 'AJD', 'IBI', 'CNAE', 'RETA', 'NAF', 'SII', 'TPV', 'UE', 'IS', 'II', 'III', 'IV', 'S.L.', 'S.A.', 'S.L.U.'])
/** Nombres de organismos y sitios que van con mayúscula (en minúscula y sin tildes, como se buscan). */
const NOMBRES: readonly [RegExp, string][] = [
  [/\bseguridad social\b/g, 'Seguridad Social'],
  [/\bagencia tributaria\b/g, 'Agencia Tributaria'],
  [/\bregistro mercantil\b/g, 'Registro Mercantil'],
  [/\bcomunidad de madrid\b/g, 'Comunidad de Madrid'],
  [/\bhacienda\b/g, 'Hacienda'],
  [/\bayuntamiento\b/g, 'Ayuntamiento'],
  [/\bmadrid\b/g, 'Madrid'],
  [/\bespaña\b/g, 'España'],
]
/** Las tildes que se pierden en un texto en mayúsculas sin ellas (las palabras de siempre de una gestoría). */
const TILDES: readonly [RegExp, string][] = [
  [/\b([a-zñ]+)cion\b/g, '$1ción'],
  [/\btramite(s?)\b/g, 'trámite$1'],
  [/\bgestion\b/g, 'gestión'],
  [/\bautonomo(s?)\b/g, 'autónomo$1'],
  [/\bautonoma(s?)\b/g, 'autónoma$1'],
  [/\belectronico(s?)\b/g, 'electrónico$1'],
  [/\belectronica(s?)\b/g, 'electrónica$1'],
  [/\bnomina(s?)\b/g, 'nómina$1'],
  [/\bmodulo(s?)\b/g, 'módulo$1'],
  [/\bcodigo(s?)\b/g, 'código$1'],
  [/\bperiodo(s?)\b/g, 'período$1'],
  [/\bnumero(s?)\b/g, 'número$1'],
  [/\bcamara(s?)\b/g, 'cámara$1'],
  [/\bjuridic([oa]s?)\b/g, 'jurídic$1'],
  [/\bespana\b/g, 'España'],
]

/** Si un texto viene en mayúsculas: casi todas sus letras lo son (y tiene alguna). */
function enMayusculas(t: string): boolean {
  const letras = t.replace(/[^A-Za-zÀ-ÿÑñ]/g, '')
  if (letras.length < 3) return false
  const mayus = letras.replace(/[^A-ZÀ-ÞÑ]/g, '').length
  return mayus / letras.length >= 0.8
}

/** «17 11 26», «17-11-26», «17.11.2026» → «17/11/26», «17/11/2026», si el día y el mes son claros; si no, tal cual. */
function fechas(t: string): string {
  return t.replace(/\b(\d{1,2})[ .\-/](\d{1,2})[ .\-/](\d{4}|\d{2})\b/g, (todo, d: string, m: string, a: string) => {
    const dn = Number(d), mn = Number(m)
    return dn >= 1 && dn <= 31 && mn >= 1 && mn <= 12 ? `${d}/${m}/${a}` : todo
  })
}

/** De MAYÚSCULAS a frase, con siglas, nombres y tildes. */
function aFrase(t: string): string {
  let s = t.toLowerCase()
  for (const [re, x] of TILDES) s = s.replace(re, x)
  for (const [re, x] of NOMBRES) s = s.replace(re, x)
  // Las siglas, palabra a palabra (en el texto de antes estaban en mayúsculas).
  // Y los modelos de Hacienda («M180», «M303»).
  s = s.split(' ').map((w) => (SIGLAS.has(w.toUpperCase()) || /^m\d{3}$/.test(w) ? w.toUpperCase() : w)).join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * El texto de GoCardless, legible, para proponerlo en «Texto en la factura». Vacío si no hay texto (entonces la línea lleva el
 * nombre del concepto). Nunca más largo que MAX_TEXTO_FACTURA.
 */
export function textoLimpio(texto: string | null | undefined): string {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  const s = fechas(enMayusculas(t) ? aFrase(t) : t)
  return s.slice(0, MAX_TEXTO_FACTURA).trim()
}

/** El texto que se guarda: sin espacios de más; vacío → null (la línea lleva el nombre del concepto). */
export function textoAGuardar(texto: string | null | undefined): string | null {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, MAX_TEXTO_FACTURA) : null
}

/** La confirmación, con contenido: con qué concepto, con qué texto y cuánto. */
export function fraseConcepto(codigo: string, nombre: string | null, texto: string | null, importeCent: number): string {
  const c = `el ${codigo}${nombre ? ` ${nombre}` : ''}`
  return texto ? `Se facturará con ${c}: "${texto}", ${euros(importeCent)}.` : `Se facturará con ${c}, ${euros(importeCent)} (la línea lleva el nombre del concepto).`
}

/**
 * R21t · El «Texto en la factura» de una línea mandada (conta_cegid_incidencia.texto_factura). Una parte de un cobro repartido
 * entre dos clientes («<clave>:reparto», _conta_qbo_partir_linea) no lo copia: lleva el de la línea de la que sale.
 */
export function textoFacturaDe(lineas: readonly { gcCobroId: string; textoFactura?: string | null }[], gcCobroId: string): string | null {
  const propio = lineas.find((l) => l.gcCobroId === gcCobroId)?.textoFactura?.trim()
  if (propio) return propio
  const origen = gcCobroId.endsWith(':reparto') ? gcCobroId.slice(0, -':reparto'.length) : null
  return (origen && lineas.find((l) => l.gcCobroId === origen)?.textoFactura?.trim()) || null
}

/** Si el texto no cabe entero en el título de una línea de ERP10 (45 letras): lo que se queda en el título; si cabe, null. */
export function avisoErp10(texto: string | null | undefined): string | null {
  const t = textoAGuardar(texto)
  if (!t || t.length <= TITULO_ERP10) return null
  return `En ERP10 el título de la línea se queda en las ${TITULO_ERP10} primeras letras: «${t.slice(0, TITULO_ERP10)}». El texto entero va en su descripción.`
}
