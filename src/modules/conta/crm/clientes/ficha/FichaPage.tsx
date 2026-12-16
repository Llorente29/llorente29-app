// src/modules/conta/crm/clientes/ficha/FichaPage.tsx
//
// CRM27 · FICHA DE GESTORÍA, PR F1 (esqueleto). La ficha deja de ser un panel con trozos sueltos y pasa a ser UNA página con
// índice fijo, fiel a la maqueta v3 aprobada por Julio el 16/12: cabecera, banda de estado, 6 cifras, avisos, las secciones
// una debajo de otra y, a la derecha, siguiente paso, quién lo lleva y lo de Bitrix24.
// La ficha NO conoce a los módulos: cada uno registra su sección, sus cifras y sus avisos en secciones/registro.ts
// (los del núcleo, en secciones/fichaNucleo.ts). Antes (CRM23–CRM26): ficha 360 con línea de tiempo y panel «Más datos».
// En /conta/crm/clientes/:cliente (sin cambios).
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, ChevronRight, ExternalLink, Mail, MessageCircle, MoreHorizontal, Phone, Plus, RefreshCw, Users } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { leerCobrosCliente, leerFicha360, leerFiscalCliente, leerResponsableBitrix } from '@/modules/conta/crm/clientes/ficha/api'
import { datosClave, haceCuanto, horaMadrid, lineaDeTiempo, resumenCrm } from '@/modules/conta/crm/clientes/ficha/modelo'
import { clienteDesdeTexto, resumenCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { BandaSuspendido } from '@/modules/conta/crm/clientes/ficha/BandaSuspendido'
import { Chip, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { MarcoSeccion, Esqueleto, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { avisosRegistrados, cifrasRegistradas, seccionesDe, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import '@/modules/conta/crm/clientes/ficha/secciones/indice'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import './ficha.css'

export default function FichaClientePage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  const qc = useQueryClient()
  const { cliente = '' } = useParams()
  const q = useQuery({ queryKey: ['crm', cuenta, 'ficha360', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFicha360(cuenta!, cliente) })
  const cobrosQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-cobros', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerCobrosCliente(cuenta!, cliente) })
  const fiscalQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-fiscal', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFiscalCliente(cuenta!, cliente) })
  const respQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-responsable', cliente, q.data?.fuentes.length ?? 0], enabled: !!cuenta && !!q.data, staleTime: 300_000,
    queryFn: () => leerResponsableBitrix(cuenta!, q.data!.fuentes) })
  const paga = useLoQuePaga(cuenta ?? null, cliente)
  const ahora = useMemo(() => new Date(), [])
  const [activa, setActiva] = useState<string>('')
  const [nuevo, setNuevo] = useState(false)
  const [mas, setMas] = useState(false)

  const d = q.data
  const recargar = async () => { await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha360', cliente] }) }
  const ctx: ContextoFicha | null = useMemo(() => {
    if (!d || !d.party || !cuenta) return null
    const abiertas = d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada')
    const ultimo = lineaDeTiempo(d.actividad, d.registros, d.notas).find((m) => m.clase === 'conversacion' || m.nota?.tipo === 'llamada')?.at ?? null
    return {
      cuenta, partyId: cliente, yo: yo ?? null, nombre: d.party.name?.trim() || 'Sin nombre', datos: d, fiscal: fiscalQ.data ?? null,
      cobros: cobrosQ.data ?? null, resumen: cobrosQ.data ? resumenCobros(cobrosQ.data) : null, paga, tareasAbiertas: abiertas.length,
      ultimoContacto: ultimo, ahora, recargar, qc,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, cuenta, cliente, yo, fiscalQ.data, cobrosQ.data, paga, ahora])

  const secciones = useMemo(() => (ctx ? seccionesDe(ctx) : []), [ctx])
  const aviso = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!secciones.length) return
    const obs = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActiva(v.target.id.replace('fc-sec-', '')) },
      { rootMargin: '-80px 0px -60% 0px' })
    secciones.forEach((s) => { const el = document.getElementById(`fc-sec-${s.id}`); if (el) obs.observe(el) })
    return () => obs.disconnect()
  }, [secciones])
  const ir = (id: string) => { document.getElementById(`fc-sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setActiva(id) }

  const volver = <Link className="cl-enlace fc-volver" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden />Clientes</Link>
  if (q.isError) return <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}<p className="eq-error" role="alert">{(q.error as Error).message}</p></div></MarcoCrm>
  if (q.isLoading || !d) return <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}<Esqueleto filas={6} etiqueta="Cargando la ficha…" /></div></MarcoCrm>
  if (!d.party || !ctx) {
    return (
      <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}
        <Vacio icono={Users} titulo="Este cliente no está en esta cuenta">Puede que sea de otra cuenta o que se haya unido con otra ficha.</Vacio>
      </div></MarcoCrm>
    )
  }

  const nombre = ctx.nombre
  const clave = datosClave(d.party, d.fuentes)
  const e = d.estado
  const crm = resumenCrm(d.fuentes)
  const f = ctx.fiscal
  const desde = clienteDesdeTexto(ctx.resumen?.clienteDesde ?? null, hoyEnMadrid())
  const servicios = ctx.resumen?.servicios ?? []
  const cifras = cifrasRegistradas().map((c) => ({ c, v: c.leer(ctx) }))
  const avisos = avisosRegistrados().map((a) => ({ a, v: a.leer(ctx) })).filter((x) => !!x.v)
  const abiertas = d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada')
    .sort((a, b) => (a.vence_at ?? '9999') < (b.vence_at ?? '9999') ? -1 : 1).slice(0, 5)

  return (
    <MarcoCrm actual="clientes">
      <ProveedorAvisos>
      <div className="fc">
        <nav className="fc-migas" aria-label="Dónde estás">{volver}<ChevronRight size={13} aria-hidden /><span>{nombre}</span></nav>

        {/* ── Cabecera ── */}
        <header className="fc-cab">
          <span className={`eq-cara eq-cara-${colorDe(cliente)} fc-cara`} aria-hidden>{iniciales(nombre)}</span>
          <div className="fc-cab-texto">
            <h1 className="fc-nombre">{nombre}</h1>
            <div className="fc-cab-linea">
              <button className="cl-nif fc-copiar" title="Copiar el NIF" onClick={() => { const n = clave.nif; if (n) void navigator.clipboard?.writeText(n) }}>{clave.nif ?? 'Sin NIF'}</button>
              {f?.entity_kind && <span className="fc-tenue">{f.entity_kind}</span>}
              {f?.fiscal_city && <span className="fc-tenue">{f.fiscal_city}</span>}
              {e?.solo_renta && <Chip tono="cielo" titulo={e.solo_renta_porque ?? undefined}>Solo renta</Chip>}
              {d.party.archived_at && <Chip tono="gris">Archivado</Chip>}
            </div>
            <div className="fc-tenue">{desde ? <>Cliente desde <b>{desde}</b></> : <>En Sumied desde {d.party.created_at ? new Date(d.party.created_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' }) : '—'}</>}</div>
            {servicios.length > 0 && <div className="fc-chips">{servicios.map((s) => <Chip key={s} tono="azul">{s}</Chip>)}</div>}
          </div>
          <div className="fc-cab-botones">
            <Link className="eq-boton" to={rutaConta('crm')} title="Los WhatsApp se envían desde la Bandeja"><MessageCircle size={14} aria-hidden />WhatsApp</Link>
            {clave.correos[0] && <a className="eq-boton" href={`mailto:${clave.correos[0]}`}><Mail size={14} aria-hidden />Correo</a>}
            {clave.telefonos[0] && <a className="eq-boton" href={`tel:${clave.telefonos[0]}`}><Phone size={14} aria-hidden />Llamar</a>}
            <div className="fc-menu">
              <button className="eq-boton eq-boton-principal" aria-expanded={nuevo} onClick={() => { setNuevo(!nuevo); setMas(false) }}><Plus size={14} aria-hidden />Nuevo</button>
              {nuevo && (
                <div className="fc-menu-lista" role="menu">
                  <button role="menuitem" onClick={() => { setNuevo(false); ir('actividad') }}>Nota, llamada o tarea</button>
                </div>
              )}
            </div>
            <div className="fc-menu">
              <button className="eq-boton" aria-label="Más acciones" aria-expanded={mas} onClick={() => { setMas(!mas); setNuevo(false) }}><MoreHorizontal size={14} aria-hidden /></button>
              {mas && (
                <div className="fc-menu-lista" role="menu">
                  {clave.enlaceCrm && <a role="menuitem" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} aria-hidden />Abrir en Bitrix24</a>}
                  <Link role="menuitem" to={rutaConta('crm/clientes/duplicados')}>Unir con…</Link>
                </div>
              )}
            </div>
          </div>
        </header>

        <BandaSuspendido cuenta={cuenta!} partyId={cliente} />

        {/* ── Banda de estado ── */}
        {e && (
          <section className={`fc-estado fc-estado-${e.revisar ? 'revisar' : e.estado}`} aria-label="Estado del cliente">
            <b>{e.estado === 'activo' ? 'Activo' : 'Inactivo'}</b>
            <span className="fc-estado-et">{e.estimado ? 'estimado' : ''}</span>
            {e.revisar && <Chip tono="ambar" icono={AlertTriangle}>Por revisar</Chip>}
            <span className="fc-estado-porque">{e.porque}</span>
            {e.calculado_at && <span className="fc-tenue fc-der">Calculado {haceCuanto(e.calculado_at, ahora)} a las {horaMadrid(e.calculado_at)}</span>}
          </section>
        )}

        {/* ── Las 6 cifras ── */}
        <section className="fc-cifras fc-cifras-6" aria-label="Cifras del cliente">
          {cifras.map(({ c, v }) => {
            const cuerpo = (
              <>
                <div className="crm-total-et">{c.etiqueta}</div>
                <div className={`crm-total-cifra${v?.tono === 'mal' ? ' fc-rojo' : v?.tono === 'bien' ? ' fc-verde' : ''}`}>{v?.valor ?? '—'}</div>
                {v?.barras && v.barras.length > 0 && <div className="fc-barras" aria-hidden>{v.barras.map((b, i) => <span key={i} className={`fc-barra fc-barra-${b.tono}`} style={{ height: `${Math.round(b.alto * 100)}%` }} />)}</div>}
                <div className="crm-total-sub">{v?.sub ?? ''}</div>
              </>
            )
            return c.irA
              ? <button key={c.id} className="crm-total fc-cifra fc-cifra-boton" onClick={() => ir(c.irA!)}><div className="crm-total-texto">{cuerpo}</div></button>
              : <div key={c.id} className="crm-total fc-cifra"><div className="crm-total-texto">{cuerpo}</div></div>
          })}
        </section>

        {/* ── Avisos (los registra cada módulo; sin avisos no ocupa sitio) ── */}
        {avisos.length > 0 && (
          <div className="fc-avisos" ref={aviso}>
            {avisos.map(({ a, v }) => (
              <div key={a.id} className={`fc-aviso fc-aviso-${v!.tono}`} role="status">
                <AlertTriangle size={14} aria-hidden /><b>{v!.titulo}</b>{v!.texto && <span>{v!.texto}</span>}{v!.origen && <span className="fc-tenue">{v!.origen}</span>}
                {v!.botones?.map((b) => <button key={b.etiqueta} className="eq-boton eq-boton-chico fc-der" onClick={() => void b.hacer(ctx)}>{b.etiqueta}</button>)}
              </div>
            ))}
          </div>
        )}

        <div className="fc-cuerpo">
          <div className="fc-columna">
            {/* ── Índice fijo ── */}
            <nav className="fc-indice" aria-label="Secciones de la ficha">
              {secciones.map((s) => {
                const n = s.cuenta?.(ctx)
                return (
                  <button key={s.id} className="fc-indice-item" aria-current={activa === s.id ? 'true' : undefined} onClick={() => ir(s.id)}>
                    {s.titulo}{n ? <span className="eq-num">{n}</span> : null}
                  </button>
                )
              })}
            </nav>
            {/* ── Las secciones, una debajo de otra ── */}
            {secciones.map((s) => (
              <MarcoSeccion key={s.id} id={s.id} titulo={s.titulo} modulo={s.modulo} resumen={s.resumen?.(ctx)} acciones={s.acciones} ctx={ctx}>
                <Suspense fallback={<Esqueleto filas={4} etiqueta={`Cargando ${s.titulo.toLowerCase()}…`} />}>
                  <s.Componente ctx={ctx} />
                </Suspense>
              </MarcoSeccion>
            ))}
          </div>

          {/* ── Columna derecha ── */}
          <aside className="fc-lado">
            <section className="crm-tarjeta fc-panel" aria-label="Siguiente paso">
              <header className="fc-panel-cab"><b>Siguiente paso</b><span className="fc-tenue">{ctx.tareasAbiertas} {ctx.tareasAbiertas === 1 ? 'tarea abierta' : 'tareas abiertas'}</span></header>
              {abiertas.length === 0 && <p className="fc-tenue">Sin tareas abiertas de este cliente.</p>}
              <ul className="fc-lista">
                {abiertas.map((t) => (
                  <li key={t.id} className="fc-servicio">
                    <span className="fc-servicio-nombre">{t.titulo}</span>
                    {t.vence_at && <span className={`fc-tenue${t.vence_at < ahora.toISOString() ? ' fc-rojo' : ''}`}>vence {new Date(t.vence_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })}</span>}
                  </li>
                ))}
              </ul>
            </section>

            <section className="crm-tarjeta fc-panel" aria-label="Quién lo lleva">
              <header className="fc-panel-cab"><b>Quién lo lleva</b></header>
              {respQ.data
                ? <div className="crm-attrs"><div className="crm-attr"><span className="fc-et">Responsable</span><span>{respQ.data}</span> <span className="fc-origen fc-origen-bitrix">Bitrix24</span></div></div>
                : <p className="fc-tenue">Sin responsable visible. Los responsables por área llegan con la ficha completa.</p>}
            </section>

            <section className="crm-tarjeta fc-panel fc-bitrix" aria-label="En Bitrix24, solo lectura">
              <header className="fc-panel-cab"><RefreshCw size={15} aria-hidden /><b>En Bitrix24</b><Chip tono="turquesa">solo lectura</Chip>
                {clave.enlaceCrm && <a className="cl-enlace fc-der" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener">Abrir</a>}</header>
              {crm.length === 0 && <p className="fc-tenue">No tiene ninguna ficha en Bitrix24.</p>}
              <div className="crm-attrs">
                {crm.map((r) => (
                  <div key={r.tipo} className="crm-attr"><span className="fc-et">{r.etiqueta}</span><span>{r.cuantas}{r.borradas ? ` · ${r.borradas} borrada${r.borradas === 1 ? '' : 's'} allí` : ''}</span></div>
                ))}
              </div>
              <p className="fc-tenue">Sumied lee Bitrix24 cada 10 minutos y nunca escribe en él.</p>
            </section>
          </aside>
        </div>
      </div>
      </ProveedorAvisos>
    </MarcoCrm>
  )
}
