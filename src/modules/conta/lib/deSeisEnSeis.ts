// src/modules/conta/lib/deSeisEnSeis.ts
//
// Lecturas a la vez, como mucho seis: ni una detrás de otra (cada una espera la red) ni todas de golpe (la base de
// pruebas y la de producción son pequeñas). No para si una falla: quien la usa ya tiene su error guardado donde toca.
export async function deSeisEnSeis(lecturas: readonly (() => Promise<unknown>)[]): Promise<void> {
  const pendientes = [...lecturas]
  const seguir = async (): Promise<void> => {
    for (let leer = pendientes.shift(); leer; leer = pendientes.shift()) await leer().catch(() => undefined)
  }
  await Promise.all(Array.from({ length: 6 }, seguir))
}
