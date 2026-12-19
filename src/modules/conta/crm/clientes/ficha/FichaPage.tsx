// src/modules/conta/crm/clientes/ficha/FichaPage.tsx
//
// CRM27 · FICHA DE GESTORÍA, PR F1 (esqueleto). La ficha deja de ser un panel con trozos sueltos y pasa a ser UNA página con
// índice fijo, fiel a la maqueta v3 aprobada por Julio el 16/12: cabecera, banda de estado, 6 cifras, avisos, las secciones
// una debajo de otra y, a la derecha, siguiente paso, quién lo lleva y lo de Bitrix24.
// La ficha NO conoce a los módulos: cada uno registra su sección, sus cifras y sus avisos en secciones/registro.ts
// (los del núcleo, en secciones/fichaNucleo.ts). Antes (CRM23–CRM26): ficha 360 con línea de tiempo y panel «Más datos».
// En /conta/crm/clientes/:cliente (sin cambios).
import { Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, ChevronRight, Users } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { leerCobrosCliente, leerFicha360, leerFiscalCliente, leerResponsableBitrix } from '@/modules/conta/crm/clientes/ficha/api'
import { datosClave, lineaDeTiempo } from '@/modules/conta/crm/clientes/ficha/modelo'
import { clienteDesdeTexto, resumenCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { useNotaDeCargo } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import { PanelProximoCobro, PanelUltimaFactura } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/PanelNota'
import { Cabecera } from '@/modules/conta/crm/clientes/ficha/Cabecera'
import { BandaEstado } from '@/modules/conta/crm/clientes/ficha/BandaEstado'
import { comprobacionesBanda } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import { BandaSuspendido } from '@/modules/conta/crm/clientes/ficha/BandaSuspendido'
import { MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { MarcoSeccion, Esqueleto, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { LadoFicha } from '@/modules/conta/crm/clientes/ficha/LadoFicha'
import { Cifras } from '@/modules/conta/crm/clientes/ficha/Cifras'
import { ZonaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/ZonaAvisos'
import { avisosRegistrados, seccionesDe, todasLasSecciones, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useIndiceFicha } from '@/modules/conta/crm/clientes/ficha/indice/useIndiceFicha'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { IndiceFicha } from '@/modules/conta/crm/clientes/ficha/indice/IndiceFicha'
import { AtajosFicha } from '@/modules/conta/crm/clientes/ficha/indice/AtajosFicha'
import { useDisposicion } from '@/modules/conta/crm/clientes/ficha/disposicion/useDisposicion'
import { FranjaOcultas, PersonalizarFicha } from '@/modules/conta/crm/clientes/ficha/disposicion/PersonalizarFicha'
import { textoOcultas } from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'
import '@/modules/conta/crm/clientes/ficha/secciones/indice'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import './ficha.css'

export default function FichaClientePage() {
  const { accountId: cuenta, userId: yo, esAdmin } = useCuentaConta()
  const qc = useQueryClient()
  const { cliente = '' } = useParams()
  const q = useQuery({ queryKey: ['crm', cuenta, 'ficha360', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFicha360(cuenta!, cliente) })
  const cobrosQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-cobros', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerCobrosCliente(cuenta!, cliente) })
  const fiscalQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-fiscal', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFiscalCliente(cuenta!, cliente) })
  const respQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-responsable', cliente, q.data?.fuentes.length ?? 0], enabled: !!cuenta && !!q.data, staleTime: 300_000,
    queryFn: () => leerResponsableBitrix(cuenta!, q.data!.fuentes) })
  const paga = useLoQuePaga(cuenta ?? null, cliente)
  const nota = useNotaDeCargo(cuenta ?? null, cliente, hoyEnMadrid())
  const [panel, setPanel] = useState<'proximo_cobro' | 'ultima_factura' | null>(null)
  const cerrarPanel = useCallback(() => setPanel(null), [])
  const ahora = useMemo(() => new Date(), [])

  const d = q.data
  const recargar = async () => { await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha360', cliente] }) }
  const ctx: ContextoFicha | null = useMemo(() => {
    if (!d || !d.party || !cuenta) return null
    const abiertas = d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada')
    const ultimo = lineaDeTiempo(d.actividad, d.registros, d.notas).find((m) => m.clase === 'conversacion' || m.nota?.tipo === 'llamada')?.at ?? null
    return {
      cuenta, partyId: cliente, yo: yo ?? null, nombre: d.party.name?.trim() || 'Sin nombre', datos: d, fiscal: fiscalQ.data ?? null,
      cobros: cobrosQ.data ?? null, resumen: cobrosQ.data ? resumenCobros(cobrosQ.data) : null, paga, nota, tareasAbiertas: abiertas.length,
      ultimoContacto: ultimo, ahora, recargar, qc,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, cuenta, cliente, yo, fiscalQ.data, cobrosQ.data, paga, nota, ahora])

  // FD16 · Las que aplican a este cliente, ordenadas según el despacho y su tipo (sociedad, autónomo…); ocultas y plegadas.
  const aplican = useMemo(() => (ctx ? seccionesDe(ctx) : []), [ctx])
  const disp = useDisposicion({ cuenta: cuenta ?? null, partyId: cliente, yo: yo ?? null, secciones: aplican })
  const secciones = disp.ordenadas
  const [cajon, setCajon] = useState(false)
  const cerrarCajon = useCallback(() => setCajon(false), [])
  const aviso = useRef<HTMLDivElement | null>(null)

  // FD4 · índice, «Ver como», sigue la lectura y `?s=`: todo en un gancho (indice/useIndiceFicha.ts).
  const equipoQ = useEquipo(cuenta)
  const yoEquipo = yo ? equipoQ.persona(yo) : null
  const { area, cuerpo, pestanas, activa, ir, cambiarArea, ids: idsIndice, ocultasSinMostrar, mostrarOcultas } = useIndiceFicha({ cuenta: cuenta ?? null, yo: yo ?? null, secciones, ctx, departamento: yoEquipo?.departamento, cargo: yoEquipo?.cargo, ocultas: disp.ocultas, alLlegar: disp.desplegar })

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

  const clave = datosClave(d.party, d.fuentes)
  const e = d.estado
    const desde = clienteDesdeTexto(ctx.resumen?.clienteDesde ?? null, hoyEnMadrid())
  const avisos = avisosRegistrados().map((a) => ({ a, v: a.leer(ctx) })).filter((x) => !!x.v)

  return (
    <MarcoCrm actual="clientes">
      <ProveedorAvisos>
      <div className="fc">
        <nav className="fc-migas" aria-label="Dónde estás">{volver}<ChevronRight size={13} aria-hidden /><span>{ctx.nombre}</span></nav>

        <Cabecera ctx={ctx} clave={clave} desde={desde} responsable={respQ.data ?? null} ir={ir}
          alPersonalizar={esAdmin ? () => setCajon(true) : undefined} marcas={{ soloRenta: !!e?.solo_renta, porque: e?.solo_renta_porque ?? null, archivado: !!d.party.archived_at }} />

        <BandaSuspendido cuenta={cuenta!} partyId={cliente} />

        {/* ── Banda de estado ── */}
        <BandaEstado e={e ?? null} ahora={ahora}
          comprobaciones={comprobacionesBanda({ activas: ctx.resumen ? ctx.resumen.activas : null, devueltos: paga.data ? paga.data.fila.devueltos.length : null, responsable: respQ.data ?? null })} />

        {/* ── Las 6 cifras ── */}
        <Cifras ctx={ctx} ir={ir} abrir={setPanel} />
        {panel === 'proximo_cobro' && <PanelProximoCobro ctx={ctx} alCerrar={cerrarPanel} ir={ir} />}
        {panel === 'ultima_factura' && <PanelUltimaFactura ctx={ctx} alCerrar={cerrarPanel} ir={ir} />}

        {/* ── Avisos (FD9: los de serie, con descarte y huella; arriba, los que registra cada módulo). Sin avisos no ocupa sitio ── */}
        <div ref={aviso}>
          <ZonaAvisos cuenta={ctx.cuenta} partyId={ctx.partyId} ir={ir} otros={avisos.length > 0 ? (
            <div className="fc-avisos">
              {avisos.map(({ a, v }) => (
                <div key={a.id} className={`fc-aviso fc-aviso-${v!.tono}`} role="status">
                  <AlertTriangle size={14} aria-hidden /><b>{v!.titulo}</b>{v!.texto && <span>{v!.texto}</span>}{v!.origen && <span className="fc-tenue">{v!.origen}</span>}
                  {v!.botones?.map((b) => <button key={b.etiqueta} className="eq-boton eq-boton-chico fc-der" onClick={() => void b.hacer(ctx)}>{b.etiqueta}</button>)}
                </div>
              ))}
            </div>
          ) : undefined} />
        </div>

        <IndiceFicha pestanas={pestanas} activa={activa} area={area} alIr={ir} alCambiarArea={cambiarArea} />
        <AtajosFicha ids={idsIndice} nif={clave.nif} alIr={ir} />
        {ocultasSinMostrar.length > 0 && <FranjaOcultas texto={textoOcultas(ocultasSinMostrar.map((s) => s.titulo), disp.tipo)} alMostrar={mostrarOcultas} alPersonalizar={esAdmin ? () => setCajon(true) : undefined} />}
        {disp.error && <p className="eq-error" role="alert">{disp.error} Se ven todas las secciones.</p>}

        <div className="fc-cuerpo">
          <div className="fc-columna">
            {/* ── Las secciones, una debajo de otra ── */}
            {cuerpo.map((s) => (
              <MarcoSeccion key={s.id} id={s.id} titulo={s.titulo} modulo={s.modulo} resumen={s.resumen?.(ctx)} acciones={s.acciones} ctx={ctx}
                plegada={disp.plegada(s.id)} alPlegar={() => disp.alternar(s.id)}>
                <Suspense fallback={<Esqueleto filas={4} etiqueta={`Cargando ${s.titulo.toLowerCase()}…`} />}>
                  <s.Componente ctx={ctx} />
                </Suspense>
              </MarcoSeccion>
            ))}
          </div>

          {/* ── Columna derecha (FD6) ── */}
          <LadoFicha ctx={ctx} enlaceCrm={clave.enlaceCrm ?? null} ir={ir} />
        </div>
      </div>
      {cajon && <PersonalizarFicha cuenta={cuenta!} todas={todasLasSecciones()} filas={disp.filas} tipoDeEstaFicha={disp.tipo} puedeCambiar={esAdmin} alCerrar={cerrarCajon} />}
      </ProveedorAvisos>
    </MarcoCrm>
  )
}
