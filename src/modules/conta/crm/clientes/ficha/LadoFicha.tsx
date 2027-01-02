// src/modules/conta/crm/clientes/ficha/LadoFicha.tsx
//
// FD6 · La columna derecha de la ficha (definición §4.16): Siguiente paso (con «Sugeridas por lo que pasa en la ficha»),
// Quién lo lleva (FD10: QuienLoLleva, un responsable por área) y En Bitrix24 (solo lectura). Escribe solo con lo que ya existe: conta_crm_cliente_tarea (crear) y el cambio de
// estado de la tarea (hecha / deshacer). En Bitrix24 no se escribe nunca.
// FD17 · Arriba del todo, el «✦ Resumen» (resumen/ResumenFicha.tsx): a petición, con fuentes y enlace a cada sección.
// Ficha v4 · PR 2: un solo bloque «Tareas»: primero las abiertas (con casilla y «⊘ En pausa por impago» si la suspensión
// las pausó: pausa_suspension_id), y debajo las «Sugeridas», con «Crear» al pasar el ratón; nunca repiten un aviso.
// La columna de la derecha: Tareas (con las sugeridas), el Resumen plegado, las personas de contacto y lo contratado. En
// pantallas estrechas va debajo. «Quién lo lleva» y lo de Bitrix24 están en «Datos y contrato» (LadoMas, abajo).
import { recibosDevueltos } from '@/modules/conta/crm/clientes/ficha/loQueDebe'
import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Ban, ChevronDown, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { rutaClienteGestoria } from '@/config/navegacion'
import { eurV4, filasContratado } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { cifraCompacta } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { leerResumen } from '@/modules/conta/crm/clientes/ficha/resumen/apiResumen'
import { estadoResumen } from '@/modules/conta/crm/clientes/ficha/resumen/modeloResumen'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { cambiarTarea } from '@/modules/conta/crm/tareas/api'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
import { crearTareaDelCliente, leerUltimoCambioBitrix } from '@/modules/conta/crm/clientes/ficha/api'
import { diaMadrid, fraseBitrix, relacionesPorResolver, resumenBitrix, sinRepetirAvisos, sugeridas, tareasAbiertas, vencida, type Sugerida } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import type { FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { QuienLoLleva } from '@/modules/conta/crm/clientes/ficha/QuienLoLleva'
import { ResumenFicha } from '@/modules/conta/crm/clientes/ficha/resumen/ResumenFicha'
import '@/modules/conta/crm/clientes/ficha/ladoFicha.css'

/** `avisos`: los ids de los avisos vivos de «Necesita atención», para no sugerir lo mismo (regla (a)). */
interface Props {
  ctx: ContextoFicha; ir?: (id: string) => void; avisos?: ReadonlySet<string>
  /** Datos reales (19/12) · De dónde salen también las sugeridas: los plazos y los trámites abiertos sin tarea. */
  /** Las personas de contacto, entre el resumen y lo contratado. */
  personas?: ReactNode
  /** En la pestaña Cobros lo contratado ya está en el centro, con su tarifa: aquí no se repite. */
  conContratado?: boolean
  vencimientos?: readonly FilaVence[] | null; tramites?: readonly { id: string; titulo: string; paso: string | null }[]
}
type Aviso = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

export function LadoFicha({ ctx, ir, avisos, vencimientos, tramites, personas, conContratado = true }: Props) {
  const { cuenta, partyId, yo, datos: d, ahora } = ctx
  const { persona } = useEquipo(cuenta)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [nueva, setNueva] = useState<string | null>(null)
  const abiertas = tareasAbiertas(d.tareas)
  const hoy = hoyEnMadrid(ahora)
  const sug = sinRepetirAvisos(sugeridas({
    revisar: !!d.estado?.revisar, revisarPorque: d.estado?.porque, devueltos: ctx.paga.data ? recibosDevueltos(ctx.paga.data).length : null,
    activas: ctx.resumen ? ctx.resumen.activas : null, proximo: ctx.resumen?.proximo ?? null, relaciones: relacionesPorResolver(d.duplicados),
    abiertas: d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada').map((t) => t.titulo), hoy,
    plazos: vencimientos ?? [], tramites: tramites ?? [],
  }), avisos ?? new Set())
  const nombreDe = (id: string | null | undefined) => (id ? persona(id)?.nombre ?? null : null)
  const fallo = (e: unknown) => setAviso({ ok: false, texto: `No se ha guardado: ${(e as Error).message}` })

  const hecha = async (id: string, titulo: string) => {
    setOcupado(id); setAviso(null)
    try {
      await cambiarTarea(id, { estado: 'hecha' })
      await ctx.recargar()
      setAviso({ ok: true, texto: `Hecha: «${titulo}».`, deshacer: async () => { await cambiarTarea(id, { estado: 'pendiente' }); await ctx.recargar(); setAviso({ ok: true, texto: `Reabierta: «${titulo}».` }) } })
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const crear = async (clave: string, titulo: string, vence: string | null) => {
    if (!titulo.trim() || ocupado) return
    setOcupado(clave); setAviso(null)
    try {
      const id = await crearTareaDelCliente(cuenta, partyId, { titulo: titulo.trim().slice(0, 200), responsable_id: yo ?? undefined, vence_at: deCampoFecha(vence ?? '') ?? undefined })
      await ctx.recargar()
      const quien = nombreDe(yo) ?? 'ti'
      setNueva(null)
      setAviso({ ok: true, texto: `Tarea creada para ${quien}${vence ? ` · vence el ${diaCorto(vence)}` : ''}: «${titulo.trim().slice(0, 80)}».`,
        deshacer: async () => { await cambiarTarea(id, { estado: 'cancelada' }); await ctx.recargar(); setAviso({ ok: true, texto: 'Tarea cancelada.' }) } })
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const deshacer = async () => { const f = aviso?.deshacer; if (!f) return; try { await f() } catch (e) { fallo(e) } }

  return (
    <aside className="fc-lado f4-lado" aria-label="Tareas, resumen y contratado">
      <section id="fc-sec-siguiente" className="crm-tarjeta fc-panel f4-tareas" aria-label="Tareas">
        <header className="fc-panel-cab"><b>Tareas</b>
          <button type="button" className="f4-icono fc-der" onClick={() => setNueva(nueva === null ? '' : null)} aria-expanded={nueva !== null}
            aria-label="Nueva tarea" title="Tarea · T"><Plus size={15} aria-hidden /></button></header>
        {nueva !== null && (
          <input className="fc-esc-campo fc-lado-nueva" autoFocus maxLength={200} value={nueva} onChange={(e) => setNueva(e.target.value)} aria-label="Qué hay que hacer con este cliente"
            placeholder="Qué hay que hacer… (Intro para crearla)" onKeyDown={(e) => { if (e.key === 'Enter') void crear('nueva', nueva, null); if (e.key === 'Escape') setNueva(null) }} />
        )}
        <p className="f4-tareas-sub">Abiertas <span className="f4-cuenta f4-cuenta-chica">{abiertas.length}</span></p>
        {abiertas.length === 0 && <p className="fc-tenue">Ninguna abierta</p>}
        <ul className="fc-lista">
          {abiertas.map((t) => {
            const roja = !!t.vence_at && vencida(t.vence_at, ahora)
            const quien = nombreDe(t.responsable_id)
            return (
              <li key={t.id} className="fc-lado-tarea">
                <input type="checkbox" checked={false} disabled={ocupado === t.id} onChange={() => void hecha(t.id, t.titulo)} aria-label={`Marcar hecha: ${t.titulo}`} />
                <span className="fc-lado-tarea-texto"><span>{t.titulo}</span>
                  <span className="fc-tenue">{t.vence_at && <span className={roja ? 'fc-rojo' : ''}>{roja ? 'vencida el' : 'vence'} {diaMadrid(t.vence_at)}</span>}{t.vence_at && quien ? ' · ' : ''}{quien}</span>
                  {t.pausa_suspension_id && <span className="f4-pausa" title="Vuelve sola, como estaba, al pagar o al levantar la suspensión"><Ban size={12} aria-hidden />En pausa por impago</span>}</span>
              </li>
            )
          })}
        </ul>
        {sug.length > 0 && (
          <div className="fc-lado-sug">
            <p className="f4-tareas-sub"><Sparkles size={13} aria-hidden />Sugeridas</p>
            {sug.map((s: Sugerida) => (
              <button key={s.clave} type="button" className="f4-sug" disabled={ocupado === s.clave} onClick={() => void crear(s.clave, s.titulo, s.vence)}
                aria-label={`Crear la tarea: ${s.titulo}`}>
                <Plus size={13} aria-hidden className="f4-sug-mas" />
                <span className="fc-lado-tarea-texto"><span>{s.titulo}</span><span className="fc-tenue">{s.porque}</span></span>
                <span className="f4-sug-crear" aria-hidden>Crear</span>
              </button>
            ))}
          </div>
        )}
        {aviso && (
          <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}
            {aviso.ok && aviso.deshacer && <> <button className="cl-enlace" onClick={() => void deshacer()}>Deshacer</button></>}</p>
        )}
      </section>

      <ResumenPlegado cuenta={cuenta} partyId={partyId} ahora={ahora} ir={ir} />
      {personas}
      {conContratado && <ContratadoLado ctx={ctx} ir={ir} />}
    </aside>
  )
}

/** El Resumen de la IA, plegado en una línea: «Resumen · <su primera frase>». Al abrirlo, el de siempre (FD17). */
function ResumenPlegado({ cuenta, partyId, ahora, ir }: { cuenta: string; partyId: string; ahora: Date; ir?: (id: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const q = useQuery({ queryKey: ['crm', cuenta, 'ficha-resumen', partyId], staleTime: 60_000, retry: false, queryFn: () => leerResumen(cuenta, partyId) })
  const e = estadoResumen(q.data)
  const primera = e.tipo === 'nada' ? null : e.r.resultado.frases[0]?.texto ?? null
  return (
    <div className="f4-resumen">
      <button type="button" className="f4-resumen-linea" aria-expanded={abierto} aria-controls="f4-resumen-cuerpo" onClick={() => setAbierto(!abierto)}>
        <Sparkles size={14} aria-hidden /><b>Resumen</b>
        <span className="f4-resumen-frase">{primera ? `· ${primera}` : q.isLoading ? '' : '· a petición, con sus fuentes'}</span>
        <ChevronDown size={14} aria-hidden className={abierto ? 'f4-girado' : ''} />
      </button>
      {abierto && <div id="f4-resumen-cuerpo"><ResumenFicha cuenta={cuenta} partyId={partyId} ahora={ahora} ir={ir} /></div>}
    </div>
  )
}

/**
 * Contratado, una línea por servicio con su total y el detalle en gris (datos reales, 19/12). El total es la cifra de «Al mes»
 * de la cabecera: las dos salen de contratadoDeCtx (regla 30). Cambiarlo, en Cobros (cuenta A, no se toca).
 */
function ContratadoLado({ ctx, ir }: { ctx: ContextoFicha; ir?: (id: string) => void }) {
  const c = contratadoDeCtx(ctx)
  const aCobros = rutaClienteGestoria(ctx.partyId, ctx.paga.data?.fila.empresaId ?? null)
  return (
    <section className="crm-tarjeta fc-panel f4-contratado" aria-label="Contratado">
      <header className="fc-panel-cab"><b>Contratado</b>
        {/* Revisión 3 · La misma cifra que «Al mes» de la cabecera, escrita igual (compacta: «310 €»); el exacto, en el title. */}
        {c && c.alMesCent != null && <span className="f4-alder f4-contratado-total" data-exacto={eurV4(c.alMesCent)}
          title={[eurV4(c.alMesCent) !== cifraCompacta(eurV4(c.alMesCent)) ? `${eurV4(c.alMesCent)}/mes` : null, c.deDonde].filter(Boolean).join(' · ') || undefined}>{cifraCompacta(eurV4(c.alMesCent))}/mes</span>}</header>
      {!c ? <p className="fc-tenue">Cargando lo contratado…</p>
        : c.servicios.length === 0 ? <p className="fc-tenue">{c.alMesCent != null ? `${c.deDonde ?? 'Nota de cargo'}: sin líneas guardadas.` : 'No tiene nota de cargo ni cuotas.'}</p>
        : (
          <dl className="f4-contratado-lista">
            {/* Revisión 3 · Las mismas filas que la sección (con «Ajuste de la nota de cargo» si hace falta): suman el total. */}
            {filasContratado(c).map((f) => (
              <div key={f.servicio}>
                <dt><span>{f.servicio}</span>{f.detalle && <span className="f4-contratado-detalle">{f.detalle}</span>}</dt>
                <dd>{eurV4(f.alMesCent)}</dd>
              </div>
            ))}
          </dl>
        )}
      {/* D5 · De dónde sale va en el title del total (sin líneas grises de relleno); la otra fuente, si discrepa, sí se ve. */}
      {c?.otraFuente && <p className="fc-tenue f4-contratado-origen">{c.otraFuente}</p>}
      <div className="f4-contratado-pie">
        {ir ? <button type="button" className="cl-enlace" onClick={() => ir('cobros')}>Cambiar lo contratado</button> : <Link className="cl-enlace" to={aCobros}>Cambiar lo contratado</Link>}
        {ir && <button type="button" className="cl-enlace f4-alder" onClick={() => ir('contratado')}>Ver el detalle</button>}
      </div>
    </section>
  )
}

/** Lo que sale de la derecha y va a «Datos y contrato»: quién lo lleva (para cambiarlo) y la ficha de Bitrix24 en solo lectura. */
export function LadoMas({ ctx, enlaceCrm }: { ctx: ContextoFicha; enlaceCrm: string | null }) {
  const { cuenta, partyId, datos: d } = ctx
  const bitrix = resumenBitrix(d.fuentes)
  const cambioQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-bitrix-cambio', partyId, d.fuentes.length], enabled: bitrix.hay, staleTime: 300_000, retry: false,
    queryFn: () => leerUltimoCambioBitrix(cuenta, d.fuentes) })
  return (
    <div className="f4-mas-lado">
      <QuienLoLleva cuenta={cuenta} partyId={partyId} />
      <section id="fc-bitrix" className="crm-tarjeta fc-panel fc-bitrix" aria-label="En Bitrix24, solo lectura">
        <header className="fc-panel-cab"><RefreshCw size={15} aria-hidden /><b>En Bitrix24</b><Chip tono="turquesa">solo lectura</Chip>
          {enlaceCrm && <a className="cl-enlace fc-der" href={enlaceCrm} target="_blank" rel="noreferrer noopener">Abrir</a>}</header>
        {bitrix.hay ? (
          <>
            <p className="fc-lado-bitrix">{fraseBitrix(bitrix)}</p>
            {cambioQ.data && <p className="fc-tenue">Último cambio allí: {diaMadrid(cambioQ.data)}</p>}
            <p className="fc-tenue">Sumied lo lee cada 10 minutos y nunca escribe en él.</p>
          </>
        ) : <p className="fc-tenue">Este cliente no tiene ficha en Bitrix24.</p>}
      </section>
    </div>
  )
}
