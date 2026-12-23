// tests/unit/modules/conta/conector/reescritura.ts
//
// A dónde lleva vercel.json una dirección: la primera regla que casa, por orden (lo que hace Vercel, para rutas sin parámetros).
interface Regla { source: string; has?: { type: string; value: string }[]; destination: string }

export function destinoDe(reglas: Regla[], ruta: string, host: string): string | null {
  const r = reglas.find((x) => (x.source === ruta || x.source === '/(.*)')
    && (x.has ?? []).every((h) => h.type === 'host' && new RegExp(`^${h.value}$`).test(host)))
  return r?.destination ?? null
}
