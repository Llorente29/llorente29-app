// src/modules/conta/crm/embudos/clientes/varias.ts
//
// EMB3 · Lo mismo a varias fichas: una por una y sin parar en la que falle. Dice cuántas han ido bien y cuáles no y por qué
// (regla 8); si no ha ido ninguna, es un fallo. Núcleo puro: tests/unit/modules/conta/crm/embudos/pide.test.ts.
export interface Hechas<T> { bien: T[]; resto: string }

export async function aTodas<T extends { nombre: string }>(ts: readonly T[], cosa: (t: T) => Promise<unknown>): Promise<Hechas<T>> {
  const bien: T[] = [], mal: string[] = []
  for (const t of ts) {
    try { await cosa(t); bien.push(t) } catch (e) { mal.push(`${ts.length > 1 ? `${t.nombre}: ` : ''}${(e instanceof Error ? e.message : String(e)).replace(/\.?$/, '.')}`) }
  }
  if (!bien.length) throw new Error(mal.join(' '))
  return { bien, resto: mal.length ? ` ${mal.length === 1 ? 'Una no ha podido ser' : `${mal.length} no han podido ser`}. ${mal.join(' ')}` : '' }
}
