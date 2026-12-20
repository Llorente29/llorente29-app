// CRM27 · F1 · Sección «Actividad»: escribir (nota, llamada, tarea) y la línea de tiempo única por días. Es el centro de la
// ficha 360 de CRM23/24, movido aquí sin cambiar lo que hace.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckSquare, ChevronDown, Euro, FileText, GitBranch, MessageSquare, Pin, PinOff, RefreshCw, Search, StickyNote, Trash2, X, type LucideIcon } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { borrarNota, fijarNota } from '@/modules/conta/crm/clientes/ficha/api'
import { Escribir } from '@/modules/conta/crm/clientes/ficha/Escribir'
import { useConversacionCobro } from '@/modules/conta/crm/clientes/ficha/datosConversacionCobro'
import { datosClave, haceCuanto, horaMadrid, lineaDeTiempo, porDias, type ClaseMomento, type Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import {
  cuentas, filtrar, filtrosActivos, porMeses, quitar, SIN_FILTRO, TIPOS_ACTIVIDAD, type FiltroActividad,
} from '@/modules/conta/crm/clientes/ficha/modeloActividad'
import { useAvisosFicha } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { momentosDeDescartes } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { Esqueleto, useAviso, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import { ElegirOpcion } from '@/modules/conta/crm/clientes/ficha/v4/ElegirOpcion'
import { correoDe, destinosWhatsApp, personasDeContacto, telefonoDe } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { facturasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { fraseImportacion, momentosDeFacturas, momentosDeNotas, plegarImportacion, sinCambiosTecnicos } from '@/modules/conta/crm/clientes/ficha/v4/momentosReales'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import '@/modules/conta/crm/clientes/ficha/actividad.css'

const ICONO: Record<ClaseMomento, LucideIcon> = { conversacion: MessageSquare, nota: StickyNote, tarea: CheckSquare, cobro: Euro, documento: FileText, crm: RefreshCw, cambio: GitBranch }
const COLOR = Object.fromEntries(TIPOS_ACTIVIDAD.map((t) => [t.id, t.color])) as Record<ClaseMomento, string>
const DE_EN_DE = 30
const num = (n: number) => n.toLocaleString('es-ES')

export default function SeccionActividad({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId, yo, datos: d, ahora } = ctx
  const [filtro, setFiltroCrudo] = useState<FiltroActividad>(SIN_FILTRO)
  const [limite, setLimite] = useState(DE_EN_DE)
  // Al cambiar el filtro se vuelve a enseñar el primer tramo (antes, con un efecto; ahora en el mismo cambio).
  const setFiltro = (u: FiltroActividad | ((f: FiltroActividad) => FiltroActividad)) => { setFiltroCrudo(u); setLimite(DE_EN_DE) }
  const avisar = useAviso()
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const autores = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])
  // C7b3 · Los correos y las devoluciones del cobro del cliente (si falla su lectura, la actividad sigue como estaba).
  const cobroQ = useConversacionCobro(cuenta, partyId)
  const cobro = cobroQ.data
  // FD9 · Los descartes de avisos (y sus «Volver a mostrar») salen en Actividad. Comparte la lectura con la zona de avisos.
  const avisosQ = useAvisosFicha(cuenta, partyId)
  // Ficha v4 · PR 2 · A quién se escribe: el teléfono y el correo de la ficha (telefonoDe/correoDe, regla 30) y los de sus
  // personas de contacto, sin repetir.
  const destinos = useMemo(() => {
    const ps = personasDeContacto(ctx.datos.fuentes)
    const cl = datosClave(ctx.datos.party, ctx.datos.fuentes)
    const telefonos = destinosWhatsApp({ nombre: ctx.nombre, telefono: telefonoDe(ctx.fiscal, cl) }, ps).map((d) => ({ clave: d.clave, nombre: d.nombre, dato: d.telefono }))
    const vistos = new Set<string>()
    const correos = [{ clave: 'cliente', nombre: ctx.nombre, dato: correoDe(ctx.fiscal, cl) }, ...ps.map((p) => ({ clave: p.clave, nombre: p.nombre, dato: p.correo }))]
      .filter((x): x is { clave: string; nombre: string; dato: string } => !!x.dato && !vistos.has(x.dato.toLowerCase()) && !!vistos.add(x.dato.toLowerCase()))
    return { telefonos, correos }
  }, [ctx.datos.fuentes, ctx.datos.party, ctx.fiscal, ctx.nombre])
  const descartes = useMemo(() => momentosDeDescartes(avisosQ.data?.historial ?? []), [avisosQ.data])
  // Ficha v4 · «Creada: <su ficha>» (que se creó la ficha de embudo, desde Sumied) no es nada del cliente: no sale en su línea
  // de tiempo. Lo que se crea en Bitrix24 («Creada en Bitrix24: …») sí.
  // Datos reales (19/12) · Y lo que pasa de verdad y ya está en la base: sus notas de cargo y sus facturas (DiezREC y Sumied,
  // la misma lectura que Cobros). v4/momentosReales.ts.
  const extra = useCobrosFicha(cuenta, partyId, hoyEnMadrid(ahora))
  const reales = useMemo(() => [
    ...momentosDeNotas(ctx.nota?.data?.notas ?? []),
    ...(extra.data ? momentosDeFacturas(facturasDe(extra.data.facturasCegid, extra.data.facturasSumied)) : []),
  ], [ctx.nota?.data, extra.data])
  const momentos = useMemo(() => sinCambiosTecnicos(lineaDeTiempo(d.actividad, d.registros, d.notas, autores, [...(cobro ?? []), ...descartes, ...reales])
    .filter((m) => !(m.clase === 'cambio' && m.titulo.startsWith('Creada: ')))), [d, autores, cobro, descartes, reales])
  const cuantos = useMemo(() => cuentas(momentos, filtro), [momentos, filtro])
  const vistos = useMemo(() => filtrar(momentos, filtro), [momentos, filtro])
  const fijadas = useMemo(() => vistos.filter((m) => m.nota?.fijada), [vistos])
  // El ruido de importación de Bitrix24, plegado en una línea (se despliega al pulsarla; con el filtro «Bitrix24», tal cual).
  const [verImportados, setVerImportados] = useState(false)
  const plegado = useMemo(() => plegarImportacion(vistos.filter((m) => !m.nota?.fijada), verImportados || filtro.tipo === 'crm'), [vistos, verImportados, filtro.tipo])
  const resto = plegado.resto
  const meses = useMemo(() => porMeses(porDias(resto.slice(0, limite), ahora)), [resto, limite, ahora])
  const activos = filtrosActivos(filtro)
  const clave = useMemo(() => datosClave(d.party, d.fuentes), [d])

  const sobreNota = async (m: Momento, que: 'fijar' | 'soltar' | 'borrar') => {
    if (!m.nota) return
    const nota = m.nota
    try {
      if (que === 'borrar') await borrarNota(cuenta, nota.id)
      else await fijarNota(cuenta, partyId, nota.id, que === 'fijar')
      await ctx.recargar()
      if (que === 'borrar') { avisar('Nota borrada de la ficha.'); return }
      // Fijar y soltar se deshacen con el gesto contrario, sin datos nuevos.
      avisar(que === 'fijar' ? 'Nota fijada arriba de la línea de tiempo.' : 'Nota soltada: vuelve a su día.', {
        deshacer: async () => { await fijarNota(cuenta, partyId, nota.id, que !== 'fijar'); await ctx.recargar(); return que === 'fijar' ? 'Nota soltada: vuelve a su día.' : 'Nota fijada arriba de la línea de tiempo.' },
      })
    } catch (e) {
      avisar(`No se ha podido: ${(e as Error).message}`, { mal: true })
    }
  }
  const pintar = (m: Momento, enFijada = false) => {
    const I = enFijada ? Pin : ICONO[m.clase]
    const n = m.nota
    return (
      <li key={m.id} className={`fc-momento${enFijada ? ' fc-momento-fijada' : ''}`}>
        <span className={`crm-ico crm-c-${enFijada ? 'ambar' : COLOR[m.clase]} fc-momento-ico`} aria-hidden><I size={12} /></span>
        <div className="fc-momento-texto">
          <div className="fc-momento-cab"><b title={m.de ?? undefined}>{enFijada ? `Fijada · ${m.titulo}` : m.titulo}</b>
            <span className="fc-tenue fc-der">{enFijada ? haceCuanto(m.at, ahora) : horaMadrid(m.at)}</span></div>
          {/* PR 2 · Sin la línea de la ficha de embudo de la que viene («Ficha · … · expediente»): va en el tooltip del título.
              Se queda la de los cobros («Cobro · nota …»), que dice de qué recibo es. */}
          {m.de && m.id.startsWith('cobro:') && <div className="fc-tenue">{m.de}</div>}
          {m.texto && <p className={`fc-momento-cuerpo${n ? ' fc-momento-nota' : ''}`}>{m.texto}</p>}
          {n && n.tipo !== 'sistema' && (
            <div className="fc-momento-acc">
              <button className="eq-boton eq-boton-chico" onClick={() => void sobreNota(m, n.fijada ? 'soltar' : 'fijar')}>
                {n.fijada ? <><PinOff size={12} aria-hidden />Soltar</> : <><Pin size={12} aria-hidden />Fijar arriba</>}
              </button>
              {(n.autorId === yo) && (
                <button className="eq-boton eq-boton-chico" onClick={() => { if (window.confirm('¿Borrar esta nota de la ficha?')) void sobreNota(m, 'borrar') }}>
                  <Trash2 size={12} aria-hidden />Borrar
                </button>
              )}
            </div>
          )}
        </div>
      </li>
    )
  }

  const poner = (c: Partial<FiltroActividad>) => setFiltro((f) => ({ ...f, ...c }))
  return (
    <div className="fc-centro">
      <Escribir cuenta={cuenta} partyId={partyId} nombre={ctx.nombre} yo={yo} correo={clave.correos[0] ?? null} alGuardar={async () => { await ctx.recargar() }}
        telefonos={destinos.telefonos} correos={destinos.correos} />
      <div className="fc-act-barra">
        <label className="fc-act-buscar">
          <Search size={14} aria-hidden />
          <input type="search" value={filtro.texto} placeholder="Buscar en la actividad…" aria-label="Buscar en la actividad"
            onChange={(e) => poner({ texto: e.target.value })} />
        </label>
        {/* Ficha v4 · El mes con el desplegable de la piel (no el <select> del navegador). */}
        <ElegirOpcion nombre="Mes" valor={filtro.mes ?? ''} alCambiar={(v) => poner({ mes: v || null })} opciones={[
          { valor: '', etiqueta: `Todos los meses · ${num(cuantos.tipos.todo)}` },
          ...cuantos.meses.map((m) => ({ valor: m.mes, etiqueta: `${m.titulo} · ${num(m.n)}` })),
          ...(filtro.mes && !cuantos.meses.some((m) => m.mes === filtro.mes) ? [{ valor: filtro.mes, etiqueta: `${filtrosActivos(filtro).find((a) => a.clave === 'mes')?.etiqueta ?? filtro.mes} · 0` }] : []),
        ]} />
      </div>
      <div className="fc-act-pildoras">
        <div className="cl-filtros" role="tablist" aria-label="Qué ver en la línea de tiempo">
          {/* Ficha v4 · PR 2: Todo, Mensajes, Notas, Tareas, Cobros y Documentos siempre (a cero, en tenue); Bitrix24 y Cambios, si tienen. */}
          {[{ id: 'todo' as const, etiqueta: 'Todo' }, ...TIPOS_ACTIVIDAD]
            // D4 (19/12) · Un filtro a 0 no se enseña (salvo el elegido): en un cliente recién importado eran pastillas vacías.
            .filter((f) => f.id === 'todo' || filtro.tipo === f.id || cuantos.tipos[f.id] > 0).map((f) => (
            <button key={f.id} role="tab" className={`eq-pestana fc-act-pil${cuantos.tipos[f.id] === 0 ? ' fc-act-cero' : ''}`} aria-selected={filtro.tipo === f.id} onClick={() => poner({ tipo: f.id })}>
              {f.etiqueta} <span className="eq-num">{num(cuantos.tipos[f.id])}</span>
            </button>
          ))}
        </div>
        {(cuantos.fijadas > 0 || filtro.soloFijadas) && <button className="eq-pestana fc-act-pil fc-act-fij" aria-pressed={filtro.soloFijadas} onClick={() => poner({ soloFijadas: !filtro.soloFijadas })}>
          <Pin size={12} aria-hidden /> Fijadas <span className="eq-num">{num(cuantos.fijadas)}</span>
        </button>}
      </div>
      {activos.length > 0 && (
        <div className="fc-act-activos" role="status" aria-live="polite">
          <span className="fc-tenue">Mostrando {num(vistos.length)} de {num(momentos.length)}</span>
          {activos.map((a) => (
            <button key={a.clave} className="fc-act-chip" onClick={() => setFiltro((f) => quitar(f, a.clave))} aria-label={`Quitar filtro ${a.etiqueta}`}>{a.etiqueta}<X size={11} aria-hidden /></button>
          ))}
          <button className="fc-act-limpiar" onClick={() => setFiltro(SIN_FILTRO)}>Quitar filtros</button>
        </div>
      )}
      {fijadas.length > 0 && <ul className="fc-tiempo fc-fijada" aria-label="Nota fijada">{fijadas.map((m) => pintar(m, true))}</ul>}
      {vistos.length === 0 && (
        ctx.actividadCargando && !momentos.length ? <Esqueleto filas={3} etiqueta="Cargando la actividad…" /> :
        <VacioConAccion texto={momentos.length ? 'Nada con estos filtros. Quítalos para ver los '.concat(num(momentos.length), ' momentos.') : 'Aún no hay actividad de este cliente. Escribe la primera nota arriba.'} />
      )}
      {plegado.importados.length > 0 && (
        <button type="button" className="fc-act-importado" onClick={() => setVerImportados(true)} aria-expanded={false}
          title="Lo que trajo la copia de Bitrix24 al importar el cliente. Al pulsarlo, cada elemento en su día.">
          <RefreshCw size={12} aria-hidden /><span>{fraseImportacion(plegado.importados)}</span><ChevronDown size={13} aria-hidden />
        </button>
      )}
      {verImportados && filtro.tipo !== 'crm' && momentos.some((m) => m.importado) && (
        <button type="button" className="fc-act-importado" onClick={() => setVerImportados(false)} aria-expanded>
          <RefreshCw size={12} aria-hidden /><span>Plegar lo importado de Bitrix24</span><ChevronDown size={13} aria-hidden className="f4-girado" />
        </button>
      )}
      <ol className="fc-tiempo" aria-label="Línea de tiempo">
        {meses.map((g) => (
          <li key={g.mes} className="fc-act-mes-grupo">
            <h3 className="fc-act-mes-tit">{g.titulo} <span className="eq-num">{num(g.n)}</span></h3>
            <ol className="fc-tiempo">
              {g.dias.map((dia) => (
                <li key={dia.dia}>
                  <h4 className="fc-dia">{dia.titulo}</h4>
                  <ul>{dia.momentos.map((m) => pintar(m))}</ul>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
      {resto.length > limite && (
        <button className="eq-boton fc-act-mas" onClick={() => setLimite((l) => l + DE_EN_DE)}>Ver {num(Math.min(DE_EN_DE, resto.length - limite))} más · quedan {num(resto.length - limite)}</button>
      )}
      {d.actividadTotal + d.notas.length > momentos.length && (
        <p className="fc-tenue">Se enseñan las {num(momentos.length)} más recientes de {num(d.actividadTotal + d.notas.length)}.</p>
      )}
    </div>
  )
}
