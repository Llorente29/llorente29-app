// supabase/functions/_shared/cobros/recobroEnviar.ts
//
// R24 · paso 3 · Mandar UN aviso de recobro, ya confirmado por una persona. Sin Deno ni red propia: lo que toca fuera llega
// en `Piezas`, para que las unitarias lo prueben con un proveedor simulado (tests/unit/modules/conta/r24/enviar.test.ts).
// Lo usa conta-recobro-avisar. La misma forma que el envío de facturas del R23i (PR #889): la puerta de la base, la de las
// demos, el freno de siempre, el remitente de Sumied y Resend, y el resultado en el registro.
//
// En orden, y si algo falla no se sigue (regla 8: siempre devuelve qué ha pasado, en palabras):
//   1. LA PUERTA DE LA BASE (conta_recobro_aviso_empezar, con la sesión de quien confirma): «Reclamar solo», el TPV, el
//      estado del recibo, la parada, el correo de la ficha, cuántos avisos van y que no haya salido otro hoy. Si dice que
//      no, no se apunta nada y no se toca el proveedor.
//   2. La puerta de las demos: una cuenta de demostración solo manda al buzón de pruebas fijo.
//   3. El freno de siempre: «recobro_aviso» en CORREO_MARCA_ABIERTOS, cerrado hasta que Julio lo abra.
//   4. El correo (el texto de Ajustes o el borrador), con su enlace de pago, al proveedor.
//   5. El resultado, en el registro del aviso (conta_recobro_aviso_resultado, con la clave de servicio).

import { correoRecobro } from './recobroCorreo.ts'

export const PLANTILLA_RECOBRO = 'recobro_aviso'

export interface Empezado {
  aviso: string; para: string; token: string; n: number; de: number; mes: string; cliente: string
  devuelto_cent: number; recargo_cent: number; total_cent: number
  empresa: string; empresa_correo: string | null; asunto: string | null; cuerpo: string | null
  account_id: string; company_id: string
}

export interface CorreoAlProveedor { from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string }

export interface Piezas {
  empezar: (recibo: string, aMano: boolean, quien: string | null) => Promise<{ ok: true; e: Empezado } | { ok: false; porque: string }>
  apuntar: (aviso: string, ok: boolean, proveedorId: string | null, motivo: string | null, remitente: string | null, asunto: string | null) => Promise<void>
  esDeVerdad: (accountId: string) => Promise<boolean>
  frenoAbierto: (para: string) => boolean
  /** La dirección de la página de pago (pagar.html?r=<token>) con el origen ya comprobado. */
  enlace: (token: string) => string
  remitente: (empresa: string) => string
  mandar: (c: CorreoAlProveedor, aviso: string) => Promise<{ ok: true; id: string } | { ok: false; porque: string }>
  buzonDePruebas: string | null
}

export interface Resultado { enviado: boolean; texto: string; para?: string; aviso?: string; demo?: boolean }

export async function enviarAvisoRecobro(p: Piezas, recibo: string, aMano: boolean, quien: string | null): Promise<Resultado> {
  const ini = await p.empezar(recibo, aMano, quien)
  if (!ini.ok) return { enviado: false, texto: ini.porque }
  const e = ini.e
  try {
    return await seguir(p, e)
  } catch (x) {
    const texto = `No se ha enviado el aviso a ${e.cliente}: ${x instanceof Error ? x.message : String(x)}.`
    await p.apuntar(e.aviso, false, null, texto, null, null).catch(() => undefined)
    return { enviado: false, texto, para: e.para, aviso: e.aviso }
  }
}

async function seguir(p: Piezas, e: Empezado): Promise<Resultado> {
  const fallo = async (texto: string, rem: string | null = null, asunto: string | null = null): Promise<Resultado> => {
    await p.apuntar(e.aviso, false, null, texto, rem, asunto)
    return { enviado: false, texto, para: e.para, aviso: e.aviso }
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
  const from = p.remitente(e.empresa)
  const c = correoRecobro({ asunto: e.asunto, cuerpo: e.cuerpo }, {
    cliente: e.cliente, mes: e.mes, devueltoCent: e.devuelto_cent, recargoCent: e.recargo_cent, empresa: e.empresa, enlace: p.enlace(e.token), n: e.n, de: e.de,
  })
  const r = await p.mandar({ from, to: [para], subject: c.asunto, html: c.html, text: c.texto, ...(e.empresa_correo ? { reply_to: e.empresa_correo } : {}) }, e.aviso)
  if (!r.ok) return fallo(`No se ha enviado el aviso a ${e.cliente} (${para}): el servicio de correo lo ha rechazado (${r.porque}).`, from, c.asunto)
  await p.apuntar(e.aviso, true, r.id, null, from, c.asunto)
  return {
    enviado: true, para, aviso: e.aviso, ...(demo ? { demo: true } : {}),
    texto: demo ? `Enviado el aviso ${e.n} de ${e.de} al buzón de pruebas (${para}): en la demo no se manda a ${e.para}.` : `Enviado el aviso ${e.n} de ${e.de} a ${e.cliente} (${para}).`,
  }
}
