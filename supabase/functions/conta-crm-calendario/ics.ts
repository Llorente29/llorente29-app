// supabase/functions/conta-crm-calendario/ics.ts
//
// EMB11 · El formato de los calendarios (iCalendar, .ics), en los dos sentidos y sin ninguna librería:
//   · hacerIcs: las citas de una persona, para que su Google, Outlook o iPhone se suscriba.
//   · ocupadoDe: de un calendario de fuera, solo A QUÉ HORAS está ocupada. Ni títulos, ni personas, ni sitios salen de aquí.
// Entiende lo que mandan Google, Outlook e iCloud: horas con su zona (también los nombres de Windows), días enteros, citas que se repiten
// (cada día, semana, mes o año), días quitados y repeticiones cambiadas. Núcleo puro: tests/unit/modules/conta/crm/calendarioIcs.test.ts.

export interface CitaIcs { id: string; desde: string; hasta: string; titulo: string; sitio: string; donde: string | null; telefono: string | null; nota: string | null; cambiado_at: string; anulada: boolean }

const MIN = 60_000, DIA = 86_400_000
const SITIO: Record<string, string> = { llamada: 'Llamada', oficina: 'Oficina', video: 'Videollamada' }

const escapar = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const sello = (iso: string): string => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')

/** Una línea no pasa de 75 octetos: sigue en la de debajo, con un espacio delante. No parte una letra por la mitad. */
export function doblar(linea: string): string {
  const cod = new TextEncoder(), trozos: string[] = []
  let trozo = '', largo = 0
  for (const letra of linea) {
    const n = cod.encode(letra).length
    if (largo + n > (trozos.length ? 74 : 75)) { trozos.push(trozo); trozo = ''; largo = 0 }
    trozo += letra; largo += n
  }
  return [...trozos, trozo].join('\r\n ')
}

export function hacerIcs(citas: readonly CitaIcs[]): string {
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sumied//Citas//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Citas de Sumied', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M']
  for (const c of citas) {
    const detalle = [SITIO[c.sitio] ?? '', c.telefono ? `Teléfono: ${c.telefono}` : '', c.nota ?? ''].filter(Boolean).join('\n')
    l.push('BEGIN:VEVENT', `UID:${c.id}@citas.sumied`, `DTSTAMP:${sello(c.cambiado_at)}`, `LAST-MODIFIED:${sello(c.cambiado_at)}`, `DTSTART:${sello(c.desde)}`, `DTEND:${sello(c.hasta)}`,
      `SUMMARY:${escapar(c.titulo)}`, `DESCRIPTION:${escapar(detalle)}`, ...(c.donde ? [`LOCATION:${escapar(c.donde)}`] : []), `STATUS:${c.anulada ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT')
  }
  return [...l, 'END:VCALENDAR', ''].map(doblar).join('\r\n')
}

// ── Leer ──
interface Prop { nombre: string; param: Record<string, string>; valor: string }
/** Una hora de pared (como si fuera UTC) y su zona; `dia`: es un día entero. */
interface Hora { pared: number; zona: string; dia: boolean }
export type Tramo = [string, string]

const WINDOWS: Record<string, string> = {
  'romance standard time': 'Europe/Madrid', 'w. europe standard time': 'Europe/Berlin', 'central europe standard time': 'Europe/Budapest', 'central european standard time': 'Europe/Warsaw',
  'gmt standard time': 'Europe/London', 'greenwich standard time': 'Atlantic/Reykjavik', 'e. europe standard time': 'Europe/Bucharest', 'fle standard time': 'Europe/Helsinki', 'gtb standard time': 'Europe/Athens',
  'eastern standard time': 'America/New_York', 'central standard time': 'America/Chicago', 'mountain standard time': 'America/Denver', 'pacific standard time': 'America/Los_Angeles',
  'sa pacific standard time': 'America/Bogota', 'argentina standard time': 'America/Argentina/Buenos_Aires', 'morocco standard time': 'Africa/Casablanca',
}
const zonas = new Map<string, string>(), relojes = new Map<string, Intl.DateTimeFormat>()

function zonaDe(nombre: string | undefined, serie: string): string {
  if (!nombre) return serie
  const ya = zonas.get(nombre)
  if (ya) return ya
  const limpio = nombre.replace(/^"|"$/g, ''), z = WINDOWS[limpio.toLowerCase()] ?? limpio.replace(/^\/[^/]+\/[^/]+\//, '')
  let vale = serie
  try { new Intl.DateTimeFormat('en-US', { timeZone: z }); vale = z } catch { /* una zona que no conocemos: la del despacho */ }
  zonas.set(nombre, vale)
  return vale
}

function desfase(utc: number, zona: string): number {
  let f = relojes.get(zona)
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); relojes.set(zona, f) }
  const p: Record<string, number> = {}
  for (const x of f.formatToParts(utc)) if (x.type !== 'literal') p[x.type] = Number(x.value)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utc / 1000) * 1000
}

/** De la hora de pared de una zona, al momento. */
export function aMomento(pared: number, zona: string): number {
  if (zona === 'UTC') return pared
  const uno = pared - desfase(pared, zona)
  return pared - desfase(uno, zona)
}

function leerProp(linea: string): Prop | null {
  let comillas = false, corte = -1
  for (let i = 0; i < linea.length; i++) { if (linea[i] === '"') comillas = !comillas; else if (linea[i] === ':' && !comillas) { corte = i; break } }
  if (corte < 0) return null
  const [nombre, ...resto] = linea.slice(0, corte).split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)
  return { nombre: nombre.toUpperCase(), param: Object.fromEntries(resto.map((x) => { const i = x.indexOf('='); return [x.slice(0, i).toUpperCase(), x.slice(i + 1).replace(/^"|"$/g, '')] })), valor: linea.slice(corte + 1).trim() }
}

function leerHora(valor: string, param: Record<string, string>, serie: string): Hora | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(valor.trim())
  if (!m) return null
  return { pared: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)), zona: m[7] ? 'UTC' : zonaDe(param.TZID, serie), dia: m[4] === undefined }
}

export function duracion(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim())
  return m ? (m[1] === '-' ? -1 : 1) * ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * DIA + +(m[4] ?? 0) * 60 * MIN + +(m[5] ?? 0) * MIN + +(m[6] ?? 0) * 1000) : null
}

const DIAS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** Las horas de pared en que se repite, hasta `tope`. Incluye la primera. */
export function repeticiones(primera: Hora, regla: string, tope: number): number[] {
  const r = Object.fromEntries(regla.toUpperCase().split(';').map((x) => x.split('=') as [string, string]))
  const cada = Math.max(1, Number(r.INTERVAL ?? 1) || 1), cuantas = r.COUNT ? Number(r.COUNT) : Infinity
  let hasta = tope
  if (r.UNTIL) {
    const u = leerHora(r.UNTIL, {}, primera.zona)
    // Con «Z» es un momento; si no, una hora de pared. Un día entero vale hasta que acaba.
    if (u) hasta = Math.min(tope, u.dia ? u.pared + DIA - 1 : u.zona === 'UTC' && primera.zona !== 'UTC' ? u.pared + desfase(u.pared, primera.zona) : u.pared)
  }
  const dias = (r.BYDAY ?? '').split(',').map((x) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x)).filter((x): x is RegExpExecArray => x !== null).map((x) => ({ n: x[1] ? Number(x[1]) : 0, d: DIAS.indexOf(x[2]) }))
  const delMes = (r.BYMONTHDAY ?? '').split(',').filter(Boolean).map(Number), meses = (r.BYMONTH ?? '').split(',').filter(Boolean).map(Number), sitio = (r.BYSETPOS ?? '').split(',').filter(Boolean).map(Number)
  const p = new Date(primera.pared), hora = primera.pared % DIA, d0 = primera.pared - hora
  const semana = (r.WKST && DIAS.includes(r.WKST) ? DIAS.indexOf(r.WKST) : 1)

  const enElMes = (anio: number, mes: number): number[] => {
    const total = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate(), uno = Date.UTC(anio, mes, 1)
    let l: number[]
    if (dias.length) {
      l = []
      for (const { n, d } of dias) {
        const suyos: number[] = []
        for (let k = 1; k <= total; k++) if (new Date(uno + (k - 1) * DIA).getUTCDay() === d) suyos.push(k)
        l.push(...(n === 0 ? suyos : [suyos.at(n > 0 ? n - 1 : n)].filter((x): x is number => x !== undefined)))
      }
      if (delMes.length) l = l.filter((k) => delMes.includes(k) || delMes.includes(k - total - 1))
    } else l = (delMes.length ? delMes : [p.getUTCDate()]).map((k) => (k < 0 ? total + k + 1 : k)).filter((k) => k >= 1 && k <= total)
    l = [...new Set(l)].sort((a, b) => a - b)
    if (sitio.length) l = sitio.map((s) => l.at(s > 0 ? s - 1 : s)).filter((x): x is number => x !== undefined).sort((a, b) => a - b)
    return l.map((k) => uno + (k - 1) * DIA)
  }
  const periodo = (i: number): number[] | null => {
    if (r.FREQ === 'DAILY') { const d = d0 + i * cada * DIA; return !dias.length || dias.some((x) => x.d === new Date(d).getUTCDay()) ? [d] : [] }
    if (r.FREQ === 'WEEKLY') {
      const lunes = d0 - ((p.getUTCDay() - semana + 7) % 7) * DIA + i * cada * 7 * DIA
      return (dias.length ? dias.map((x) => x.d) : [p.getUTCDay()]).map((d) => lunes + ((d - semana + 7) % 7) * DIA).sort((a, b) => a - b)
    }
    if (r.FREQ === 'MONTHLY') { const m = p.getUTCMonth() + i * cada; return enElMes(p.getUTCFullYear() + Math.floor(m / 12), m % 12) }
    if (r.FREQ === 'YEARLY') return (meses.length ? meses.map((m) => m - 1) : [p.getUTCMonth()]).flatMap((m) => enElMes(p.getUTCFullYear() + i * cada, m))
    return null
  }
  const salen: number[] = [primera.pared]
  for (let i = 0; i < 40_000 && salen.length < cuantas; i++) {
    const l = periodo(i)
    if (l === null) break
    // Aunque un periodo no dé nada (el 31 en febrero), se sigue hasta pasar el tope.
    const suelo = r.FREQ === 'YEARLY' ? Date.UTC(p.getUTCFullYear() + i * cada, 0, 1) : r.FREQ === 'MONTHLY' ? Date.UTC(p.getUTCFullYear(), p.getUTCMonth() + i * cada, 1) : d0 + (i * cada - 1) * (r.FREQ === 'WEEKLY' ? 7 : 1) * DIA
    if (suelo > hasta) break
    for (const d of l) {
      const t = d + hora
      if (t <= primera.pared || t > hasta || (meses.length > 0 && !meses.includes(new Date(d).getUTCMonth() + 1))) continue
      if (salen.length >= cuantas) break
      salen.push(t)
    }
  }
  return salen
}

/** A qué horas está ocupada entre dos momentos, juntando lo que se pisa. */
export function ocupadoDe(ics: string, desde: number, hasta: number, zona = 'Europe/Madrid'): Tramo[] {
  if (!/BEGIN:VCALENDAR/i.test(ics.slice(0, 2000))) throw new Error('Lo que hay en ese enlace no es un calendario.')
  const lineas = ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), eventos: Prop[][] = []
  let ahora: Prop[] | null = null, dentro = 0, serie = zona
  for (const linea of lineas) {
    if (/^BEGIN:VEVENT\s*$/i.test(linea)) { ahora = []; dentro = 0; continue }
    if (/^END:VEVENT\s*$/i.test(linea)) { if (ahora) eventos.push(ahora); ahora = null; continue }
    if (!ahora) { const z = /^X-WR-TIMEZONE:(.+)$/i.exec(linea); if (z) serie = zonaDe(z[1].trim(), zona); continue }
    // Lo de dentro de un evento (sus avisos) no es el evento.
    if (/^BEGIN:/i.test(linea)) { dentro++; continue }
    if (/^END:/i.test(linea)) { dentro--; continue }
    if (dentro === 0) { const p = leerProp(linea); if (p) ahora.push(p) }
  }
  const de = (e: Prop[], n: string) => e.find((p) => p.nombre === n)
  // Las repeticiones que se han cambiado a mano: su día de siempre ya no cuenta.
  const cambiadas = new Map<string, Set<number>>()
  for (const e of eventos) {
    const rec = de(e, 'RECURRENCE-ID'), uid = de(e, 'UID')?.valor
    const h = rec && leerHora(rec.valor, rec.param, serie)
    if (h && uid) cambiadas.set(uid, (cambiadas.get(uid) ?? new Set()).add(aMomento(h.pared, h.zona)))
  }
  const tramos: [number, number][] = []
  for (const e of eventos) {
    const uid = de(e, 'UID')?.valor ?? ''
    if (uid.endsWith('@citas.sumied') || de(e, 'STATUS')?.valor.toUpperCase() === 'CANCELLED' || de(e, 'TRANSP')?.valor.toUpperCase() === 'TRANSPARENT'
      || de(e, 'X-MICROSOFT-CDO-BUSYSTATUS')?.valor.toUpperCase() === 'FREE') continue
    const ini = de(e, 'DTSTART'), empieza = ini && leerHora(ini.valor, ini.param, serie)
    if (!empieza) continue
    const fin = de(e, 'DTEND'), acaba = fin && leerHora(fin.valor, fin.param, serie), dur = de(e, 'DURATION')
    const largo = acaba ? aMomento(acaba.pared, acaba.zona) - aMomento(empieza.pared, empieza.zona) : (dur && duracion(dur.valor)) ?? (empieza.dia ? DIA : 0)
    if (largo <= 0) continue
    const regla = de(e, 'RRULE'), quitados = new Set<number>(de(e, 'RECURRENCE-ID') ? [] : cambiadas.get(uid) ?? [])
    for (const x of e.filter((p) => p.nombre === 'EXDATE')) for (const v of x.valor.split(',')) { const h = leerHora(v, x.param, serie); if (h) quitados.add(aMomento(h.pared, h.zona)) }
    const mas = e.filter((p) => p.nombre === 'RDATE').flatMap((x) => x.valor.split(',').map((v) => leerHora(v, x.param, serie))).filter((h): h is Hora => !!h).map((h) => aMomento(h.pared, h.zona))
    const veces = (regla ? repeticiones(empieza, regla.valor, hasta + DIA) : [empieza.pared]).map((t) => aMomento(t, empieza.zona))
    for (const t of [...veces, ...mas]) if (!quitados.has(t) && t < hasta && t + largo > desde) tramos.push([Math.max(t, desde), Math.min(t + largo, hasta)])
  }
  tramos.sort((a, b) => a[0] - b[0])
  const juntos: [number, number][] = []
  for (const t of tramos) { const u = juntos.at(-1); if (u && t[0] <= u[1]) u[1] = Math.max(u[1], t[1]); else juntos.push([...t]) }
  return juntos.map(([a, b]) => [new Date(a).toISOString(), new Date(b).toISOString()])
}

/** Solo Google, Outlook e iCloud, y por https: el servidor no abre cualquier dirección (ni siguiendo una redirección). */
export function esDeCalendario(url: string): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  return u.protocol === 'https:' && !u.username && !u.password && !u.port
    && (u.hostname === 'calendar.google.com' || /^outlook\.(office365|office|live)\.com$/.test(u.hostname) || /^p\d+-(caldav|calendars|calendarws)\.icloud\.com$/.test(u.hostname))
}
