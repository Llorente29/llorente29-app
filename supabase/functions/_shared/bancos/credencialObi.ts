// supabase/functions/_shared/bancos/credencialObi.ts
//
// CNX1 · LO QUE SE COMPRUEBA Y SE DICE AL CONECTAR EL BANCO, sin red ni base.
//   · credencialObi: el fichero que sube la persona es el de open-banking.io y
//     apunta a open-banking.io. La dirección viene DENTRO del fichero: sin
//     mirarla, un fichero manipulado haría llamar al servidor a donde quisiera.
//   · cuentasConectadas: qué cuentas da y con qué banco de la empresa va cada una.
//   · textoDeLaLectura y textoDelFallo: lo que se dice después, sin datos internos.
// Ningún texto de aquí lleva nada del contenido del fichero.

import { emparejar, type BancoEnSumied, type CuentaAgregador, type CuentaObi, type ParteCuenta } from '../bancoAgregador.ts'

/** El fichero pesa menos de 2 KB; con margen. */
export const MAX_FICHERO = 20_000
const NO_ES = 'Ese fichero no es el de open-banking.io. Tiene que ser el «credentials.json» que te da su web al crear la clave de la API.'

/** El fichero, limpio (solo lo que hace falta), o por qué no vale. */
export function credencialObi(texto: unknown): { ok: true; fichero: string } | { ok: false; texto: string } {
  if (typeof texto !== 'string' || !texto.trim()) return { ok: false, texto: 'Elige el fichero que te ha dado open-banking.io.' }
  if (texto.length > MAX_FICHERO) return { ok: false, texto: NO_ES }
  let j: Record<string, unknown>
  try { j = JSON.parse(texto.replace(/^\uFEFF/, '')) as Record<string, unknown> } catch { return { ok: false, texto: NO_ES } }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, texto: NO_ES }
  const clave = j.encryptionKey as Record<string, unknown> | undefined
  const lleno = (x: unknown): x is string => typeof x === 'string' && x.trim() !== ''
  if (!lleno(j.apiBaseUrl) || !clave || typeof clave !== 'object') return { ok: false, texto: NO_ES }
  if (!esDeOpenBankingIo(j.apiBaseUrl)) return { ok: false, texto: 'Ese fichero no apunta a open-banking.io. Descárgalo otra vez de su web y vuelve a subirlo.' }
  if (!lleno(j.apiKey) || !lleno(clave.privateKey)) return { ok: false, texto: 'A ese fichero le falta la clave. Crea una clave nueva en open-banking.io y sube el fichero que te descarga, sin abrirlo ni cambiarlo.' }
  const { apiBaseUrl, apiKey, user, service } = j
  return { ok: true, fichero: JSON.stringify({ service, apiBaseUrl, user, apiKey, encryptionKey: clave }) }
}

export function esDeOpenBankingIo(direccion: string): boolean {
  try {
    const u = new URL(direccion)
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && (u.hostname === 'open-banking.io' || u.hostname.endsWith('.open-banking.io'))
  } catch { return false }
}

export interface CuentaConectada {
  id: string; tipo: 'cuenta' | 'tarjeta'; banco: string; titular: string | null
  /** El IBAN entero (para poder darla de alta); null en una tarjeta. */
  iban: string | null
  ultimos4: string
  /** Con qué banco o tarjeta de la empresa va. Null: aún con ninguno, y no se lee. */
  va: string | null
}

/** Las cuentas que da la conexión, cada una con el banco de la empresa con el que va. */
export function cuentasConectadas(cuentas: readonly CuentaAgregador[], deObi: readonly Pick<CuentaObi, 'id' | 'aspspName'>[], bancos: readonly BancoEnSumied[],
  enlazadas: Readonly<Record<string, string>> = {}): CuentaConectada[] {
  const banco = new Map(deObi.map((a) => [a.id, a.aspspName]))
  return cuentas.map((c) => {
    const tarjeta = c.tipo === 'tarjeta'
    return { id: c.id, tipo: tarjeta ? 'tarjeta' : 'cuenta', banco: banco.get(c.id)?.trim() || 'Banco', titular: c.titular, iban: tarjeta ? null : c.iban || null,
      ultimos4: tarjeta ? c.ultimos4 ?? '' : c.iban.slice(-4), va: emparejar(c, bancos, enlazadas).banco?.nombre ?? null }
  })
}

/** «CaixaBank», «CaixaBank y BBVA»: el nombre con el que se enseña la conexión. */
export function nombreDeLosBancos(cuentas: readonly CuentaConectada[]): string {
  const n = [...new Set(cuentas.filter((c) => c.va).map((c) => c.banco))]
  return n.length < 2 ? n[0] ?? 'Banco' : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}

/** Lo que ha traído una lectura pedida por una persona. Solo las cuentas de la empresa. */
export function textoDeLaLectura(partes: readonly ParteCuenta[]): { bien: boolean; texto: string } {
  const suyas = partes.filter((p) => p.estado !== 'sin_banco_en_folvy')
  if (!suyas.length) return { bien: false, texto: 'Ninguna de las cuentas conectadas es de un banco dado de alta en esta empresa.' }
  const mal = suyas.filter((p) => p.estado === 'fallo' || p.estado === 'permiso_caducado')
  const nuevos = suyas.reduce((t, p) => t + p.nuevos + p.tarde, 0)
  const trae = nuevos === 0 ? 'No había movimientos nuevos.' : nuevos === 1 ? 'Ha entrado 1 movimiento nuevo.' : `Han entrado ${nuevos} movimientos nuevos.`
  if (!mal.length) return { bien: true, texto: trae }
  return { bien: false, texto: `${nuevos ? `${trae} ` : ''}${mal.map((p) => `${p.banco}: ${p.mensaje}`).join(' ')}` }
}

/** Un fallo de open-banking.io, dicho para la persona. Nunca lo que trae la librería, por si llevara algo del fichero. */
export function textoDelFallo(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  const codigo = (e as { status?: number } | null)?.status ?? Number(/\b([45]\d\d)\b/.exec(m)?.[1] ?? 0)
  if (codigo === 401 || codigo === 403) return 'open-banking.io no acepta la clave de este fichero. Puede estar borrada en su web: crea otra y sube el fichero nuevo.'
  if (codigo === 402) return 'open-banking.io pide revisar tu suscripción. Entra en su web y vuelve a intentarlo.'
  if (codigo === 429) return 'El banco no deja leer más veces por ahora. Vuelve a probar dentro de unas horas: la lectura de la noche sigue igual.'
  if (codigo >= 500 || /fetch|network|timed? ?out|abort/i.test(m)) return 'open-banking.io no contesta ahora mismo. Vuelve a intentarlo dentro de un rato.'
  return 'No se han podido abrir los datos del banco con este fichero. Descárgalo otra vez de open-banking.io y vuelve a subirlo, sin abrirlo ni cambiarlo.'
}
