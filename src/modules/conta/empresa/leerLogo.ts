// El logo de la firma del correo: lo que se acepta y cómo se lee.

export const LOGO_MAX_BYTES = 300 * 1024

/** El logo elegido: tipo y base64 (sin el prefijo «data:…»). Dice por qué no vale, en palabras. */
export function leerLogo(archivo: File): Promise<{ tipo: string; b64: string } | string> {
  if (archivo.type !== 'image/png' && archivo.type !== 'image/jpeg') return Promise.resolve('El logo tiene que ser una imagen png o jpeg.')
  if (archivo.size > LOGO_MAX_BYTES) return Promise.resolve(`El logo pesa ${Math.round(archivo.size / 1024)} KB: 300 KB como mucho.`)
  return new Promise((ok) => {
    const l = new FileReader()
    l.onload = () => { const d = String(l.result ?? ''); const i = d.indexOf('base64,'); ok(i < 0 ? 'No se ha podido leer el logo.' : { tipo: archivo.type, b64: d.slice(i + 7) }) }
    l.onerror = () => ok('No se ha podido leer el logo.')
    l.readAsDataURL(archivo)
  })
}

