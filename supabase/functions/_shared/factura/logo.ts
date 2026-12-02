// supabase/functions/_shared/factura/logo.ts
//
// A11 (02/12) · El logo de la empresa que emite, con un solo criterio en la factura de QBO (facturaQboPdf.ts y su pantalla,
// FacturaQbo.tsx), en el «Resumen (PDF)» y en el «Excel» de «Lo que se factura en <mes>»: arriba a la izquierda, SIN DEFORMAR
// (se mantiene la proporción) y, como mucho, 4 veces más ancho que alto (Julio, 02/12: un logo alargado, 4:1, salía pequeño con
// el tope de antes, 2:1). Más alargado que 4:1, o más ancho que el sitio que hay, se baja el alto. El logo es el de Ajustes
// (company.logo_path), tal como lo da logoParaPdf (ventasService.ts): PNG o JPEG en base64. Sin logo, o si no se puede leer
// su tamaño, sale como antes, sin hueco.
// Puro y sin dependencias (lo usa también _shared): lee el ancho y el alto de la cabecera del PNG o del JPEG. Lo prueba
// tests/unit/modules/conta/r23n/logo.test.ts.

/** El logo, como lo da logoParaPdf: PNG o JPEG en base64 (sin el «data:…,» delante). */
export interface LogoEmpresa { base64: string; formato: 'PNG' | 'JPEG' }

/** Los bytes de un base64 (con o sin «data:…,» delante). Lo mal formado, null. */
function bytesDe(b64: string): Uint8Array | null {
  try {
    const limpio = b64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
    const bin = atob(limpio)
    const u = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
    return u
  } catch { return null }
}

/** El ancho y el alto del logo en píxeles, de su cabecera (PNG: IHDR; JPEG: el primer SOF). Si no se entiende, null. */
export function medidasDelLogo(logo: LogoEmpresa | null | undefined): { ancho: number; alto: number } | null {
  if (!logo?.base64) return null
  const b = bytesDe(logo.base64)
  if (!b || b.length < 24) return null
  // PNG: 89 50 4E 47 … y el IHDR con el ancho y el alto (4 bytes cada uno) a partir del byte 16.
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const ancho = v.getUint32(16), alto = v.getUint32(20)
    return ancho > 0 && alto > 0 ? { ancho, alto } : null
  }
  // JPEG: FF D8 y, segmento a segmento, el primer SOF (C0…CF salvo C4, C8 y CC) con el alto y el ancho.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const marca = b[i + 1]
      if (marca === 0xff) { i++; continue }
      if (marca === 0xd8 || marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) { i += 2; continue }
      const largo = (b[i + 2] << 8) | b[i + 3]
      if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
        const alto = (b[i + 5] << 8) | b[i + 6], ancho = (b[i + 7] << 8) | b[i + 8]
        return ancho > 0 && alto > 0 ? { ancho, alto } : null
      }
      if (largo < 2) return null
      i += 2 + largo
    }
  }
  return null
}

/** Cuántas veces más ancho que alto puede ser el logo, como mucho. */
export const LOGO_PROPORCION_MAXIMA = 4

/**
 * El tamaño del logo para un alto dado (en las unidades que se quiera: px de la maqueta en la factura, mm en el resumen, px en
 * el Excel): el alto y el ancho por su proporción, como mucho 4 veces el alto y, si se dice, como mucho `anchoMaximo` (el sitio
 * libre hasta lo de la derecha). Si no cabe, se encoge entero (baja el alto en la misma proporción): nunca se deforma. Sin
 * medidas, null (no se pone).
 */
export function tamanoDelLogo(m: { ancho: number; alto: number } | null, alto: number, anchoMaximo = Infinity): { ancho: number; alto: number } | null {
  if (!m || m.ancho <= 0 || m.alto <= 0 || alto <= 0) return null
  const ratio = m.ancho / m.alto
  const tope = Math.min(alto * LOGO_PROPORCION_MAXIMA, Math.max(0, anchoMaximo))
  const ancho = Math.min(alto * ratio, tope)
  return ancho > 0 ? { ancho, alto: ancho / ratio } : null
}
