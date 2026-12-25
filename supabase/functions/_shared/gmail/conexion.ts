// supabase/functions/_shared/gmail/conexion.ts
//
// R23s · «CONECTAR CON GOOGLE» en Ajustes › Ejercicio › «Envío de facturas a clientes». Lo que hace la función
// conta-envio-gmail, sin Deno: la base y la red llegan en `Piezas`, para probarlo entero con un Google simulado
// (tests/unit/modules/conta/r23s/conexion.test.ts).
//
//   · conectar: sin el alta de Sumied en Google (sus credenciales en los secretos del servidor), no se va a Google y se
//     dice qué falta. Con ella, la página de Google con un único permiso (enviar correo) y un «state» que vale 20 minutos
//     (aquí solo queda su huella).
//   · vuelta: el código por el permiso que dura, al Vault; la conexión, «conectada». La dirección desde la que sale hay
//     que comprobarla otra vez (puede ser otra cuenta).
//   · desde: la dirección desde la que sale (la de la cuenta o una de sus «Enviar como») y un correo de prueba, desde ella,
//     a quien lo pide. Con solo el permiso de enviar, Google no deja ver la lista de «Enviar como», y si la dirección no
//     está en ella Gmail cambia el «De» sin avisar: por eso se comprueba a ojo, una vez («Ha llegado bien»).
//   · desconectar: se le dice a Google que el permiso ya no vale y se borra del Vault.
//   · Si Google ya no acepta el permiso: «hay que volver a conectar», el permiso fuera del Vault, y no sale nada.

import { cambiarCodigo, accesoGmail, enviarPorGmail, FalloGmail, FALTA_ALTA_EN_GOOGLE, nombreVisible, paginaDeGoogle, revocar, type CredencialesGoogle } from './gmail.ts'
import { correoValido } from '../facturaVentaCorreo.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** Cuánto vale una autorización empezada (el «state»): lo que tarda una persona en entrar en Google y aceptar. */
export const MINUTOS_AUTORIZAR = 20

export interface FilaGmail {
  company_id: string; account_id: string; estado: 'sin_conectar' | 'conectada' | 'reconectar'
  desde: string | null; estado_oauth_at: string | null; vuelta: string | null
  /** A16 · El nombre que ve el cliente en «De». Null: el de la empresa. */
  nombre_remitente?: string | null
}

export interface Piezas {
  f: Fetch
  cred: CredencialesGoogle | null
  leer: (empresa: string) => Promise<FilaGmail | null>
  porHuella: (huella: string) => Promise<FilaGmail | null>
  /** Escribe en conta_envio_gmail (crea la fila si no está). */
  guardar: (empresa: string, cuenta: string, cambios: Record<string, unknown>) => Promise<void>
  secreto: (empresa: string) => Promise<string | null>
  ponerSecreto: (empresa: string, valor: string) => Promise<void>
  /** conta_envio_gmail_quitar: el permiso fuera del Vault y la conexión «sin_conectar» o «reconectar». */
  quitar: (empresa: string, estado: 'sin_conectar' | 'reconectar', motivo: string | null, quien: string | null) => Promise<void>
  ahora: () => Date
  aleatorio: () => string
  sha256: (s: string) => Promise<string>
}

export type Respuesta = { ok: true; texto: string; url?: string; empresa?: string } | { ok: false; texto: string; reconectar?: boolean }

/** Antes de ir a Google: el «state» (su huella queda en la base) y la página de Google. */
export async function empezarConexion(p: Piezas, empresa: string, cuenta: string, vuelta: string | null): Promise<Respuesta> {
  if (!p.cred) return { ok: false, texto: FALTA_ALTA_EN_GOOGLE }
  if (!vuelta) return { ok: false, texto: 'Esta dirección de Sumied no puede volver de Google: entra por app.sumied.com y vuelve a pulsar «Conectar con Google».' }
  const state = p.aleatorio()
  await p.guardar(empresa, cuenta, { estado_oauth_huella: await p.sha256(state), estado_oauth_at: p.ahora().toISOString(), vuelta })
  return { ok: true, texto: 'Vas a Google: entra con la cuenta del correo de la empresa y acepta «Enviar correo electrónico en tu nombre».', url: paginaDeGoogle(p.cred, vuelta, state) }
}

/** Google vuelve con el código: el permiso al Vault y la conexión, «conectada». */
export async function terminarConexion(p: Piezas, state: string, code: string, quien: string | null, puede: (fila: FilaGmail) => Promise<boolean>): Promise<Respuesta> {
  if (!p.cred) return { ok: false, texto: FALTA_ALTA_EN_GOOGLE }
  if (!/^[0-9a-f]{64}$/.test(state) || !code) return { ok: false, texto: 'Google ha vuelto sin el permiso. Vuelve a pulsar «Conectar con Google».' }
  const fila = await p.porHuella(await p.sha256(state))
  if (!fila || !fila.vuelta) return { ok: false, texto: 'Esta autorización ya se usó o no es de Sumied. Vuelve a pulsar «Conectar con Google».' }
  if (!(await puede(fila))) return { ok: false, texto: 'Solo un administrador o un encargado de la empresa conecta su correo.' }
  // El «state» vale una vez, salga bien o mal.
  await p.guardar(fila.company_id, fila.account_id, { estado_oauth_huella: null, estado_oauth_at: null })
  if (!fila.estado_oauth_at || p.ahora().getTime() - Date.parse(fila.estado_oauth_at) > MINUTOS_AUTORIZAR * 60_000) {
    return { ok: false, texto: `La autorización ha caducado (vale ${MINUTOS_AUTORIZAR} minutos). Vuelve a pulsar «Conectar con Google».` }
  }
  try {
    const t = await cambiarCodigo(p.f, p.cred, code, fila.vuelta)
    await p.ponerSecreto(fila.company_id, t.renovacion)
  } catch (e) {
    return { ok: false, texto: e instanceof Error ? e.message : String(e) }
  }
  await p.guardar(fila.company_id, fila.account_id, {
    estado: 'conectada', motivo: null, desde_comprobado_at: null, desde_comprobado_por: null, prueba_at: null,
    conectado_at: p.ahora().toISOString(), conectado_por: quien,
  })
  return { ok: true, empresa: fila.company_id, texto: 'Conectado con Google. Ahora escribe desde qué dirección salen las facturas y manda el correo de prueba.' }
}

/** Con el permiso de Google de la empresa, uno de un rato. Si Google ya no lo acepta, la deja en «volver a conectar». */
export async function accesoDeLaEmpresa(p: Piezas, empresa: string): Promise<{ ok: true; acceso: string } | { ok: false; texto: string; reconectar: boolean; pasajero?: boolean }> {
  if (!p.cred) return { ok: false, texto: FALTA_ALTA_EN_GOOGLE, reconectar: false }
  const renovacion = await p.secreto(empresa)
  if (!renovacion) {
    await p.quitar(empresa, 'reconectar', 'Falta el permiso de Google en Sumied.', null)
    return { ok: false, texto: 'Falta el permiso de Google: vuelve a conectar en Ajustes › Ejercicio.', reconectar: true }
  }
  try {
    return { ok: true, acceso: await accesoGmail(p.f, p.cred, renovacion) }
  } catch (e) {
    if (e instanceof FalloGmail && e.tipo === 'permiso') {
      await p.quitar(empresa, 'reconectar', e.message, null)
      return { ok: false, texto: e.message, reconectar: true }
    }
    // Lo que no es de Google (la red): tampoco ha salido nada, solo se pedía el permiso.
    return { ok: false, texto: e instanceof Error ? e.message : String(e), reconectar: false, pasajero: !(e instanceof FalloGmail) || e.pasajero }
  }
}

/** La dirección desde la que sale y el correo de prueba, desde ella, a `para` (quien lo pide). */
export async function mandarPrueba(p: Piezas, empresa: string, cuenta: string, desdeEscrito: string, paraEscrito: string | null, nombreEmpresa: string): Promise<Respuesta> {
  const desde = correoValido(desdeEscrito)
  if (!desde) return { ok: false, texto: `«${String(desdeEscrito).slice(0, 80)}» no es una dirección de correo que valga.` }
  const para = correoValido(paraEscrito) ?? desde
  const fila = await p.leer(empresa)
  if (fila?.estado !== 'conectada') return { ok: false, texto: fila?.estado === 'reconectar' ? 'Primero vuelve a conectar con Google.' : 'Primero conecta con Google.', reconectar: fila?.estado === 'reconectar' }
  const a = await accesoDeLaEmpresa(p, empresa)
  if (!a.ok) return { ok: false, texto: a.texto, reconectar: a.reconectar }
  // A16 · El nombre que ve el cliente en «De»: el de Ajustes o, si no hay, el de la empresa.
  const nombre = nombreVisible(fila.nombre_remitente) ?? nombreVisible(nombreEmpresa)
  const texto = [
    `Este es el correo de prueba de Sumied para ${nombreEmpresa || 'la empresa'}.`,
    '',
    `Si en «De» pone ${desde}, todo está bien: vuelve a Sumied y pulsa «Ha llegado bien». Las facturas saldrán desde ahí${nombre ? `, con «${nombre}» como remitente` : ''}.`,
    `Si pone otra dirección, pulsa «Ha llegado desde otra»: en ese Gmail, ${desde} tiene que estar en Configuración › Cuentas › «Enviar como».`,
  ].join('\n')
  const r = await enviarPorGmail(p.f, a.acceso, {
    desde, desdeNombre: nombre, para, responderA: null, asunto: 'Prueba de Sumied: ¿desde qué dirección llega?', texto,
    html: `<div style="font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:#0B1F3B;line-height:1.5">${texto.split('\n\n').map((x) => `<p>${x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br />')}</p>`).join('')}</div>`,
    adjunto: null, clave: `r23s-prueba-${p.aleatorio().slice(0, 16)}`,
  })
  if (!r.ok) {
    if (r.tipo === 'permiso') await p.quitar(empresa, 'reconectar', r.porque, null)
    return { ok: false, texto: `No ha salido el correo de prueba: ${r.porque}.`, reconectar: r.tipo === 'permiso' }
  }
  await p.guardar(empresa, cuenta, { desde, prueba_para: para, prueba_at: p.ahora().toISOString(), desde_comprobado_at: null, desde_comprobado_por: null })
  return { ok: true, texto: `Te he mandado un correo de prueba a ${para}. Ábrelo y mira qué pone en «De».` }
}

/** Desconectar: se le dice a Google que el permiso ya no vale y se borra de Sumied (aunque Google no conteste). */
export async function desconectar(p: Piezas, empresa: string, quien: string | null): Promise<Respuesta> {
  const renovacion = await p.secreto(empresa)
  const avisado = renovacion ? await revocar(p.f, renovacion) : true
  await p.quitar(empresa, 'sin_conectar', null, quien)
  return {
    ok: true,
    texto: avisado
      ? 'Desconectado: Sumied ya no puede enviar desde ese Gmail.'
      : 'Desconectado en Sumied: ya no puede enviar desde ese Gmail. Google no ha contestado; si quieres, quita también a Sumied en tu cuenta de Google › Seguridad › Aplicaciones de terceros.',
  }
}
