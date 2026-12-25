// supabase/functions/conta-gocardless-leer/index.ts
//
// G01 · Tarea 3 (06/11/2026) · Leer la cuenta de GoCardless de una empresa
// emisora. SOLO LEE GoCardless (GET): nunca crea, cambia ni cobra nada allí.
//
//   · { accion: 'conectar', empresa, entorno, token } — una persona
//     (administradora o encargada de la cuenta) pega el token de solo lectura
//     una vez: se comprueba leyendo, se guarda en Vault y se hace la primera
//     lectura. No se vuelve a enseñar.
//   · { accion: 'leer', empresa, meses? } — «Leer ahora» (una persona) o la lectura
//     de cada noche (cabecera x-cron-secret = CRON_SECRET, sin sesión).
//     E9e (10/12): cada lectura pasa también K14 (lo cobrado por el banco)
//     antes de rehacer los recibos del mes.
//
// Aquí solo se lee y se escribe la base: QUÉ se escribe lo deciden los
// núcleos puros, con sus pruebas (tests/unit/modules/conta/gestoria):
// lectura.ts (lo que se pide a GoCardless), plan.ts (lo que se escribe y las
// diferencias), lector, casado, conversion, comparacion y salida.

import { CADA_MS, CAIDA_MS, ESPERA_MS, fraseEnMarcha, laDeAntes, type LecturaEnMarcha } from './turno.ts'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { type Entorno } from './lector.ts'
import { comprobarToken, leerCuentaGc, pedirRecurso } from './lectura.ts'
import { abonosSinPartidas, filasDePartidas } from './partidas.ts'
import { aEuros, fraseDeLectura, planDiferencias, planLectura, TIPOS_DEL_CASADO, type Antes } from './plan.ts'
import type { Linea, Tarifa } from './comparacion.ts'
import type { FichaParaCasar } from './casado.ts'
import { puedeLeer } from './salida.ts'
import { leerTodas } from './paginas.ts'
import { planEnlaces, personasDeDecisiones, type EstadoEnlace, type PorEnlace } from './enlace.ts'
import { fraseNoIgualada, planIgualar } from './igualar.ts'
import { fiscalDe } from '../_shared/cobro/datos.ts'
import { comprobarCifras } from './cifras.ts'
import { refDeFicha } from '../_shared/crm/ficha.ts'
import { jsPDF } from 'npm:jspdf@4.2.1'
import { avisarDeFacturas, leerTanda, pasadaDeFacturas, type PasadaDeFacturas, type Tanda } from '../_shared/cobro/pasadaFacturas.ts'
import { despuesDeContestar, pedirSiguiente } from '../_shared/cadena.ts'
import { envioDeExtras, envioDeNotas } from '../_shared/facturaEnvioPiezas.ts'
import { pasadaCobrosServidor } from '../_shared/cobro/porBancoBd.ts'
import { modulosQr } from '../_shared/verifactu/qrServidor.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const enTrozos = <T>(xs: T[], n = 500): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out }
const mes = (d: unknown) => String(d).slice(0, 7)

async function upsert(db: SupabaseClient, tabla: string, filas: Record<string, unknown>[], onConflict: string, ignoreDuplicates = false) {
  for (const trozo of enTrozos(filas)) {
    const { error } = await db.from(tabla).upsert(trozo, { onConflict, ignoreDuplicates })
    if (error) throw new Error(`No se ha podido guardar en ${tabla}: ${error.message}`)
  }
}
async function leer(db: SupabaseClient, empresa: string, por: 'persona' | 'cada_noche' | 'conexion' | 'aviso', quien: string | null, meses = 6) {
  const { data: sec, error: secErr } = await db.rpc('conta_gocardless_secreto', { p_company: empresa })
  if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
  const s = (sec as { account_id: string; entorno: Entorno; token: string }[] | null)?.[0]
  if (!s?.token) throw new Error('Esta empresa no tiene conectada su cuenta de GoCardless.')
  const cuenta = s.account_id
  const empresas = await leerTodas<{ id: string; legal_name: string | null; trade_name: string | null }>(
    (d, h) => db.from('company').select('id, legal_name, trade_name').eq('account_id', cuenta).order('id').range(d, h), 'las empresas')
  const nombres = new Map(empresas.map((e) => [e.id, e.trade_name || e.legal_name || 'la empresa']))
  const nombreEmisor = (id: string) => nombres.get(id) ?? 'otro emisor'

  const { data: lect, error: lectErr } = await db.from('conta_gestoria_lectura')
    .insert({ account_id: cuenta, company_id: empresa, origen: 'gocardless', entorno: s.entorno, por, quien_name: quien }).select('id, empezada_at').single()
  if (lectErr) throw new Error(`No se ha podido apuntar la lectura: ${lectErr.message}`)
  const lectura = (lect as { id: string }).id
  const acabar = (campos: Record<string, unknown>) => db.from('conta_gestoria_lectura').update({ acabada_at: new Date().toISOString(), ...campos }).eq('id', lectura)

  // nº 72 · Una a la vez por conexión: si hay otra de esta empresa en marcha que empezó antes, se espera a que acabe.
  const mia = lect as LecturaEnMarcha
  for (let esperado = 0; ; esperado += CADA_MS) {
    const enMarcha = await leerTodas<LecturaEnMarcha>((d, h) => db.from('conta_gestoria_lectura').select('id, empezada_at')
      .eq('company_id', empresa).eq('origen', 'gocardless').eq('estado', 'en_marcha').gte('empezada_at', new Date(Date.now() - CAIDA_MS).toISOString()).order('id').range(d, h), 'las lecturas en marcha')
    if (!laDeAntes(mia, enMarcha, new Date())) break
    if (esperado >= ESPERA_MS) {
      const frase = fraseEnMarcha(nombreEmisor(empresa))
      await acabar({ estado: 'no_lee', mensaje: frase })
      return { frase, lee: false, enMarcha: true }
    }
    await new Promise((r) => setTimeout(r, CADA_MS))
  }

  const puerta = await puedeLeer(db, cuenta, s.entorno)
  if (!puerta.lee) { await acabar({ estado: 'no_lee', mensaje: puerta.porque }); return { frase: puerta.porque, lee: false } }

  try {
    const hoy = new Date().toISOString().slice(0, 10)
    const datos = await leerCuentaGc(fetch, s.entorno, s.token, hoy, meses)

    // Lo que ya hay en Sumied.
    const huellas = await leerTodas<{ gc_id: string; huella: string | null }>((d, h) => db.from('conta_gc_cliente').select('gc_id, huella').eq('company_id', empresa).order('gc_id').range(d, h), 'lo leído antes')
    const fichasDb = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_gestoria_cliente')
      .select('party_id, crm, tipo_ficha, id_externo, situacion, forma_pago_crm, emisor_segun_crm, ficha, party:party_id(name, tax_id)').eq('account_id', cuenta).order('party_id').range(d, h), 'las fichas del CRM')
    // G01c · Cada ficha por su referencia neutra (CRM, tipo e id): una empresa y un contacto pueden tener el mismo id.
    const fichas: Antes['fichas'] = fichasDb.filter((f) => f.id_externo).map((f) => {
      const party = (f.party ?? {}) as { name?: string; tax_id?: string | null }
      const ficha = (f.ficha ?? {}) as { correos?: string[] }
      return { partyId: String(f.party_id), claveFicha: refDeFicha(String(f.crm), f.tipo_ficha as 'empresa' | 'contacto', String(f.id_externo)), nombre: party.name ?? String(f.id_externo), nif: party.tax_id ?? null,
        correos: ficha.correos ?? [], situacion: (f.situacion as FichaParaCasar['situacion']) ?? null,
        formaPago: (f.forma_pago_crm as string | null) ?? null, emisorSegunCrm: (f.emisor_segun_crm as string | null) ?? null }
    })
    const otros = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_gc_cliente')
      .select('company_id, gc_id, nombre, nif, correo, mandatos_vivos, suscripciones_activas').eq('account_id', cuenta).neq('company_id', empresa).order('company_id').order('gc_id').range(d, h), 'las otras cuentas de GoCardless')
    const formas = await leerTodas<{ party_id: string; forma_cobro: string | null }>((d, h) => db.from('conta_cobro_cliente').select('party_id, forma_cobro').eq('company_id', empresa).order('party_id').range(d, h), 'las formas de cobro')
    const importadas = await leerTodas<{ suscripcion_gc_id: string }>((d, h) => db.from('conta_gc_importacion').select('suscripcion_gc_id').eq('company_id', empresa).order('suscripcion_gc_id').range(d, h), 'lo importado')
    const propias = await leerTodas<{ party_id: string; servicio: { clave: string } | null }>((d, h) => db.from('conta_tarifa')
      .select('party_id, servicio:servicio_id(clave)').eq('company_id', empresa).not('party_id', 'is', null).order('id').range(d, h), 'las tarifas propias')
    const { data: conex } = await db.from('conta_cobro_gocardless').select('por_defecto').eq('company_id', empresa).single()
    // G01 · 4b · Lo decidido en la ficha: enlaces, suscripciones que no se cuentan y diferencias revisadas.
    const decisiones = await leerTodas<{ tipo: string; party_id: string | null; gc_cliente_id: string | null; suscripcion_gc_id: string | null; diferencia_tipo: string | null; porque: string | null; quien: string | null; quien_name: string | null; cuando: string }>(
      (d, h) => db.from('conta_gestoria_decision').select('tipo, party_id, gc_cliente_id, suscripcion_gc_id, diferencia_tipo, porque, quien, quien_name, cuando').eq('company_id', empresa).order('cuando').order('id').range(d, h), 'lo decidido en la ficha')
    const enlaces = new Map(decisiones.filter((d) => d.tipo === 'enlace' && d.gc_cliente_id && d.party_id).map((d) => [d.gc_cliente_id!, d.party_id!]))
    // A07 (02/12) · El sitio único del enlace (conta_gc_enlace) manda: lo atado a mano por una persona (por «persona», en
    // «atado») vale aunque no haya pasado por la ficha (la tanda 2250 de la autónoma lo escribió ahí). Sin esto, la lectura
    // volvía a casar ese cliente sola (por correo, con otra ficha, o con ninguna) y pisaba conta_gc_cliente.party_id y
    // conta_cobro_cliente, que son lo que leen la relación del mes y «Facturar el mes».
    const aMano = await leerTodas<{ gc_cliente_id: string; party_id: string }>((d, h) => db.from('conta_gc_enlace')
      .select('gc_cliente_id, party_id').eq('company_id', empresa).eq('estado', 'atado').eq('por', 'persona').not('party_id', 'is', null).order('gc_cliente_id').range(d, h), 'lo atado a mano')
    for (const e of aMano) enlaces.set(e.gc_cliente_id, e.party_id)
    const noContar = new Set(decisiones.filter((d) => d.tipo === 'no_contar' && d.suscripcion_gc_id).map((d) => d.suscripcion_gc_id!))
    const revisadas = new Set(decisiones.filter((d) => d.tipo === 'revisada').map((d) => `${d.diferencia_tipo}|${d.party_id ?? d.gc_cliente_id}|${d.porque}`))

    const antes: Antes = {
      huellas: new Map(huellas.map((x) => [x.gc_id, x.huella])),
      fichas,
      otrosEmisores: otros.map((c) => ({ emisor: String(c.company_id), id: String(c.gc_id), nombre: String(c.nombre ?? c.gc_id), nif: (c.nif as string | null) ?? null,
        correo: (c.correo as string | null) ?? null, mandatosVivos: Number(c.mandatos_vivos ?? 0), suscripcionesActivas: Number(c.suscripciones_activas ?? 0) })),
      formaAntes: new Map(formas.map((x) => [x.party_id, x.forma_cobro])),
      porDefecto: (conex as { por_defecto?: boolean } | null)?.por_defecto !== false,
      importadas: new Set(importadas.map((x) => x.suscripcion_gc_id)),
      tarifasPropias: new Set(propias.filter((t) => t.servicio).map((t) => `${t.party_id}|${t.servicio!.clave}`)),
      enlaces,
    }
    const plan = planLectura(empresa, cuenta, datos, antes, hoy, nombreEmisor)

    // 1 · Lo leído, la forma de cobro y los mandatos.
    await upsert(db, 'conta_gc_cliente', plan.filas.clientes, 'company_id,gc_id')
    // FC3 · Su dirección y su teléfono, aparte. Es un dato de apoyo: si no se puede guardar, la lectura (los cobros) sigue.
    try {
      await upsert(db, 'conta_gc_cliente_datos', (datos.datosClientes ?? []).map(({ id, ...d }) => ({ company_id: empresa, gc_id: id, account_id: cuenta, ...d, leido_at: new Date().toISOString() })), 'company_id,gc_id')
    } catch (e) {
      console.error('FC3 · No se han guardado las direcciones de los clientes de GoCardless:', e instanceof Error ? e.message : String(e))
    }
    await upsert(db, 'conta_gc_mandato', plan.filas.mandatos, 'company_id,gc_id')
    await upsert(db, 'conta_gc_suscripcion', plan.filas.suscripciones, 'company_id,gc_id')
    await upsert(db, 'conta_gc_cobro', plan.filas.cobros, 'company_id,gc_id')
    // G05 · nº 43 · Los pagos al banco: su día de llegada y su neto (el casado de Bancos, match_id, no se toca).
    await upsert(db, 'conta_gc_payout', plan.filas.payouts, 'company_id,gc_id')
    // nº 76 · Las que no son de ningún cliente de ahora no se guardan; si ya estaban, se quitan, salvo las casadas en Bancos.
    const fuera = (datos.payoutsFuera ?? []).map((f) => f.id)
    for (const trozo of enTrozos(fuera)) {
      const { error } = await db.from('conta_gc_payout').delete().eq('company_id', empresa).in('gc_id', trozo).is('match_id', null)
      if (error) throw new Error(`No se han podido quitar las liquidaciones que no son de ningún cliente: ${error.message}`)
    }
    if (fuera.length) console.log(`[conta-gocardless-leer] ${fuera.length} liquidaciones de GoCardless que no son de ningún cliente de ahora: fuera.`)
    // C5b · Las partidas de los abonos pagados que aún no las tienen (una vez por abono). Nunca paran la lectura.
    try {
      const ya = await leerTodas<{ payout_gc_id: string }>((d, h) => db.from('conta_gc_payout_partida').select('payout_gc_id')
        .eq('company_id', empresa).eq('n', 0).order('payout_gc_id').range(d, h), 'las partidas de los abonos')
      const faltan = abonosSinPartidas(datos.payouts, new Set(ya.map((x) => x.payout_gc_id)))
      let guardados = 0
      for (const o of faltan) {
        try {
          const { filas, porque } = filasDePartidas(empresa, cuenta, o, await pedirRecurso(fetch, s.entorno, s.token, 'payout_items', { payout: o.id }))
          if (porque) { console.log(`[conta-gocardless-leer] C5b · ${porque}: se vuelve a pedir en la siguiente lectura.`); continue }
          await upsert(db, 'conta_gc_payout_partida', filas, 'company_id,payout_gc_id,n')
          guardados++
        } catch (e) {
          console.log(`[conta-gocardless-leer] C5b · no se han podido leer las partidas del abono ${o.id}: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
      if (faltan.length) console.log(`[conta-gocardless-leer] C5b · partidas de ${guardados} de ${faltan.length} abonos.`)
    } catch (e) {
      console.log(`[conta-gocardless-leer] C5b · las partidas de los abonos se dejan para la siguiente lectura: ${e instanceof Error ? e.message : String(e)}`)
    }
    // R19 · paso 0 · La copia de lo que hay de GoCardless, fechada y sin poder cambiarse, ANTES de tocar nada de Sumied
    // (Julio, 25/11). Si no se puede guardar, la lectura para aquí: no se cambia nada de Sumied sin su copia.
    const { data: copia, error: eCopia } = await db.rpc('conta_gc_copia_tomar', { p_company: empresa, p_lectura: lectura, p_por: por, p_quien: quien })
    if (eCopia) throw new Error(`No se ha podido guardar la copia de GoCardless, y sin ella no se cambia nada de Sumied: ${eCopia.message}`)
    console.log(JSON.stringify({ r19: 'copia', empresa, ...(copia as Record<string, unknown>) }))
    await upsert(db, 'conta_cobro_cliente', plan.cobroCliente, 'company_id,party_id')
    // A07 · Un cliente de GoCardless atado a mano a una ficha no se queda también en otra casada sola (por correo o NIF):
    // a esa otra se le quita (la relación del mes elegía una de las dos y facturaba a otra persona).
    for (const [gc, party] of enlaces) {
      const { error } = await db.from('conta_cobro_cliente').update({ gc_cliente_id: null, gc_casado_por: null, updated_at: new Date().toISOString(), updated_by_name: 'GoCardless' })
        .eq('company_id', empresa).eq('gc_cliente_id', gc).neq('party_id', party).or('gc_casado_por.is.null,gc_casado_por.neq.persona')
      if (error) throw new Error(`No se ha podido quitar el cliente de GoCardless ${gc} de la ficha casada sola: ${error.message}`)
    }
    // G06 · Y el sitio único del enlace (conta_gc_enlace). Los dos de arriba se siguen escribiendo hasta que todos los
    // que los leen hayan cambiado (cautela del nº 140).
    const enlacesAntes = await leerTodas<{ gc_cliente_id: string; por: PorEnlace; estado: EstadoEnlace }>((d, h) => db.from('conta_gc_enlace')
      .select('gc_cliente_id, por, estado').eq('company_id', empresa).order('gc_cliente_id').range(d, h), 'los enlaces de antes')
    const pe = planEnlaces(empresa, cuenta, new Date().toISOString(), enlacesAntes.map((e) => ({ gcClienteId: e.gc_cliente_id, por: e.por, estado: e.estado })),
      plan.enlaces, personasDeDecisiones(decisiones), plan.propuestas)
    // G06 · Tarea 3 · Por la función, no con upsert: la guarda «lo de una persona manda» va dentro del on conflict, así
    // que una confirmación hecha mientras corre la lectura no se pisa.
    for (const trozo of enTrozos(pe.guardar)) {
      const { error } = await db.rpc('_conta_gc_enlace_guardar', { p_filas: trozo })
      if (error) throw new Error(`No se ha podido guardar en conta_gc_enlace: ${error.message}`)
    }
    for (const trozo of enTrozos(pe.quitar)) {
      const { error } = await db.from('conta_gc_enlace').delete().eq('company_id', empresa).in('gc_cliente_id', trozo)
        .in('estado', ['atado', 'propuesto']).in('por', ['nif', 'correo', 'nombre'])
      if (error) throw new Error(`No se han podido quitar los enlaces que ya no casan: ${error.message}`)
    }
    const yaEstan = await leerTodas<{ id: string; gc_mandato_id: string }>((d, h) => db.from('conta_mandato').select('id, gc_mandato_id').eq('company_id', empresa).not('gc_mandato_id', 'is', null).order('id').range(d, h), 'los mandatos')
    const idDe = new Map(yaEstan.map((m) => [m.gc_mandato_id, m.id]))
    for (const m of plan.mandatosSumied) {
      const id = idDe.get(m.gcMandatoId)
      const { error } = id ? await db.from('conta_mandato').update(m.fila).eq('id', id) : await db.from('conta_mandato').insert(m.fila)
      if (error) throw new Error(`No se ha podido guardar el mandato ${m.gcMandatoId}: ${error.message}`)
    }

    // CUO2 · ¿Hay un cobro aprobado de este mes o de uno que viene (mes de Madrid, la vara de la base)? Entonces la lectura no iguala
    // cuotas: solo avisa.
    const mesMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()).slice(0, 7)
    const { data: aprobadas, error: eAprob } = await db.from('conta_cuota_aprobacion').select('mes').eq('company_id', empresa).eq('estado', 'vigente').gte('mes', mesMadrid).limit(1)
    if (eAprob) throw new Error(`conta_cuota_aprobacion: ${eAprob.message}`)
    const hayAprobado = (aprobadas ?? []).length > 0
    // 2 · La importación, una vez: servicios, tarifas propias, líneas y lo que no se convirtió.
    // Un servicio que ya existe no se pisa NUNCA (25/12): su nombre es el que se ha puesto en Sumied y es lo que lee el cliente en la nota y la
    // factura. Antes, una suscripción nueva le devolvía el texto de GoCardless («CONTASIMPLE SOFTWARE») a todos los que lo tienen.
    if (plan.servicios.length) {
      await upsert(db, 'conta_servicio', plan.servicios.map((v) => ({ account_id: cuenta, company_id: empresa, clave: v.clave, nombre: v.nombre, forma: v.forma,
        por_confirmar: v.porConfirmar, created_by_name: 'GoCardless' })), 'company_id,clave', true)
    }
    const servicios = await leerTodas<{ id: string; clave: string; nombre: string }>((d, h) => db.from('conta_servicio').select('id, clave, nombre').eq('company_id', empresa).order('id').range(d, h), 'los servicios')
    const servicioId = new Map(servicios.map((x) => [x.clave, x.id]))
    for (const t of plan.tarifas) {
      const { error } = await db.from('conta_tarifa').insert({ account_id: cuenta, company_id: empresa, servicio_id: servicioId.get(t.servicio), party_id: t.partyId,
        importe: aEuros(t.importeCent), periodo: t.periodo, desde: `${t.desde}-01`, origen: 'gocardless',
        motivo: 'Importada de lo que cobraba GoCardless', created_by_name: 'GoCardless' })
      if (error) throw new Error(`No se ha podido guardar una tarifa: ${error.message}`)
    }
    let convertidas = 0
    for (const l of plan.lineas) {
      const { data: lin, error } = await db.from('conta_linea').insert({ account_id: cuenta, company_id: empresa, party_id: l.partyId, servicio_id: servicioId.get(l.servicio),
        detalle: l.detalle, empleado_nombre: l.empleado, origen: 'gocardless', importe_propio: aEuros(l.importePropioCent), periodo: l.periodo,
        desde: `${l.desdeMes}-01`, suscripcion_gc_id: l.suscripcionId, created_by_name: 'GoCardless' }).select('id').single()
      // nº 72 · Si ya está (otra lectura la guardó a la vez), se usa esa: guardar la misma línea dos veces no es un error.
      let lineaId = (lin as { id: string } | null)?.id ?? null
      if (error && error.code === '23505' && error.message.includes('conta_linea_suscripcion_idx')) {
        const { data: ya } = await db.from('conta_linea').select('id').eq('company_id', empresa).eq('suscripcion_gc_id', l.suscripcionId).maybeSingle()
        lineaId = (ya as { id: string } | null)?.id ?? null
      } else if (error) throw new Error(`No se ha podido guardar la línea de ${l.suscripcionId}: ${error.message}`)
      if (!lineaId) throw new Error(`No se ha podido guardar la línea de ${l.suscripcionId}.`)
      const { error: e2 } = await db.from('conta_gc_importacion').upsert({ company_id: empresa, suscripcion_gc_id: l.suscripcionId, account_id: cuenta,
        gc_cliente_id: l.clienteGcId, party_id: l.partyId, nombre: l.nombreSuscripcion, importe: aEuros(l.importeCent), resultado: 'linea', linea_id: lineaId },
        { onConflict: 'company_id,suscripcion_gc_id' })
      if (e2) throw new Error(`No se ha podido apuntar la importación de ${l.suscripcionId}: ${e2.message}`)
      convertidas++
    }
    await upsert(db, 'conta_gc_importacion', plan.noConvertidas.map((n) => ({ company_id: empresa, suscripcion_gc_id: n.suscripcionId, account_id: cuenta,
      gc_cliente_id: n.clienteGcId, party_id: n.partyId, nombre: n.nombre, importe: aEuros(n.importeCent), resultado: 'no_convertida',
      porque_codigo: n.codigo, porque: n.porque })), 'company_id,suscripcion_gc_id')

    // 2b · R19 · paso 1 · Sumied igual a GoCardless: las líneas que salieron de una suscripción, de un cliente ATADO a
    // esa misma ficha, se dan de baja si GoCardless ya no la cobra y llevan el importe que cobra GoCardless. Lo no atado,
    // a «Pendiente de revisar» (abajo, con las diferencias). Cada cambio queda apuntado con su copia (conta_gc_igualado).
    // R20 · TODOS los clientes de GoCardless atados (conta_gc_enlace en «atado»), no solo el que la vista
    // conta_gc_enlace_elegido escoge para cada ficha: con dos clientes atados a la misma ficha (el viejo y el nuevo),
    // las líneas del viejo salían «sin atar» y no se daban de baja (2 fichas de QBO, 3 líneas, 26/11).
    const atados = await leerTodas<{ gc_cliente_id: string; party_id: string }>((d, h) => db.from('conta_gc_enlace')
      .select('gc_cliente_id, party_id').eq('company_id', empresa).eq('estado', 'atado').not('party_id', 'is', null).order('gc_cliente_id').range(d, h), 'los clientes atados')
    const atado = new Map(atados.map((e) => [e.gc_cliente_id, e.party_id]))
    const clienteDeMandatoGc = new Map(datos.mandatos.map((m) => [m.id, m.clienteId]))
    const nombreDeClienteGc = new Map(datos.clientes.map((c) => [c.id, c.nombre]))
    const proximos = datos.suscripciones.filter((x) => x.estado === 'active' && x.proximoCobro && x.proximoCobro.fecha >= hoy).map((x) => x.proximoCobro!.fecha).sort()
    const mesQueCuenta = (proximos[0] ?? hoy).slice(0, 7)
    const lineasAntes = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_linea')
      .select('id, party_id, servicio_id, detalle, empleado_nombre, importe_propio, periodo, desde, hasta, suscripcion_gc_id').eq('company_id', empresa).not('suscripcion_gc_id', 'is', null).order('id').range(d, h), 'las líneas de GoCardless')
    const tarifasAntes = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_tarifa').select('servicio_id, party_id, importe, periodo, desde, hasta').eq('company_id', empresa).order('id').range(d, h), 'las tarifas')
    const nombreDeServicio = new Map(servicios.map((x) => [x.id, x.nombre]))
    // IGQ1 · Lo fiscal del cobro (C0): con tarifas sin IVA, el precio es la base y se compara en la vara de GoCardless.
    const { data: fiscalDelCobro, error: eFiscal } = await db.rpc('_conta_fiscal_del_cobro', { p_cuenta: cuenta })
    if (eFiscal) throw new Error(`_conta_fiscal_del_cobro: ${eFiscal.message}`)
    // IGQ1b · Sumied toma el cobro de la empresa cuando hay alguna suscripción pausada por Sumied en real (C4) cuya última
    // acción es «pausar»: desde entonces lo aprobado en Sumied manda y la lectura solo avisa.
    const pausas = await leerTodas<{ gc_suscripcion_id: string; accion: string; creado_at: string }>((d, h) => db.from('conta_cobro_pausa')
      .select('gc_suscripcion_id, accion, creado_at').eq('company_id', empresa).eq('entorno', 'real').eq('estado', 'hecha').order('creado_at').order('id').range(d, h), 'las pausas de Sumied')
    const ultimaAccion = new Map<string, string>()
    for (const p of pausas) ultimaAccion.set(p.gc_suscripcion_id, p.accion)
    // CUO2 · Con el cobro de este mes o de uno que viene ya aprobado en Sumied, la lectura tampoco toca las cuotas: solo avisa de lo distinto
    // (el candado de la base, además, no deja al servidor cambiar una cuota aprobada sin motivo).
    const cobraSumied = [...ultimaAccion.values()].some((a) => a === 'pausar') || hayAprobado
    const igual = planIgualar(empresa, hoy, mesQueCuenta,
      lineasAntes.filter((l) => l.periodo !== 'unidad').map((l) => ({ id: String(l.id), partyId: String(l.party_id), emisor: empresa, servicio: String(l.servicio_id),
        nombreServicio: nombreDeServicio.get(String(l.servicio_id)) ?? '', detalle: (l.detalle as string | null) ?? null, empleado: (l.empleado_nombre as string | null) ?? null,
        importePropioCent: l.importe_propio === null ? null : Math.round(Number(l.importe_propio) * 100), periodo: l.periodo as 'mes' | 'anio',
        desde: mes(l.desde), hasta: l.hasta ? mes(l.hasta) : null, suscripcionId: String(l.suscripcion_gc_id) })),
      tarifasAntes.filter((t) => t.periodo !== 'unidad').map((t) => ({ emisor: empresa, servicio: String(t.servicio_id), clienteId: (t.party_id as string | null) ?? null,
        importeCent: Math.round(Number(t.importe) * 100), periodo: t.periodo as 'mes' | 'anio', desde: mes(t.desde), hasta: t.hasta ? mes(t.hasta) : null })),
      datos.suscripciones.map((x) => {
        const cliente = x.mandatoId ? clienteDeMandatoGc.get(x.mandatoId) ?? null : null
        return { id: x.id, clienteGcId: cliente, nombreCliente: cliente ? nombreDeClienteGc.get(cliente) ?? null : null, nombre: x.nombre, importeCent: x.importeCent,
          estado: x.estado, fin: x.fin, periodo: x.intervalo === 'yearly' ? 'anio' as const : 'mes' as const, cobraEnElMes: !!x.proximoCobro && x.proximoCobro.fecha.slice(0, 7) === mesQueCuenta }
      }), atado, new Set(), fiscalDe(fiscalDelCobro), cobraSumied)
    const copiaId = (copia as { copia?: string } | null)?.copia ?? null
    const quienIguala = `GoCardless (lectura ${por === 'persona' ? `de ${quien ?? 'una persona'}` : 'de cada noche'})`
    // R19c · Una línea que no se puede igualar no para la lectura ni las demás: queda en «Pendiente de revisar», en
    // palabras de la calle, con el cliente y la línea (25/11: el #815 paraba toda la lectura con el texto de Postgres).
    const nombreDeFicha = new Map(fichas.map((f) => [f.partyId, f.nombre]))
    const hechos: typeof igual.cambios = []
    for (const c of igual.cambios) {
      const campos = c.que === 'baja' ? { hasta: c.hasta } : { importe_propio: aEuros(c.importePropioCent ?? null) }
      const { error } = await db.from('conta_linea').update({ ...campos, updated_at: new Date().toISOString(), updated_by_name: quienIguala }).eq('id', c.lineaId).eq('company_id', empresa)
      if (!error) { hechos.push(c); continue }
      console.error(JSON.stringify({ r19: 'igualar_no', empresa, linea: c.lineaId, que: c.que, error: error.message }))
      igual.pendientes.push({ tipo: 'totales_distintos', porque_codigo: 'no_se_pudo_igualar', company_id: empresa, party_id: c.partyId, gc_cliente_id: null,
        porque: fraseNoIgualada(c, nombreDeFicha.get(c.partyId) ?? 'este cliente', error.message), datos: { linea: c.lineaId, que: c.que } })
    }
    if (hechos.length) {
      const { error } = await db.from('conta_gc_igualado').insert(hechos.map((c) => ({ account_id: cuenta, company_id: empresa, lectura_id: lectura, copia_id: copiaId,
        linea_id: c.lineaId, party_id: c.partyId, que: c.que, antes: c.antes, despues: c.que === 'baja' ? { hasta: c.hasta } : { importe_propio_cent: c.importePropioCent }, porque: c.porque })))
      if (error) throw new Error(`No se ha podido apuntar lo igualado a GoCardless: ${error.message}`)
    }
    console.log(JSON.stringify({ r19: 'igualar', empresa, bajas: hechos.filter((c) => c.que === 'baja').length,
      importes: hechos.filter((c) => c.que === 'importe').length, no_igualadas: igual.cambios.length - hechos.length, pendientes: igual.pendientes.length }))

    // 3 · Las diferencias, con las líneas y tarifas como quedan ahora.
    const sinConvertir = await leerTodas<Record<string, string | null>>((d, h) => db.from('conta_gc_importacion')
      .select('suscripcion_gc_id, gc_cliente_id, party_id, nombre, porque_codigo, porque').eq('company_id', empresa).eq('resultado', 'no_convertida').order('suscripcion_gc_id').range(d, h), 'lo no convertido')
    const lineasDb = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_linea')
      .select('id, party_id, servicio_id, detalle, empleado_nombre, importe_propio, periodo, desde, hasta, suscripcion_gc_id').eq('company_id', empresa).order('id').range(d, h), 'las líneas')
    const tarifasDb = await leerTodas<Record<string, unknown>>((d, h) => db.from('conta_tarifa').select('servicio_id, party_id, importe, periodo, desde, hasta').eq('company_id', empresa).order('id').range(d, h), 'las tarifas')
    const nombreServicio = new Map(servicios.map((x) => [x.id, x.nombre]))
    const tarifas: Tarifa[] = tarifasDb.filter((t) => t.periodo !== 'unidad').map((t) => ({ emisor: empresa, servicio: String(t.servicio_id),
      clienteId: (t.party_id as string | null) ?? null, importeCent: Math.round(Number(t.importe) * 100), periodo: t.periodo as 'mes' | 'anio',
      desde: mes(t.desde), hasta: t.hasta ? mes(t.hasta) : null }))
    const lineasDe = (partyId: string): Linea[] => lineasDb.filter((l) => l.party_id === partyId && l.periodo !== 'unidad').map((l) => ({
      id: String(l.id), emisor: empresa, servicio: String(l.servicio_id), nombreServicio: nombreServicio.get(String(l.servicio_id)) ?? '',
      detalle: (l.detalle as string | null) ?? null, empleado: (l.empleado_nombre as string | null) ?? null,
      importePropioCent: l.importe_propio === null ? null : Math.round(Number(l.importe_propio) * 100), periodo: l.periodo as 'mes' | 'anio',
      desde: mes(l.desde), hasta: l.hasta ? mes(l.hasta) : null, suscripcionId: (l.suscripcion_gc_id as string | null) ?? null }))
    const tes = await leerTodas<{ id: string; name: string; iban: string | null }>((d, h) => db.from('treasury_account').select('id, name, iban').eq('company_id', empresa).eq('kind', 'bank').order('id').range(d, h), 'la tesorería')
    const dif = planDiferencias(empresa, { ...datos, suscripciones: datos.suscripciones.filter((x) => !noContar.has(x.id)) }, plan, hoy,
      sinConvertir.map((n) => ({ suscripcion: String(n.suscripcion_gc_id), gcCliente: n.gc_cliente_id, partyId: n.party_id, nombre: String(n.nombre ?? ''),
        codigo: String(n.porque_codigo ?? 'sin_convertir'), porque: String(n.porque ?? '') })),
      lineasDe, tarifas, tes.map((t) => ({ id: t.id, nombre: t.name, iban: t.iban })))

    // Las de antes de esta empresa, y las del casado (de la cuenta), dejan de ser las vigentes.
    await db.from('conta_gestoria_diferencia').update({ vigente: false }).eq('account_id', cuenta).eq('vigente', true).eq('company_id', empresa)
    await db.from('conta_gestoria_diferencia').update({ vigente: false }).eq('account_id', cuenta).eq('vigente', true).in('tipo', TIPOS_DEL_CASADO)
    // R19 · paso 1 · Lo no atado, a «Pendiente de revisar» (sin repetir a quien ya sale como «GoCardless sin ficha»).
    const sinFicha = new Set(dif.diferencias.filter((d) => d.tipo === 'gocardless_sin_ficha' && d.gc_cliente_id).map((d) => String(d.gc_cliente_id)))
    dif.diferencias.push(...igual.pendientes.filter((p) => !(p.tipo === 'gc_sin_atar' && p.gc_cliente_id && sinFicha.has(p.gc_cliente_id))) as typeof dif.diferencias)
    // R20 · La comprobación de cada noche: si GoCardless y las cuotas de Sumied no cuadran en el mes del próximo cobro
    // (o una cifra no es la suma de su lista), a «Pendiente de revisar», y de ahí a «Lo que tienes que hacer». Un fallo
    // aquí no tumba la lectura: queda en el registro.
    try {
      dif.diferencias.push(...await comprobarCifras(db, cuenta, empresa, hoy))
    } catch (e) { console.error(JSON.stringify({ r20: 'cifras_no', empresa, error: e instanceof Error ? e.message : String(e) })) }
    // Lo revisado no vuelve a salir mientras diga lo mismo.
    dif.diferencias = dif.diferencias.filter((d) => !revisadas.has(`${d.tipo}|${d.party_id ?? d.gc_cliente_id}|${d.porque}`))
    // Sin un CRM conectado (cada conector va aparte), no hay fichas con las que casar: lo del casado no se dice.
    const { data: bx } = await db.from('conta_crm').select('url_ref').eq('account_id', cuenta).not('url_ref', 'is', null).limit(1)
    if (!((bx ?? []) as { url_ref?: string | null }[]).length) dif.diferencias = dif.diferencias.filter((d) => !TIPOS_DEL_CASADO.includes(d.tipo))
    for (const trozo of enTrozos(dif.diferencias)) {
      const { error } = await db.from('conta_gestoria_diferencia').insert(trozo.map((d) => ({ account_id: cuenta, lectura_id: lectura, ...d })))
      if (error) throw new Error(`No se han podido guardar las diferencias: ${error.message}`)
    }

    // 4 · La tarjeta de la conexión y la lectura.
    const ahora = new Date().toISOString()
    await db.from('conta_cobro_gocardless').update({ ultima_lectura_at: ahora, mandatos_vivos: plan.resumen.mandatosVivos, lineas_activas: plan.resumen.lineasActivas,
      al_mes: aEuros(plan.resumen.alMesCent), abono: plan.resumen.abono, abono_treasury_id: dif.abono.coincide ? dif.abono.tesoreriaId : null,
      abono_coincide: dif.abono.coincide, abono_porque: dif.abono.coincide ? null : dif.abono.porque, updated_at: ahora }).eq('company_id', empresa)
    const conDiferencias = new Set(dif.diferencias.map((d) => d.party_id ?? d.gc_cliente_id ?? d.id_externo ?? d.tipo)).size
    const frase = fraseDeLectura(nombreEmisor(empresa), plan, convertidas, conDiferencias, por === 'conexion')
    await acabar({ estado: 'bien', nuevos: plan.nuevos, cambiados: plan.cambiados, iguales: plan.iguales, con_diferencias: conDiferencias, mensaje: frase })
    // F3e (12/12) · Lo que viene después de leer, cada cosa en su propia llamada a esta función (con su propio tope de CPU):
    // el 12/12 a las 17:36 UTC, «Volver a leer» de QBO murió con «CPU Time exceeded» (546) justo en K14, después de leer,
    // casar, igualar y comprobar en la MISMA llamada; la de las 04:19 había pasado por poco. Ninguna de las dos pasadas tumba
    // la lectura: si falla, queda dicho en `despues` (y en el registro).
    const despues = await pasadasDespues(empresa)
    return { frase, lee: true, despues, mandatosVivos: plan.resumen.mandatosVivos, lineas: plan.resumen.lineasActivas, alMes: aEuros(plan.resumen.alMesCent),
      convertidas, noConvertidas: plan.noConvertidas.length, diferencias: dif.diferencias.length,
      casados: { porNif: plan.parejas.filter((p) => p.emisor === empresa && p.por === 'nif').length, porCorreo: plan.parejas.filter((p) => p.emisor === empresa && p.por === 'correo').length } }
  } catch (e) {
    await acabar({ estado: 'mal', mensaje: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

// ── F3e · Lo que viene después de leer, en llamadas aparte ────────────────────────────────────────────────────────────
//   · 'despues': K14 (lo cobrado por el banco, con lo recién leído), los recibos del mes y el siguiente
//     (conta_recibos_control_igualar) y el seguimiento del cobro (conta_cobro_seguir). El mismo orden de antes.
//   · 'facturas': el PDF y el envío de las facturas que acaba de emitir el cobro (jsPDF, lo que más CPU gasta).
// Solo las lanza el servidor (x-cron-secret): la lectura las pide al acabar, una detrás de otra.

export interface Pasada { ok: boolean; frase: string }

async function pasadaDespues(db: SupabaseClient, empresa: string): Promise<Pasada> {
  const partes: string[] = []
  // E9e · K14: el mismo motor que la app (_shared/cobro/porBancoBd.ts), antes de rehacer los recibos (así la lista y «Te deben» ya lo cuentan).
  const k14 = await pasadaCobrosServidor(async <T,>(nombre: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(nombre, args)
    if (error) throw new Error(`${nombre}: ${error.message}`)
    return data as T
  }, empresa)
  if (k14.error) { console.error(JSON.stringify({ e9e: 'k14_no', empresa, error: k14.error })); partes.push('lo cobrado por el banco no se ha podido cruzar') }
  else console.log(JSON.stringify({ e9e: 'k14', empresa, ...(k14.resumen ?? { aplica: false }) }))
  // R24 · paso 1 · Los recibos del mes de hoy y del siguiente (lo que GoCardless tiene programado).
  const hoy = new Date().toISOString().slice(0, 10)
  const [a, m] = hoy.slice(0, 7).split('-').map(Number)
  const siguiente = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
  for (const mes of [hoy.slice(0, 7), siguiente]) {
    const { data: rec, error } = await db.rpc('conta_recibos_control_igualar', { p_company: empresa, p_mes: mes })
    if (error) { console.error(JSON.stringify({ r24: 'recibos_no', empresa, mes, error: error.message })); partes.push(`los recibos de ${mes} no se han podido rehacer`) }
    else console.log(JSON.stringify({ r24: 'recibos', empresa, mes, ...(rec as Record<string, unknown>) }))
  }
  // G05 · T3 · Los recibos del cobro, al día (confirmado → factura y asiento; devuelto → su asiento).
  const { error: eSeguir } = await db.rpc('conta_cobro_seguir', { p_company: empresa })
  if (eSeguir) { console.error('[conta-gocardless-leer] seguir el cobro:', eSeguir.message); partes.push('el seguimiento del cobro no ha terminado') }
  // TE3c · Después, las notas de los trabajos extra (aparte del mes): un error suyo se apunta y NO rompe la lectura ni el seguimiento del mes.
  const { error: eExtra } = await db.rpc('conta_extra_nota_seguir', { p_company: empresa })
  if (eExtra) console.error('[conta-gocardless-leer] seguir las notas extra:', eExtra.message)
  // TE3d · Y las de los trabajos extra por enlace de pago: emite la nota del plazo que ya toca y reintenta facturas pendientes. No manda ningún aviso.
  const { data: dDia, error: eDia } = await db.rpc('conta_extra_notas_del_dia', { p_company: empresa })
  if (eDia) console.error('[conta-gocardless-leer] notas extra del día:', eDia.message)
  else if (Number((dDia as { fallos?: number } | null)?.fallos ?? 0) > 0) console.error('[conta-gocardless-leer] notas extra del día con fallos:', JSON.stringify(dDia))
  return partes.length ? { ok: false, frase: `Leído, pero ${partes.join(', ')}.` } : { ok: true, frase: 'Banco cruzado y recibos al día.' }
}

/** Las facturas de las notas: unas pocas en esta llamada y, si quedan, la siguiente se pide sola (sin tope por noche). Al acabar, un aviso interno. */
async function pasadaFacturas(db: SupabaseClient, empresa: string, antes: Tanda): Promise<Pasada> {
  let p: PasadaDeFacturas
  try {
    p = await pasadaDeFacturas(db, empresa, { jsPDF, qr: modulosQr, correo: { resendKey: Deno.env.get('RESEND_API_KEY'),
      buzonDePruebas: Deno.env.get('CORREO_BUZON_PRUEBAS'), abiertos: Deno.env.get('CORREO_MARCA_ABIERTOS') } }, { notas: envioDeNotas(db), extras: envioDeExtras(db) }, antes)
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    console.error('[conta-gocardless-leer] facturas de los recibos:', m)
    // Una llamada encadenada que falla la vuelve a pedir la anterior; la primera no tiene a nadie detrás: lo dice ella.
    if (antes.n > 0) throw e
    await avisarDeFacturas(db, empresa, { tanda: { ...antes, fallos: [m] }, desconectado: 0, quedan: 0, corte: null, sigue: false })
    return { ok: false, frase: 'Las facturas de los recibos no se han podido rematar.' }
  }
  const { fallos } = p.tanda
  if (fallos.length) console.error('[conta-gocardless-leer] facturas de los recibos:', fallos.join(' · '))
  if (p.sigue) {
    despuesDeContestar((async () => {
      const porque = await pedirSiguiente({ url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/conta-gocardless-leer`, headers: { 'x-cron-secret': Deno.env.get('CRON_SECRET') ?? '' },
        cuerpo: { accion: 'facturas', empresa, tanda: p.tanda } })
      if (porque) await avisarDeFacturas(db, empresa, p, `no se ha podido pedir la llamada siguiente (${porque})`)
    })(), 'conta-gocardless-leer')
    return { ok: !fallos.length, frase: `Facturas de los recibos: ${p.tanda.enviadas} enviadas por ahora; siguen solas (quedan ${p.quedan}).` }
  }
  await avisarDeFacturas(db, empresa, p)
  if (fallos.length) return { ok: false, frase: `${fallos.length} facturas de los recibos sin PDF o sin enviar.` }
  return { ok: true, frase: 'Facturas de los recibos al día.' }
}

/** Pide una pasada a esta misma función, con el secreto del servidor. Si no se puede, lo dice (no tumba la lectura). */
async function pedirPasada(accion: 'despues' | 'facturas', empresa: string): Promise<Pasada> {
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  if (!secreto) return { ok: false, frase: 'Falta el secreto del servidor: lo de después de leer no se ha hecho.' }
  try {
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/conta-gocardless-leer`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secreto }, body: JSON.stringify({ accion, empresa }) })
    const j = await r.json().catch(() => null) as { ok?: boolean; pasada?: Pasada; error?: string } | null
    if (r.ok && j?.pasada) return j.pasada
    return { ok: false, frase: `${accion === 'despues' ? 'El cruce del banco y los recibos' : 'Las facturas de los recibos'}: no se ha podido (${j?.error ?? `respuesta ${r.status}`}).` }
  } catch (e) {
    return { ok: false, frase: `${accion === 'despues' ? 'El cruce del banco y los recibos' : 'Las facturas de los recibos'}: no se ha podido (${e instanceof Error ? e.message : String(e)}).` }
  }
}

async function pasadasDespues(empresa: string): Promise<Pasada[]> {
  return [await pedirPasada('despues', empresa), await pedirPasada('facturas', empresa)]
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let cuerpo: Record<string, unknown> = {}
  try { cuerpo = await req.json() } catch { /* sin cuerpo */ }
  const empresa = String(cuerpo.empresa ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(empresa)) return json(400, { error: 'Falta la empresa.' })

  // ¿Quién llama? El cron (con su secreto) o una persona de la cuenta.
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  const esCron = secreto !== '' && req.headers.get('x-cron-secret') === secreto
  let quien: string | null = null
  if (!esCron) {
    const persona = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data: u } = await persona.auth.getUser()
    if (!u?.user) return json(401, { error: 'Hay que entrar para leer GoCardless.' })
    const { data: co } = await admin.from('company').select('account_id').eq('id', empresa).maybeSingle()
    if (!co) return json(404, { error: 'La empresa no existe.' })
    const cuenta = (co as { account_id: string }).account_id
    const { data: puede } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: cuenta })
    if (puede !== true) return json(403, { error: 'Solo un administrador o un encargado de la cuenta conecta o lee GoCardless.' })
    const { data: perfil } = await admin.from('user_profiles').select('display_name').eq('user_id', u.user.id).eq('account_id', cuenta).maybeSingle()
    quien = (perfil as { display_name?: string } | null)?.display_name ?? 'Una persona de la cuenta'
  }

  try {
    if (cuerpo.accion === 'conectar') {
      if (esCron) return json(403, { error: 'Conectar lo hace una persona.' })
      const entorno: Entorno | null = cuerpo.entorno === 'pruebas' ? 'pruebas' : cuerpo.entorno === 'real' ? 'real' : null
      const token = String(cuerpo.token ?? '').trim()
      if (!entorno) return json(400, { error: 'Di si es la cuenta real o la de pruebas (sandbox).' })
      if (!token) return json(400, { error: 'Pega el token de solo lectura (GoCardless › Developers › Create › Access token, de solo lectura).' })
      // Una demo solo conecta el entorno de pruebas; y el token se comprueba leyendo antes de guardar nada.
      const { data: co } = await admin.from('company').select('account_id').eq('id', empresa).maybeSingle()
      const puerta = await puedeLeer(admin, (co as { account_id: string }).account_id, entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      const ok = await comprobarToken(fetch, entorno, token)
      if (!ok.ok) return json(400, { error: ok.porque })
      const { error } = await admin.rpc('conta_gocardless_guardar_conexion', { p_company: empresa, p_entorno: entorno, p_token: token, p_quien: quien })
      if (error) return json(400, { error: error.message })
      return json(200, { ok: true, ...(await leer(admin, empresa, 'conexion', quien)) })
    }
    // G01d · La relectura que lanza un aviso al instante (conta-gocardless-aviso, con el secreto del servidor) se apunta «por aviso».
    // F3e · Las pasadas de después de leer: solo el servidor (la propia lectura las pide).
    if (cuerpo.accion === 'despues' || cuerpo.accion === 'facturas') {
      if (!esCron) return json(403, { error: 'Esto lo hace el servidor después de leer.' })
      return json(200, { ok: true, pasada: cuerpo.accion === 'despues' ? await pasadaDespues(admin, empresa) : await pasadaFacturas(admin, empresa, leerTanda(cuerpo.tanda)) })
    }
    // IND0 · «meses» (de 1 a 24, 6 si no se dice): la historia de Indicadores pide 13 en una sola pasada. Sin él, nada cambia.
    if (cuerpo.accion === 'leer') {
      const m = cuerpo.meses == null ? 6 : Number(cuerpo.meses)
      if (!Number.isInteger(m) || m < 1 || m > 24) return json(400, { error: 'meses: un número entero de 1 a 24.' })
      return json(200, { ok: true, ...(await leer(admin, empresa, esCron ? (cuerpo.por === 'aviso' ? 'aviso' : 'cada_noche') : 'persona', quien, m)) })
    }
    return json(400, { error: 'Acción: conectar, leer, despues o facturas.' })
  } catch (e) {
    // En el registro, el qué y nunca el token (T11).
    console.error('[conta-gocardless-leer]', e instanceof Error ? e.message : String(e))
    return json(500, { error: e instanceof Error ? e.message : 'No se ha podido leer GoCardless.' })
  }
})
