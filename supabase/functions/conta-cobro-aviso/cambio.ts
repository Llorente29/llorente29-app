// supabase/functions/conta-cobro-aviso/cambio.ts
//
// C4 (16/12/2026) · EL AVISO DEL CAMBIO, antes de pausar las suscripciones de GoCardless (Julio, 16/12: «Avisar antes y
// pausar el 22/12»). Por el Gmail de la empresa, como el aviso de cargo (C2). Lo de dentro, puro y probado:
// _shared/cobro/avisoDeCambio.ts. A quién: los clientes con alguna suscripción activa (conta_cobro_cambio_clientes),
// una vez por cliente (conta_cobro_aviso_cambio).
//
//   { accion: 'cambio_prueba', empresa }               → UN correo al correo de quien pulsa («[PRUEBA]»), y cuántos irían.
//   { accion: 'cambio_enviar', empresa, confirmar: n } → a cada cliente que aún no lo tiene.
//
// CERROJOS para un cliente de verdad («nada a clientes sin mi OK»): lo pulsa Julio (un administrador de la plataforma),
// con la confirmación de cuántos correos salen (n, que el servidor vuelve a contar), y la cuenta no es de demo (en la
// demo, solo al buzón de pruebas).

import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { credencialesGoogle, enviarPorGmail, nombreVisible } from '../_shared/gmail/gmail.ts'
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from '../_shared/gmail/conexion.ts'
import { CID_LOGO, logoDeLaFirma, type LogoAviso } from '../_shared/cobros/avisoCorreo.ts'
import { plantillaDe } from '../_shared/cobros/plantillaAviso.ts'
import { componerAvisoDeCambio, type DatosCambio } from '../_shared/cobro/avisoDeCambio.ts'

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
/** El primer mes que carga la empresa: el siguiente al de hoy en Madrid. */
function mesSiguiente(): string {
  const [a, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()).split('-').map(Number)
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
}

interface Destino { gc: string; party: string | null; nombre: string; correo: string | null; trato: 'tu' | 'vosotros'; dia: number | null; avisado: boolean }

// deno-lint-ignore no-explicit-any
export async function avisoDelCambio(admin: any, usuario: { id: string; email?: string | null }, empresa: string, emp: Fila, c: Fila): Promise<Fila> {
  const prueba = c.accion === 'cambio_prueba'
  const cuenta = String(emp.account_id)
  const dilo = (texto: string, extra: Fila = {}) => ({ ok: false, texto, enviados: 0, ...extra })
  const correoDeQuien = txt(usuario.email)
  const deVerdad = await cuentaPuedeSalir(admin, cuenta)
  const buzon = txt(Deno.env.get('CORREO_BUZON_PRUEBAS'))
  if (prueba && !correoDeQuien) return dilo('No ha salido: no consta tu correo para mandarte la prueba.')
  if (!deVerdad && !buzon) return dilo('No ha salido: en la demo solo va al buzón de pruebas, y no hay ninguno puesto.')

  // A quién, con su correo (ficha, GoCardless o Bitrix: el mismo de los avisos de impagado).
  const { data: cl, error: eC } = await admin.rpc('conta_cobro_cambio_clientes', { p_company: empresa })
  if (eC) throw new Error(`No se han podido leer los clientes: ${eC.message}`)
  const destinos: Destino[] = []
  for (const x of (Array.isArray(cl) ? cl : []) as Fila[]) {
    const party = txt(x.party_id)
    let correo: string | null = null
    if (party) {
      const { data: cor } = await admin.rpc('_conta_recobro_correo_de', { p_party: party, p_company: empresa })
      correo = txt((cor as Fila | null)?.correo)
    }
    correo ??= txt(x.correo_gc)
    destinos.push({ gc: String(x.gc_cliente_id), party, nombre: txt(x.nombre) ?? String(x.gc_cliente_id), correo,
      trato: ['individual', 'self_employed', 'autonomo'].includes(String(x.entity_kind ?? '')) ? 'tu' : 'vosotros',
      dia: Number.isInteger(Number(x.dia)) && Number(x.dia) > 0 ? Number(x.dia) : null, avisado: !!x.avisado_at })
  }
  const pendientes = destinos.filter((d) => !d.avisado && d.correo)
  const sinCorreo = destinos.filter((d) => !d.avisado && !d.correo)
  const yaAvisados = destinos.filter((d) => d.avisado).length
  const cuantos = { clientes: destinos.length, pendientes: pendientes.length, sin_correo: sinCorreo.map((d) => d.nombre), ya_avisados: yaAvisados }
  if (!destinos.length) return dilo('No hay clientes con una suscripción activa en GoCardless: no hay a quién avisar.', cuantos)

  if (!prueba) {
    const { data: pa } = await admin.from('platform_admins').select('user_id').eq('user_id', usuario.id).eq('active', true).maybeSingle()
    if (!pa) return dilo('No ha salido nada: el aviso del cambio a los clientes lo manda Julio. Puedes mandarte una prueba.', cuantos)
    if (Number(c.confirmar) !== pendientes.length) return dilo(`No ha salido nada: confirmaste ${Number(c.confirmar) || 0} correos y ahora saldrían ${pendientes.length}. Vuelve a mirarlo.`, cuantos)
    if (!pendientes.length) return dilo('No queda nadie por avisar con correo.', cuantos)
  }

  // Por dónde sale y con qué cara: lo mismo que el aviso de cargo.
  const { data: g } = await admin.from('conta_envio_gmail').select('estado, desde, desde_comprobado_at, nombre_remitente').eq('company_id', empresa).maybeSingle()
  if (g?.estado !== 'conectada') return dilo('No ha salido nada: el Gmail de la empresa no está conectado. Se conecta en Ajustes › Ejercicio.', cuantos)
  const desde = txt(g.desde)
  if (!desde || !g.desde_comprobado_at) return dilo('No ha salido nada: falta comprobar desde qué dirección sale el correo de la empresa (Ajustes › Ejercicio).', cuantos)
  const { data: aj } = await admin.from('conta_recobro_ajuste').select('plantilla').eq('company_id', empresa).maybeSingle()
  const plantilla = plantillaDe(aj?.plantilla)
  const { data: fi } = await admin.from('conta_envio_firma').select('activa, logo_tipo, logo_b64, direccion, lema').eq('company_id', empresa).maybeSingle()
  let logo: LogoAviso | null = logoDeLaFirma(fi)
  const ruta = txt(emp.logo_path)
  if (!logo && ruta) {
    const { data: b, error: eL } = await admin.storage.from('company-logos').download(ruta)
    if (eL || !b) throw new Error(`no se ha podido bajar el logo de la empresa${eL ? `: ${eL.message}` : ''}`)
    logo = { bytes: new Uint8Array(await b.arrayBuffer()), tipo: b.type || (/\.jpe?g$/i.test(ruta) ? 'image/jpeg' : 'image/png') }
  }
  const nombreEmpresa = txt(emp.trade_name) ?? txt(emp.legal_name) ?? 'la empresa'
  const gmail: PiezasGmail = {
    f: fetch, cred: credencialesGoogle(Deno.env.get('GOOGLE_GMAIL_CLIENT_ID'), Deno.env.get('GOOGLE_GMAIL_CLIENT_SECRET')),
    ahora: () => new Date(), aleatorio: () => crypto.randomUUID().replace(/-/g, ''), sha256: async () => '',
    leer: async () => null, porHuella: async () => null, guardar: async () => {}, ponerSecreto: async () => {},
    secreto: async (e) => {
      const { data, error } = await admin.rpc('conta_envio_gmail_secreto', { p_company: e })
      if (error) throw new Error(`No se ha podido leer el permiso de Google: ${error.message}`)
      return typeof data === 'string' && data ? data : null
    },
    quitar: async (e, estado, motivo, qn) => { await admin.rpc('conta_envio_gmail_quitar', { p_company: e, p_estado: estado, p_motivo: motivo, p_quien_nombre: qn }) },
  }
  const acceso = await accesoDeLaEmpresa(gmail, empresa)
  if (!acceso.ok) return dilo(`No ha salido nada: ${acceso.texto}`, { ...cuantos, reconectar: acceso.reconectar })
  const quien = txt((await admin.from('user_profiles').select('display_name').eq('user_id', usuario.id).eq('account_id', cuenta).maybeSingle()).data?.display_name) ?? 'Una persona de la cuenta'

  const lista = prueba ? [pendientes[0] ?? destinos[0]] : pendientes
  const desdeMes = mesSiguiente()
  let enviados = 0
  const fallos: { cliente: string; texto: string }[] = []
  for (const d of lista) {
    const datos: DatosCambio = {
      empresa: plantilla.nombre || nombreEmpresa, firma: plantilla.firma || nombreEmpresa, actividad: txt(fi?.lema), telefonos: plantilla.telefonos || null,
      correoContacto: plantilla.correo || null, direccion: txt(fi?.direccion), color: plantilla.color || txt(emp.color) || '#17324A',
      logo: logo ? `cid:${CID_LOGO}` : null, trato: d.trato, dia: d.dia, desde: desdeMes,
    }
    const corr = componerAvisoDeCambio(datos)
    const para = prueba ? correoDeQuien! : deVerdad ? d.correo! : buzon!
    const marca = prueba ? `<p style="margin:0 0 12px;padding:8px 12px;background:#FFF4D6;border-radius:6px;font-family:Arial,sans-serif;font-size:13px">PRUEBA: este correo solo te llega a ti. De verdad iría a ${d.correo ?? 'el correo de su ficha'} (${d.nombre}).</p>` : ''
    const r = await enviarPorGmail(fetch, acceso.acceso, {
      desde, desdeNombre: nombreVisible(txt(g.nombre_remitente) ?? nombreEmpresa) ?? nombreEmpresa, para, responderA: desde,
      asunto: prueba ? `[PRUEBA] ${corr.asunto}` : corr.asunto, texto: prueba ? `PRUEBA: este correo solo te llega a ti.\n\n${corr.texto}` : corr.texto,
      html: marca + corr.html, adjunto: null, clave: `c4-${empresa}-${d.gc}-${prueba ? `p${Date.now()}` : 'a'}`,
      imagenes: logo ? [{ cid: CID_LOGO, tipo: logo.tipo, bytes: logo.bytes }] : undefined,
    })
    if (!r.ok) { fallos.push({ cliente: d.nombre, texto: `Gmail: ${r.porque}` }); if (r.tipo === 'limite' || r.tipo === 'permiso') break; continue }
    enviados++
    if (!prueba) {
      const { error: eA } = await admin.from('conta_cobro_aviso_cambio').insert({ company_id: empresa, gc_cliente_id: d.gc, account_id: cuenta, party_id: d.party,
        para, asunto: corr.asunto, gmail_id: r.id ?? null, quien_name: quien })
      if (eA) console.error(`conta-cobro-aviso · C4 · apuntar ${d.gc} · ${eA.message}`)
    }
  }
  const sin = sinCorreo.length ? ` ${sinCorreo.length} sin correo (${sinCorreo.slice(0, 5).map((d) => d.nombre).join(', ')}${sinCorreo.length > 5 ? '…' : ''}): hay que avisarles por otra vía.` : ''
  const texto = prueba
    ? (enviados ? `Prueba enviada a ${correoDeQuien} (como la recibiría ${lista[0].nombre}, desde ${desde}). De verdad saldrían ${pendientes.length} correos${yaAvisados ? `; ${yaAvisados} ya lo tienen` : ''}.${sin}` : `No ha salido la prueba: ${fallos[0]?.texto ?? 'sin motivo'}.`)
    : `Aviso del cambio: ${enviados} ${enviados === 1 ? 'correo enviado' : 'correos enviados'} de ${pendientes.length}${yaAvisados ? `; ${yaAvisados} ya lo tenían` : ''}${fallos.length ? `; ${fallos.length} sin enviar (${fallos.slice(0, 3).map((x) => `${x.cliente}: ${x.texto}`).join('; ')})` : ''}.${sin}`
  return { ok: fallos.length === 0 && enviados > 0, texto, enviados, fallos, prueba, ...cuantos }
}
