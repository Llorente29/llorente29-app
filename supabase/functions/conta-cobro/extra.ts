// supabase/functions/conta-cobro/extra.ts
//
// TE3b (20/12/2026) · EL CARGO DE LA NOTA EXTRA EN GOCARDLESS (trabajo «ahora, aparte»). Aparte del cobro del mes: no pasa por frenos del mes,
// ni por conta_recibo, ni por comprobar/enviar de siempre.
//
//   { accion: 'extra_puede', empresa }                                     → solo mira los cerrojos, antes de avisar al cliente.
//   { accion: 'extra_comprobar', empresa, nota }                            → solo lee: dice si el cargo saldría y por qué no.
//   { accion: 'extra_enviar',    empresa, nota, confirmar: { cent, cargo_el } } → crea el cargo (POST /payments) contra el mandato.
//
// El candado (conta_extra_nota_candado, en la base): la nota está «avisada», con el MISMO total y día que recibió el cliente, el día deja dos días
// hábiles de SEPA y el mandato está vivo. Después, los cerrojos del real del C3 (conexionDeCobro: interruptor de la empresa, COBRO_GC_REAL y la
// clave de cobro) y lo confirmado = lo que sale. El cargo lleva `metadata.extra` y NUNCA `metadata.recibo`: frenos.ts lo ve como un cargo suelto.
// Idempotency-Key `extra:<id de la nota>`: repetir la petición no cobra dos veces.

import { peticionDeCobroExtra, leerRespuestaDeCobro } from '../_shared/cobro/gocardless.ts'
import { euros } from '../_shared/tarifa/precio.ts'
import { BASES, type Entorno } from '../conta-gocardless-leer/lector.ts'

type Fila = Record<string, unknown>
const UUID = /^[0-9a-f-]{36}$/i
const FECHA = /^\d{4}-\d{2}-\d{2}$/

export interface ConexionExtra { entorno: Entorno; cobro: string }
export type Salida = { status: number; body: Fila }
const dilo = (status: number, body: Fila): Salida => ({ status, body })

/**
 * `conexion`: lo que decide index.ts (conexionDeCobro) para crear cargos, o su porqué. `puertaDemo`: si la cuenta es de demo (solo sandbox).
 */
// deno-lint-ignore no-explicit-any
export async function cargoDeLaNotaExtra(admin: any, empresa: string, c: Fila, quien: string, quienId: string | null,
  conexion: ConexionExtra | { porque: string }, puerta: (entorno: Entorno) => { sale: boolean; porque?: string }): Promise<Salida> {
  // Antes de avisar a nadie: ¿puede esta empresa crear cargos? Solo mira los cerrojos, no toca nada.
  if (c.accion === 'extra_puede') {
    if ('porque' in conexion) return dilo(200, { ok: false, texto: `No se ha avisado al cliente: ${conexion.porque}` })
    const s = puerta(conexion.entorno)
    return s.sale ? dilo(200, { ok: true, texto: '' }) : dilo(200, { ok: false, texto: `No se ha avisado al cliente: ${s.porque ?? 'la puerta de la demo no deja salir.'}` })
  }
  const enviar = c.accion === 'extra_enviar'
  const nota = String(c.nota ?? '')
  if (!UUID.test(nota)) return dilo(400, { error: 'Falta la nota extra.' })
  const { data: n } = await admin.from('conta_extra_nota').select('id, company_id, numero, total_cent, cargo_el, estado, medio').eq('id', nota).eq('company_id', empresa).maybeSingle()
  if (!n) return dilo(404, { error: 'Esa nota extra no está en esta empresa.' })
  const pruebas = 'entorno' in conexion && conexion.entorno === 'pruebas'
  // Lo que se confirma: en comprobar, lo de la nota; en enviar, lo que la persona vio.
  const conf = (c.confirmar ?? null) as { cent?: unknown; cargo_el?: unknown } | null
  const cent = enviar ? Number(conf?.cent) : Number(n.total_cent)
  const cargoEl = enviar ? String(conf?.cargo_el ?? '') : String(n.cargo_el ?? '')
  if (enviar && (!Number.isInteger(cent) || !FECHA.test(cargoEl))) return dilo(400, { error: 'Falta lo que confirmaste (importe y día de cargo): vuelve a abrir la nota. No se ha creado ningún cargo.' })
  const { data: cand, error: eC } = await admin.rpc('conta_extra_nota_candado', { p_nota: nota, p_total_cent: cent, p_cargo_el: FECHA.test(cargoEl) ? cargoEl : null, p_pruebas: pruebas })
  if (eC) throw new Error(`No se ha podido leer el candado del cargo: ${eC.message}`)
  const k = (cand ?? {}) as { ok?: boolean; motivo?: string; ya_enviada?: boolean; mandato?: string; numero?: string; total_cent?: number; cargo_el?: string }
  if (!k.ok) return dilo(200, { ok: false, saldria: false, texto: `No sale: ${k.motivo ?? 'el candado no lo deja'}`, ya_enviada: !!k.ya_enviada })
  if ('porque' in conexion) {
    if (!enviar) return dilo(200, { ok: true, saldria: false, texto: `Pasa el candado, pero no se puede cargar todavía: ${conexion.porque}`, numero: k.numero })
    return dilo(400, { error: conexion.porque })
  }
  const p = puerta(conexion.entorno)
  if (!p.sale) return dilo(400, { error: p.porque ?? 'La puerta de la demo no deja salir.' })
  if (!enviar) {
    return dilo(200, { ok: true, saldria: true, numero: k.numero, total_cent: k.total_cent, cargo_el: k.cargo_el, entorno: conexion.entorno,
      texto: `Comprobado: el cargo de ${euros(Number(k.total_cent))} de ${k.numero} saldría para el ${String(k.cargo_el).slice(8, 10)}/${String(k.cargo_el).slice(5, 7)}.` })
  }
  let peticion
  try {
    // En pruebas, «lo antes posible» (el sandbox ve el cobro entero sin esperar al día); en real, el día de la nota.
    peticion = peticionDeCobroExtra(nota, Number(k.total_cent), String(k.mandato), pruebas ? null : String(k.cargo_el), String(k.numero))
  } catch (e) {
    const frase = e instanceof Error ? e.message : String(e)
    await admin.rpc('conta_extra_nota_fallo', { p_nota: nota, p_frase: frase, p_por_name: quien })
    return dilo(200, { ok: false, texto: `No sale: ${frase}` })
  }
  let respuesta = null
  let sinRed: string | null = null
  for (let intento = 0; intento < 2; intento++) {
    try {
      const r = await fetch(`${BASES[conexion.entorno]}${peticion.ruta}`, {
        method: 'POST', body: JSON.stringify(peticion.cuerpo),
        headers: { Authorization: `Bearer ${conexion.cobro}`, 'Content-Type': 'application/json', Accept: 'application/json', ...peticion.cabeceras },
      })
      respuesta = leerRespuestaDeCobro(r.status, await r.json().catch(() => ({})))
      sinRed = null
    } catch (e) { sinRed = e instanceof Error ? e.message : String(e); respuesta = null; continue }
    if (respuesta.tipo !== 'reintentar') break
  }
  // No se sabe si GoCardless lo creó (sin red, o 5xx/429 dos veces): se dice y se apunta; al volver a pulsar con la misma clave, GoCardless devuelve el que ya existe.
  if (sinRed !== null || respuesta?.tipo === 'reintentar') {
    const frase = `No se sabe si el cargo de ${k.numero} se ha creado en GoCardless (${sinRed ?? respuesta?.frase}). Vuelve a pulsar ahora: con la misma clave no se cobra dos veces. Si pasa un día, mira antes en GoCardless.`
    await admin.rpc('conta_extra_nota_fallo', { p_nota: nota, p_frase: frase, p_por_name: quien })
    return dilo(200, { ok: false, texto: frase })
  }
  if (respuesta && (respuesta.tipo === 'creado' || respuesta.tipo === 'ya_estaba')) {
    const { data, error } = await admin.rpc('conta_extra_nota_enviada', { p_nota: nota, p_gc_cobro: respuesta.cobroId, p_gc_estado: respuesta.tipo === 'creado' ? respuesta.estado : null,
      p_cargo_el: respuesta.tipo === 'creado' ? respuesta.cargoEl : null, p_mandato: String(k.mandato), p_entorno: conexion.entorno, p_por: quienId, p_por_name: quien })
    // El cargo YA existe en GoCardless: si no se pudo apuntar, se dice con su número para no repetirlo.
    if (error) await admin.rpc('conta_extra_nota_fallo', { p_nota: nota, p_frase: `El cargo se creó en GoCardless (${respuesta.cobroId}) pero no se pudo apuntar: ${error.message}`, p_por_name: quien })
    if (error) return dilo(200, { ok: false, texto: `El cargo de ${k.numero} se creó en GoCardless (${respuesta.cobroId}) pero no se ha podido apuntar: ${error.message}. No lo repitas.`, gc_cobro: respuesta.cobroId })
    const d = (data ?? {}) as Fila
    return dilo(200, { ok: true, numero: k.numero, gc_cobro: respuesta.cobroId, total_cent: k.total_cent, cargo_el: d.cargo_el ?? k.cargo_el, entorno: conexion.entorno,
      texto: `Cargo de ${euros(Number(k.total_cent))} creado en GoCardless para ${k.numero}. No hay factura hasta que el cobro se confirme.` })
  }
  const frase = respuesta?.frase ?? 'GoCardless no ha contestado.'
  await admin.rpc('conta_extra_nota_fallo', { p_nota: nota, p_frase: frase, p_por_name: quien })
  return dilo(200, { ok: false, texto: `No se ha creado el cargo de ${k.numero}: ${frase}` })
}
