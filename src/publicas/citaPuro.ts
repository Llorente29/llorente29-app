// src/publicas/citaPuro.ts
//
// EMB11 · Los huecos libres, por días y en la hora del despacho. Sin nada de la página: tests/unit/modules/conta/crm/embudos/paginaCita.test.ts.
export interface Dia { clave: string; semana: string; numero: string; mes: string; huecos: { iso: string; hora: string }[] }

export function porDias(huecos: readonly string[], zona: string): Dia[] {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { timeZone: zona, ...o })
  const clave = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }), semana = f({ weekday: 'short' }), numero = f({ day: 'numeric' }), mes = f({ month: 'short' }), hora = f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const m = new Map<string, Dia>()
  for (const iso of [...huecos].sort((a, b) => Date.parse(a) - Date.parse(b))) {
    const d = new Date(iso), k = clave.format(d)
    if (!m.has(k)) m.set(k, { clave: k, semana: semana.format(d), numero: numero.format(d), mes: mes.format(d), huecos: [] })
    m.get(k)!.huecos.push({ iso, hora: hora.format(d) })
  }
  return [...m.values()]
}
export const enPalabras = (iso: string, zona: string): string => {
  const d = new Date(iso)
  return `${new Intl.DateTimeFormat('es-ES', { timeZone: zona, weekday: 'long', day: 'numeric', month: 'long' }).format(d)} a las ${new Intl.DateTimeFormat('es-ES', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)}`
}
/** Si el reloj del cliente va con otra hora que la del despacho, se le dice. */
export const otraHora = (zona: string, iso: string): boolean => {
  const h = (z?: string) => new Intl.DateTimeFormat('es-ES', { ...(z && { timeZone: z }), day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
  return h(zona) !== h()
}
