// supabase/functions/_shared/cobros/recobroEnviar.ts
//
// R24 · paso 3 · Mandar UN aviso de recobro, ya confirmado por una persona. Sin Deno ni red propia: lo que toca fuera llega
// en `Piezas`, para que las unitarias lo prueben con un Gmail simulado (tests/unit/modules/conta/r24/recobroCorreo.test.ts).
// Lo usa conta-recobro-avisar.
//
// Sale por el MISMO camino que las facturas (#889, R23s): el Gmail de la empresa, desde la misma dirección comprobada en
// Ajustes › Ejercicio › «Envío de facturas a clientes» (conta_envio_gmail). No hay otro proveedor.
//
// En orden, y si algo falla no se sigue (regla 8: siempre devuelve qué ha pasado, en palabras):
//   1. LA PUERTA DE LA BASE (conta_recobro_aviso_empezar, con la sesión de quien confirma): «Reclamar solo», el TPV, el
//      Gmail de la empresa, el estado del recibo, lo pagado por otra vía, la parada, el correo de la ficha, cuántos avisos
//      van y que no haya salido otro hoy. Si dice que no, no se apunta nada y no se toca Gmail.
//   2. La puerta de las demos: una cuenta de demostración solo manda al buzón de pruebas fijo.
//   3. El freno de siempre: «recobro_aviso» en CORREO_MARCA_ABIERTOS, cerrado hasta que Julio lo abra.
//   4. El correo (el texto de Ajustes o el borrador), con su enlace de pago, por el Gmail de la empresa.
//   5. El resultado, en el registro del aviso (conta_recobro_aviso_resultado, con la clave de servicio). Si Gmail pone un
//      límite, se dice y quien llama para; si Google ya no acepta el permiso, «volver a conectar».

import { correoRecobro } from './recobroCorreo.ts'
import type { TipoFallo } from '../gmail/gmail.ts'

export const PLANTILLA_RECOBRO = 'recobro_aviso'

export interface Empezado {
  aviso: string; para: string; token: string; n: number; de: number; mes: string; cliente: string
  devuelto_cent: number; recargo_cent: number; total_cent: number
  empresa: string; empresa_correo: string | null; asunto: string | null; cuerpo: string | null
  account_id: string; company_id: string
  /** La dirección comprobada del Gmail de la empresa (la misma de las facturas). La pone la base. */
  gmail_desde: string | null
}

/** El correo para el Gmail de la empresa (sin adjunto: el aviso lleva el enlace de pago). */
export interface CorreoPorGmail { desde: string; desdeNombre: string; para: string; responderA: string; asunto: string; texto: string; html: string }

export interface Piezas {
  empezar: (recibo: string, aMano: boolean, quien: string | null) => Promise<{ ok: true; e: Empezado } | { ok: false; porque: string }>
  apuntar: (aviso: string, ok: boolean, proveedorId: string | null, motivo: string | null, remitente: string | null, asunto: string | null) => Promise<void>
  esDeVerdad: (accountId: string) => Promise<boolean>
  frenoAbierto: (para: string) => boolean
  /** La dirección de la página de pago (pagar.html?r=<token>) con el origen ya comprobado. */
  enlace: (token: string) => string
  /** El Gmail de la empresa (el camino de las facturas): o el id del mensaje, o qué ha pasado (permiso, límite u otro). */
  gmail: (empresa: string, c: CorreoPorGmail, aviso: string) => Promise<{ ok: true; id: string } | { ok: false; tipo: TipoFallo; porque: string }>
  buzonDePruebas: string | null
}

export interface Resultado {
  enviado: boolean; texto: string; para?: string; aviso?: string; demo?: boolean
  /** Gmail ha puesto un límite: quien llama para y se sigue después. */
  limite?: boolean
  /** Google ya no acepta el permiso: hay que volver a conectar (Ajustes › Ejercicio). */
  reconectar?: boolean
}

/** La dirección del Gmail, si vale. */
function correoValido(x: string | null | undefined): string | null {
  const s = String(x ?? '').trim().toLowerCase()
  return /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(s) ? s : null
}

export async function enviarAvisoRecobro(p: Piezas, recibo: string, aMano: boolean, quien: string | null): Promise<Resultado> {
  const ini = await p.empezar(recibo, aMano, quien)
  if (!ini.ok) return { enviado: false, texto: ini.porque }
  const e = ini.e
  try {
    return await seguir(p, e)
  } catch (x) {
    // Un corte a mitad no dice si salió (Sumied no lee el correo de la empresa): se dice dónde mirarlo antes de repetir.
    const texto = `No se sabe si ha salido el aviso a ${e.cliente}: ${x instanceof Error ? x.message : String(x)}. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.`
    await p.apuntar(e.aviso, false, null, texto, null, null).catch(() => undefined)
    return { enviado: false, texto, para: e.para, aviso: e.aviso }
  }
}

async function seguir(p: Piezas, e: Empezado): Promise<Resultado> {
  const fallo = async (texto: string, rem: string | null = null, asunto: string | null = null, extra: Partial<Resultado> = {}): Promise<Resultado> => {
    await p.apuntar(e.aviso, false, null, texto, rem, asunto)
    return { enviado: false, texto, para: e.para, aviso: e.aviso, ...extra }
  }
  let para = e.para
  let demo = false
  if (!(await p.esDeVerdad(e.account_id))) {
    const b = (p.buzonDePruebas ?? '').trim()
    if (!b) return fallo(`No se ha enviado el aviso a ${e.cliente}: en la demo el correo solo va al buzón de pruebas, y no hay ninguno puesto.`)
    para = b
    demo = true
  }
  if (!demo && !p.frenoAbierto(para)) return fallo(`No se ha enviado el aviso a ${e.cliente} (${para}): los avisos de impagados aún están cerrados (los abre Julio).`)
  const desde = correoValido(e.gmail_desde)
  if (!desde) return fallo(`No se ha enviado el aviso a ${e.cliente}: falta comprobar desde qué dirección del Gmail de la empresa sale el correo (Ajustes › Ejercicio).`)
  const c = correoRecobro({ asunto: e.asunto, cuerpo: e.cuerpo }, {
    cliente: e.cliente, mes: e.mes, devueltoCent: e.devuelto_cent, recargoCent: e.recargo_cent, empresa: e.empresa, enlace: p.enlace(e.token), n: e.n, de: e.de,
  })
  const r = await p.gmail(e.company_id, { desde, desdeNombre: e.empresa, para, responderA: desde, asunto: c.asunto, texto: c.texto, html: c.html }, e.aviso)
  if (!r.ok) {
    if (r.tipo === 'limite') return fallo(`No se ha enviado el aviso a ${e.cliente}: Gmail ha puesto un límite de envíos a esta cuenta por ahora. Los que faltan, se envían más tarde.`, desde, c.asunto, { limite: true })
    if (r.tipo === 'permiso') return fallo(`No se ha enviado el aviso a ${e.cliente}: Google ya no deja a Sumied enviar desde el Gmail de la empresa. Vuelve a conectar en Ajustes › Ejercicio.`, desde, c.asunto, { reconectar: true })
    return fallo(`No se ha enviado el aviso a ${e.cliente} (${para}): Gmail lo ha rechazado (${r.porque}).`, desde, c.asunto)
  }
  await p.apuntar(e.aviso, true, r.id, null, desde, c.asunto)
  return {
    enviado: true, para, aviso: e.aviso, ...(demo ? { demo: true } : {}),
    texto: demo ? `Enviado el aviso ${e.n} de ${e.de} al buzón de pruebas (${para}) desde ${desde}: en la demo no se manda a ${e.para}.` : `Enviado el aviso ${e.n} de ${e.de} a ${e.cliente} (${para}) desde ${desde}.`,
  }
}
