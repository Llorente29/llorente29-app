// Una base de mentira para las lecturas de BS1: devuelve las filas de cada tabla (las consultas en pausa, ninguna) y apunta
// con qué filtros se pidieron.
type Fila = Record<string, unknown>
export function base(filas: Record<string, Fila[]> = {}, falla = '') {
  const consultas: { tabla: string; filtros: string[] }[] = []
  const from = (tabla: string) => {
    const c = { tabla, filtros: [] as string[] }
    consultas.push(c)
    const q: unknown = new Proxy({}, {
      get: (_, metodo: string) => {
        if (metodo === 'then') {
          const pausada = c.filtros.includes('estado=paused')
          return (ok: (x: unknown) => unknown) => ok(tabla === falla ? { data: null, error: { message: 'x' } } : { data: pausada ? [] : filas[tabla] ?? [], error: null })
        }
        return (...a: unknown[]) => { if (metodo === 'eq') c.filtros.push(`${String(a[0])}=${String(a[1])}`); return q }
      },
    })
    return q
  }
  return { db: { from }, consultas }
}
