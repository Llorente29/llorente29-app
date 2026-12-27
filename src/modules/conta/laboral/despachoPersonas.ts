// src/modules/conta/laboral/despachoPersonas.ts
//
// LAB3a · Las cuentas de «Todas las empresas»: de las filas de lab_despacho_personas (quién consta en las cuotas de
// gestión laboral) a la cifra, su desglose y la lista por cliente. Puro, sin React.

export interface FilaPersona {
  party_id: string
  codigo: string | null
  cliente: string
  company_id: string | null
  responsable: string | null
  persona: string
  /** Primer mes en la cuota (AAAA-MM-01). */
  desde: string
  /** Último mes incluido, o null si sigue. */
  hasta: string | null
  futura: boolean
}

/** «sigue» es lo que se cuenta; lo que acaba este mes o empieza más adelante se dice aparte, sin sumarse. */
export type Situacion = 'sigue' | 'acaba' | 'empieza'

export interface Persona { nombre: string; desde: string; hasta: string | null; situacion: Situacion }

export interface ClientePersonas {
  partyId: string
  codigo: string
  cliente: string
  companyId: string | null
  responsable: string | null
  personas: Persona[]
  siguen: number
  acaban: number
  empiezan: number
}

export interface Resumen {
  clientes: ClientePersonas[]
  siguen: number
  /** Clientes con alguien que sigue. */
  conGente: number
  enSumied: number
  fuera: number
  acaban: number
  empiezan: number
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesDe = (fecha: string): string => MESES[Number(fecha.slice(5, 7)) - 1] ?? ''
export const mesYAno = (fecha: string): string => `${mesDe(fecha)} de ${fecha.slice(0, 4)}`
export function mesSiguiente(hoy: string): string {
  const [a, m] = hoy.split('-').map(Number)
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`
}

export function situacion(f: Pick<FilaPersona, 'futura' | 'hasta'>, hoy: string): Situacion {
  if (f.futura) return 'empieza'
  return f.hasta !== null && f.hasta < mesSiguiente(hoy) ? 'acaba' : 'sigue'
}

export function resumir(filas: readonly FilaPersona[], hoy: string): Resumen {
  const por = new Map<string, ClientePersonas>()
  for (const f of filas) {
    let c = por.get(f.party_id)
    if (!c) {
      c = { partyId: f.party_id, codigo: f.codigo ?? '', cliente: f.cliente, companyId: f.company_id, responsable: f.responsable, personas: [], siguen: 0, acaban: 0, empiezan: 0 }
      por.set(f.party_id, c)
    }
    const s = situacion(f, hoy)
    c.personas.push({ nombre: f.persona, desde: f.desde, hasta: f.hasta, situacion: s })
    if (s === 'sigue') c.siguen++; else if (s === 'acaba') c.acaban++; else c.empiezan++
  }
  const clientes = [...por.values()].sort((a, b) => b.siguen - a.siguen || a.cliente.localeCompare(b.cliente, 'es'))
  for (const c of clientes) c.personas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const suma = (f: (c: ClientePersonas) => number) => clientes.reduce((n, c) => n + f(c), 0)
  return {
    clientes,
    siguen: suma((c) => c.siguen),
    conGente: clientes.filter((c) => c.siguen > 0).length,
    enSumied: suma((c) => (c.companyId ? c.siguen : 0)),
    fuera: suma((c) => (c.companyId ? 0 : c.siguen)),
    acaban: suma((c) => c.acaban),
    empiezan: suma((c) => c.empiezan),
  }
}

const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Buscar por código, cliente o trabajador (sin tildes). */
export function buscar(clientes: readonly ClientePersonas[], texto: string): ClientePersonas[] {
  const q = plano(texto.trim())
  if (!q) return [...clientes]
  return clientes.filter((c) => plano(`${c.codigo} ${c.cliente}`).includes(q) || c.personas.some((p) => plano(p.nombre).includes(q)))
}

export const trabajadores = (n: number): string => (n === 1 ? '1 trabajador' : `${n} trabajadores`)
