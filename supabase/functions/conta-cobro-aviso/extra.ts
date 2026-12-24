// supabase/functions/conta-cobro-aviso/extra.ts
//
// TE3b (20/12/2026) · EL AVISO DE CARGO DE UNA NOTA EXTRA (trabajo «ahora, aparte»), antes de crear su cargo en GoCardless.
// Mismo correo que el del mes (_shared/cobro/avisoDeCargo.ts, con `extra`): «Aviso de cargo · NC-… · trabajo extra · total», con el día del
// cargo y la cuenta. Por el Gmail de la empresa. No toca nada del aviso del mes.
//
//   { accion: 'extra_prueba', empresa, nota }                  → UN correo al correo de quien pulsa («[PRUEBA]»); no se apunta como enviado.
//   { accion: 'extra_enviar', empresa, nota, confirmar: true } → al cliente de la nota; apunta aviso_at y estado «avisada» (conta_extra_nota_avisada).
//
// MISMOS CERROJOS que el aviso del mes: la empresa en AVISO_CARGO_REAL (lo pone Julio), lo pulsa Julio (./autoriza.ts) con «confirmar: true»
// y la cuenta no es de demo (en la demo, solo al buzón de pruebas). Quien llama ya está comprobado (administrador o encargado) en index.ts.

import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { credencialesGoogle, enviarPorGmail, nombreVisible } from '../_shared/gmail/gmail.ts'
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from '../_shared/gmail/conexion.ts'
import { CID_LOGO, logoDeLaFirma, type LogoAviso } from '../_shared/cobros/avisoCorreo.ts'
import { hoyEnMadrid, plantillaDe } from '../_shared/cobros/plantillaAviso.ts'
import { avisoRealAbierto, componerAvisoDeCargo, ddmm, errorDeCuadre, euros, type DatosAviso } from '../_shared/cobro/avisoDeCargo.ts'
import { dejaMargenDeCargo } from '../_shared/cobro/diaSepa.ts'
import { tratoDe } from '../_shared/cobro/periodoServicios.ts'
import { SOLO_JULIO, puedeAutorizar } from './autoriza.ts'

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const UUID = /^[0-9a-f-]{36}$/i
/** Desde dónde se paga (la página pagar.html de la app de Sumied), como el recobro y los recordatorios. */
const WEB = 'https://app.sumied.com'

// deno-lint-ignore no-explicit-any
export async function avisoDelExtra(admin: any, persona: any, usuario: { id: string; email?: string | null }, empresa: string, emp: Fila, c: Fila): Promise<Fila> {
  const prueba = c.accion === 'extra_prueba'
  const cuenta = String(emp.account_id)
  const dilo = (texto: string, extra: Fila = {}) => ({ ok: false, texto, enviados: 0, ...extra })
  const nota = String(c.nota ?? '')
  if (!UUID.test(nota)) return dilo('Falta la nota extra.')
  const correoDeQuien = txt(usuario.email)
  const deVerdad = await cuentaPuedeSalir(admin, cuenta)
  const buzon = txt(Deno.env.get('CORREO_BUZON_PRUEBAS'))
  if (!prueba) {
    if (c.confirmar !== true) return dilo('No ha salido nada: falta la confirmación de una persona.')
    if (deVerdad && !avisoRealAbierto(Deno.env.get('AVISO_CARGO_REAL'), empresa)) return dilo('No ha salido nada: los avisos de cargo a clientes de esta empresa aún están cerrados (los abre Julio). Puedes mandarte una prueba.')
    if (deVerdad && !(await puedeAutorizar(admin, usuario.id))) return dilo(SOLO_JULIO)
  }
  if (prueba && !correoDeQuien) return dilo('No ha salido: no consta tu correo para mandarte la prueba.')
  if (!deVerdad && !buzon) return dilo('No ha salido: en la demo solo va al buzón de pruebas, y no hay ninguno puesto.')

  // La nota: de esta empresa, emitida (con número y día de cargo) y todavía sin cargo.
  const { data: n, error: eN } = await admin.from('conta_extra_nota')
    .select('id, party_id, cargo_extra_id, numero, medio, total_cent, cargo_el, estado, lineas').eq('id', nota).eq('company_id', empresa).maybeSingle()
  if (eN) throw new Error(`No se ha podido leer la nota extra: ${eN.message}`)
  if (!n) return dilo('Esa nota extra no está en esta empresa.')
  const porEnlace = n.medio === 'enlace'
  if (!n.numero || (!porEnlace && !n.cargo_el)) return dilo(porEnlace ? 'La nota extra aún no está emitida (sin número): primero se emite.' : 'La nota extra aún no está emitida (sin número ni día de cargo): primero se emite.')
  if (!['emitida', 'avisada'].includes(String(n.estado))) return dilo(`No ha salido nada: la nota ${n.numero} está «${n.estado}», ya no se avisa.`)
  // Nunca un aviso de un cargo que ya no se puede crear: el mismo margen que pide el candado del cargo (la prueba sí sale).
  if (!prueba && !porEnlace && !dejaMargenDeCargo(hoyEnMadrid(), String(n.cargo_el))) {
    return dilo(`No ha salido nada: el día de cargo de ${n.numero} (${ddmm(String(n.cargo_el))}) ya no deja los dos días hábiles de margen. Quita el trabajo y apúntalo otra vez.`)
  }
  const { data: e, error: eE } = await admin.from('conta_cargo_extra')
    .select('concepto, base_cent, iva_pct, iva_cent, retencion_pct, retencion_cent, total_cent, anulado_at, pausado_at, estado_aprobacion').eq('id', n.cargo_extra_id).maybeSingle()
  if (eE || !e) throw new Error(`No se ha podido leer el trabajo extra${eE ? `: ${eE.message}` : ''}`)
  if (e.anulado_at || e.pausado_at || !['no_hace_falta', 'aprobado'].includes(String(e.estado_aprobacion))) return dilo('No ha salido nada: ese trabajo extra está quitado, en pausa o espera visto bueno.')
  // CUO4 · Donde se exige aprobar el cobro, no se avisa a un cliente de un extra sin aprobar o que no cuadra (la prueba, que solo llega a quien la pide, sí).
  if (!prueba) {
    const { data: porque, error: eA } = await admin.rpc('_conta_extra_sin_aprobar', { p_extra: n.cargo_extra_id })
    if (eA) throw new Error(`No se ha podido comprobar si el trabajo extra está aprobado: ${eA.message}`)
    if (porque) return dilo(`No ha salido nada: ${String(porque)}.`)
  }

  // Quién lo recibe: el correo de la ficha, GoCardless o Bitrix (el mismo de los demás avisos).
  const party = String(n.party_id)
  const { data: p } = await admin.from('party').select('name, tax_id').eq('id', party).maybeSingle()
  const { data: cf } = await admin.from('customer_fiscal').select('legal_name, entity_kind').eq('party_id', party).maybeSingle()
  const cliente = txt(cf?.legal_name) ?? txt(p?.name) ?? 'cliente'
  const { data: cor } = await admin.rpc('_conta_recobro_correo_de', { p_party: party, p_company: empresa })
  const correoCliente = txt((cor as Fila | null)?.correo)
  if (!prueba && !correoCliente) return dilo(`No ha salido nada: ${cliente} no tiene correo (ni en su ficha, ni en GoCardless ni en Bitrix).`)

  // Por dónde sale y con qué cara: lo mismo que el aviso del mes.
  const { data: g } = await admin.from('conta_envio_gmail').select('estado, desde, desde_comprobado_at, nombre_remitente').eq('company_id', empresa).maybeSingle()
  if (g?.estado !== 'conectada') return dilo('No ha salido nada: el Gmail de la empresa no está conectado. Se conecta en Ajustes › Ejercicio.')
  const desde = txt(g.desde)
  if (!desde || !g.desde_comprobado_at) return dilo('No ha salido nada: falta comprobar desde qué dirección sale el correo de la empresa (Ajustes › Ejercicio).')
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

  // La cuenta domiciliada: las últimas cifras del mandato del cliente (GoCardless da 2).
  let cuentaFinal: string | null = null
  const { data: cc } = await admin.from('conta_cobro_cliente').select('gc_cliente_id').eq('company_id', empresa).eq('party_id', party).maybeSingle()
  if (!porEnlace && cc?.gc_cliente_id) {
    const { data: m } = await admin.from('conta_gc_mandato').select('cuenta_final').eq('company_id', empresa).eq('gc_cliente_id', String(cc.gc_cliente_id))
      .in('estado', ['pending_customer_approval', 'pending_submission', 'submitted', 'active']).order('creado', { ascending: false }).limit(1).maybeSingle()
    cuentaFinal = txt(m?.cuenta_final)
  }
  const { data: bancos } = await admin.from('treasury_account').select('iban, is_default').eq('company_id', empresa).eq('kind', 'bank').eq('is_active', true).not('iban', 'is', null).order('is_default', { ascending: false })
  const iban = txt((bancos ?? [])[0]?.iban)
  const esPersona = tratoDe(cf?.entity_kind) === 'tu'
  const hoy = hoyEnMadrid()
  const cargoEl = porEnlace ? hoy : String(n.cargo_el)
  const base = Number(e.base_cent), iva = Number(e.iva_cent), ret = Number(e.retencion_cent)
  // TE3d · Por enlace: el botón de pago de la nota (tarjeta y, si la pasarela lo tiene, Bizum). Sin pasarela lista no hay aviso: no se manda uno sin forma de pagar.
  let enlace: string | null = null
  let bizum = false
  if (porEnlace) {
    const { data: tok, error: eT } = await admin.rpc('conta_enlace_pago_extra', { p_nota: nota })
    if (eT) return dilo(`No ha salido nada: no se ha podido preparar el enlace de pago: ${eT.message}`)
    if (typeof tok !== 'string' || !tok) return dilo('No ha salido nada: la empresa no tiene tarjeta ni Bizum listos (Ajustes › Pagos y TPV): no hay con qué pagar por enlace.')
    enlace = `${WEB}/pagar.html?t=${tok}`
    // «datos» y no «ver»: ver cuenta una apertura del enlace como si el cliente lo hubiera abierto.
    const { data: dat } = await admin.rpc('conta_enlace_pago_datos', { p_token: tok })
    const dd = (dat ?? {}) as Fila
    bizum = dd.proveedor === 'redsys' ? (dd.redsys as Fila | null)?.bizum === true : dd.bizum === 'activo'
  }
  const datos: DatosAviso = {
    empresa: plantilla.nombre || nombreEmpresa, firma: plantilla.firma || nombreEmpresa, actividad: txt(fi?.lema), telefonos: plantilla.telefonos || null,
    correoContacto: plantilla.correo || null, direccion: txt(fi?.direccion), color: plantilla.color || txt(emp.color) || '#17324A',
    logo: logo ? `cid:${CID_LOGO}` : null, lugar: txt(emp.fiscal_city) ?? 'Madrid', hoy, numero: String(n.numero), mes: cargoEl.slice(0, 7),
    cliente: { nombre: cliente, nif: txt(p?.tax_id), atencion: null, primerNombre: null },
    trato: esPersona ? 'tu' : 'vosotros',
    lineas: [{ texto: String(e.concepto), cantidad: 1, precioCent: base, importeCent: base }],
    fiscal: { baseCent: base, ivaCent: iva, retencionCent: ret, retencionPct: Number(e.retencion_pct ?? 0), ivaPct: Number(e.iva_pct ?? 0) },
    totalCent: Number(n.total_cent), cargoEl, cuentaFinal, pendientes: [], recargo: null,
    pago: porEnlace ? { domiciliacion: false, transferencia: false, iban: null, titular: nombreEmpresa, tarjeta: true, bizum, enlace }
      : { domiciliacion: true, transferencia: false, iban, titular: nombreEmpresa, tarjeta: false, bizum: false, enlace: null },
    extra: { concepto: String(e.concepto), porEnlace },
  }
  if (datos.totalCent !== Number(e.total_cent)) return dilo(`No ha salido nada: la nota pide ${euros(datos.totalCent)} y el trabajo extra ${euros(Number(e.total_cent))}.`)
  const mal = errorDeCuadre(datos)
  if (mal) return dilo(`No ha salido nada: no cuadra: ${mal}`)

  const gmail: PiezasGmail = {
    f: fetch, cred: credencialesGoogle(Deno.env.get('GOOGLE_GMAIL_CLIENT_ID'), Deno.env.get('GOOGLE_GMAIL_CLIENT_SECRET')),
    ahora: () => new Date(), aleatorio: () => crypto.randomUUID().replace(/-/g, ''), sha256: async () => '',
    leer: async () => null, porHuella: async () => null, guardar: async () => {}, ponerSecreto: async () => {},
    secreto: async (x) => {
      const { data, error } = await admin.rpc('conta_envio_gmail_secreto', { p_company: x })
      if (error) throw new Error(`No se ha podido leer el permiso de Google: ${error.message}`)
      return typeof data === 'string' && data ? data : null
    },
    quitar: async (x, estado, motivo, qn) => { await admin.rpc('conta_envio_gmail_quitar', { p_company: x, p_estado: estado, p_motivo: motivo, p_quien_nombre: qn }) },
  }
  const acceso = await accesoDeLaEmpresa(gmail, empresa)
  if (!acceso.ok) return dilo(`No ha salido nada: ${acceso.texto}`, { reconectar: acceso.reconectar })
  const quien = txt((await admin.from('user_profiles').select('display_name').eq('user_id', usuario.id).eq('account_id', cuenta).maybeSingle()).data?.display_name) ?? 'Una persona de la cuenta'

  const corr = componerAvisoDeCargo(datos)
  const para = prueba ? correoDeQuien! : deVerdad ? correoCliente! : buzon!
  const aviso = prueba ? `<p style="margin:0 0 12px;padding:8px 12px;background:#FFF4D6;border-radius:6px;font-family:Arial,sans-serif;font-size:13px">PRUEBA: este correo solo te llega a ti. De verdad iría a ${correoCliente ?? 'el correo de su ficha'}.</p>` : ''
  const r = await enviarPorGmail(fetch, acceso.acceso, {
    desde, desdeNombre: nombreVisible(txt(g.nombre_remitente) ?? nombreEmpresa) ?? nombreEmpresa, para, responderA: desde,
    asunto: prueba ? `[PRUEBA] ${corr.asunto}` : corr.asunto, texto: prueba ? `PRUEBA: este correo solo te llega a ti.\n\n${corr.texto}` : corr.texto, html: aviso + corr.html, adjunto: null,
    clave: `te3b-${nota}-${prueba ? `p${Date.now()}` : 'a'}`, imagenes: logo ? [{ cid: CID_LOGO, tipo: logo.tipo, bytes: logo.bytes }] : undefined,
  })
  if (!r.ok) return dilo(`No ha salido: Gmail: ${r.porque}.`)
  if (prueba) return { ok: true, texto: `Prueba enviada a ${correoDeQuien} (${n.numero}, desde ${desde}). No le ha llegado nada al cliente.`, enviados: 1, prueba: true }
  const { error: eA } = await admin.rpc('conta_extra_nota_avisada', { p_nota: nota, p_total_cent: datos.totalCent, p_cargo_el: porEnlace ? null : cargoEl, p_para: para, p_gmail: r.id ?? null, p_por_name: quien })
  // El correo ya salió: si no se pudo apuntar, se dice (no se repite el envío a ciegas).
  if (eA) return { ok: false, texto: `El aviso de ${n.numero} salió a ${para} pero no se ha podido apuntar (${eA.message}). No lo repitas: avisa a quien lleve el sistema.`, enviados: 1 }
  return { ok: true, texto: porEnlace ? `Aviso de ${n.numero} con el enlace de pago enviado a ${para}: ${euros(datos.totalCent)}, con tarjeta${bizum ? ' o Bizum' : ''}.` : `Aviso de cargo ${n.numero} enviado a ${para}: ${euros(datos.totalCent)}, se cargan el ${ddmm(cargoEl)}.`, enviados: 1, numero: n.numero, para, total_cent: datos.totalCent, cargo_el: porEnlace ? null : cargoEl }
}
