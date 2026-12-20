// src/modules/conta/crm/clientes/ficha/FichaPage.tsx
//
// Ficha v4 · C v4.2, PR 1 (esqueleto), sobre la maqueta aprobada por Julio el 19/12 (docs/conta/crm/ficha_v4_diseno.md, rama
// crm/ficha-v4-maqueta). Tres columnas:
//   · izquierda: la cabecera (nombre, NIF con copiar, estado único, equipo, las cuatro cifras y los accesos), las personas de
//     contacto y los datos con copiar en un clic;
//   · centro: la barra fija (↑ ↓ N de M con J/K, Ctrl K, «Ver como», Personalizar) y las pestañas de hoy recolocadas:
//     Actividad (con «Necesita atención» arriba), Obligaciones, Cobros (solo lectura), Trámites, Documentos y «Más»;
//   · derecha: Siguiente paso, el Resumen plegado y Contratado desglosado. Por debajo de 1440 px es un panel lateral que abre
//     «Tareas (N)» y cierra Esc. En móvil, una columna: cabecera compacta y, en la primera pantalla, «Necesita atención».
// Arriba de todo, si está suspendido, la banda de SUS1 (solo se muestra: la lógica nueva va en el PR 2).
// La ficha sigue sin conocer a los módulos: cada uno registra su sección, sus cifras y sus avisos (secciones/registro.ts), y
// la pestaña de cada sección sale de v4/modeloV4.ts. FD16 (Personalizar) ordena, oculta y pliega dentro de cada pestaña.
// En /conta/crm/clientes/:cliente (sin cambios).
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Ban, Users, X } from 'lucide-react'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { leerCobrosCliente, leerFichaResto, leerFiscalCliente, leerResponsableBitrix, unirFicha } from '@/modules/conta/crm/clientes/ficha/api'
import { datosClave, haceCuanto, lineaDeTiempo } from '@/modules/conta/crm/clientes/ficha/modelo'
import { clienteDesdeTexto, resumenCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { useNotaDeCargo } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import { PanelProximoCobro, PanelUltimaFactura } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/PanelNota'
import { Cabecera, type CifraCabecera } from '@/modules/conta/crm/clientes/ficha/Cabecera'
import { BandaEstado } from '@/modules/conta/crm/clientes/ficha/BandaEstado'
import { comprobacionesBanda, formaJuridica } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import { BandaSuspendido } from '@/modules/conta/crm/clientes/ficha/BandaSuspendido'
import { MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { MarcoSeccion, Esqueleto, ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { LadoFicha, LadoMas } from '@/modules/conta/crm/clientes/ficha/LadoFicha'
import { avisosRegistrados, cifrasRegistradas, seccionesDe, todasLasSecciones, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useIndiceFicha } from '@/modules/conta/crm/clientes/ficha/indice/useIndiceFicha'
import { useAtajosFicha } from '@/modules/conta/crm/clientes/ficha/indice/useAtajosFicha'
import { AtajosFicha } from '@/modules/conta/crm/clientes/ficha/indice/AtajosFicha'
import { useDisposicion } from '@/modules/conta/crm/clientes/ficha/disposicion/useDisposicion'
import { FranjaOcultas, PersonalizarFicha } from '@/modules/conta/crm/clientes/ficha/disposicion/PersonalizarFicha'
import { textoOcultas } from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'
import { leerVencimientos } from '@/modules/conta/crm/clientes/ficha/apiObligaciones'
import { etiquetaPeriodo, resumir } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { leerRelaciones } from '@/modules/conta/crm/clientes/relaciones/api'
import { relacionesDeFicha } from '@/modules/conta/crm/clientes/relaciones/modelo'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import { fraseBanda } from '@/modules/conta/crm/suspension/modelo'
import {
  EXTRAS_DE_MAS, PESTANAS, correoDe, papelesPorNombre, telefonoDe, contactoCorto, datosDeLado, debeEnRojo, diaCortoDe, estadoUnico, esPestana, pestanaDe, pestanaTenue, personasDeContacto,
  seccionesPorPestana, type IdPestana,
} from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { claveFicha360, claveFichaResto, claveFichaCobros, claveFichaFiscal, claveVencimientos, DIAS_PLAZO, leerFichaBaseSembrada } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { datosFiscalesLado, personasDeOtrasFuentes, useDatosReales } from '@/modules/conta/crm/clientes/ficha/v4/datosReales'
import { desdeReal, eurV4 } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { useTramitesFicha } from '@/modules/conta/crm/clientes/ficha/useTramitesFicha'
import { useMomentosActividad } from '@/modules/conta/crm/clientes/ficha/v4/useMomentosActividad'
import { useVecinos } from '@/modules/conta/crm/clientes/ficha/v4/useVecinos'
import { BarraFicha } from '@/modules/conta/crm/clientes/ficha/v4/BarraFicha'
import { PestanasFicha } from '@/modules/conta/crm/clientes/ficha/v4/PestanasFicha'
import { AtencionFicha } from '@/modules/conta/crm/clientes/ficha/v4/AtencionFicha'
import { abrirEscritor } from '@/modules/conta/crm/clientes/ficha/escritor'
import { useAtencion } from '@/modules/conta/crm/clientes/ficha/v4/useAtencion'
import { diasDeLaDeuda, tramiteParado } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'
import { DatosLado, PersonasContacto } from '@/modules/conta/crm/clientes/ficha/v4/ContactosFicha'
import '@/modules/conta/crm/clientes/ficha/secciones/indice'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import './ficha.css'
import './v4/fichaV4.css'

export default function FichaClientePage() {
  const { accountId: cuenta, userId: yo, esAdmin } = useCuentaConta()
  const qc = useQueryClient()
  const { cliente = '' } = useParams()
  // Ficha v4 · En dos tiempos: lo de la primera pantalla en un solo viaje (base) y, sin bloquear el pintado, la actividad de sus
  // fichas de embudo (resto). La medida de apertura (requisito 1) cuenta la base; «actividad completa» se mide aparte.
  const q = useQuery({ queryKey: claveFicha360(cuenta ?? '', cliente), enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFichaBaseSembrada(qc, cuenta!, cliente) })
  const restoQ = useQuery({ queryKey: claveFichaResto(cuenta ?? '', cliente), enabled: !!cuenta && !!q.data?.party, staleTime: 60_000,
    queryFn: () => leerFichaResto(cuenta!, cliente, q.data!) })
  const cobrosQ = useQuery({ queryKey: claveFichaCobros(cuenta ?? '', cliente), enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerCobrosCliente(cuenta!, cliente) })
  const fiscalQ = useQuery({ queryKey: claveFichaFiscal(cuenta ?? '', cliente), enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFiscalCliente(cuenta!, cliente) })
  const venceQ = useQuery({ queryKey: claveVencimientos(cuenta ?? '', cliente), enabled: !!cuenta && !!cliente && !!q.data, staleTime: 60_000, queryFn: () => leerVencimientos(cuenta!, cliente, DIAS_PLAZO) })
  const respQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-responsable', cliente, q.data?.fuentes.length ?? 0], enabled: !!cuenta && !!q.data, staleTime: 300_000,
    queryFn: () => leerResponsableBitrix(cuenta!, q.data!.fuentes) })
  const paga = useLoQuePaga(cuenta ?? null, cliente)
  const nota = useNotaDeCargo(cuenta ?? null, cliente, hoyEnMadrid())
  const susp = useSuspendidos(cuenta)
  // Datos reales (19/12) · Lo que la ficha no leía: facturas de DiezREC por NIF, la primera factura, IVA, retención, forma de
  // cobro, certificado y contactos de otras fuentes (v4/datosReales.ts). useCobrosFicha comparte la lectura con Cobros.
  const extraQ = useCobrosFicha(cuenta ?? null, cliente, hoyEnMadrid())
  const realesQ = useDatosReales(cuenta ?? null, cliente, q.data?.party?.tax_id ?? null, !!q.data?.party)
  // El papel de cada persona de contacto, de sus relaciones (la misma lectura que «Personas y empresas»: se comparte).
  const relQ = useQuery({ queryKey: ['crm', cuenta, 'relaciones', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerRelaciones(cuenta!, cliente) })
  const papeles = useMemo(() => (relQ.data ? papelesPorNombre(relacionesDeFicha(cliente, relQ.data.filas, relQ.data.nombres)) : new Map<string, string>()), [relQ.data, cliente])
  const suspensiones = susp.indice.porCliente.get(cliente) ?? []
  const [panelNota, setPanelNota] = useState<'proximo_cobro' | 'ultima_factura' | null>(null)
  const cerrarPanelNota = useCallback(() => setPanelNota(null), [])
  const ahora = useMemo(() => new Date(), [])

  const d = useMemo(() => (q.data ? unirFicha(q.data, restoQ.data ?? null) : undefined), [q.data, restoQ.data])
  const recargar = async () => { await qc.invalidateQueries({ queryKey: claveFicha360(cuenta ?? '', cliente) }) }
  // 20/12 (regla 30) · Los trámites con sus pasos y su MOVED_TIME, una sola vez para la atención, el resumen y Trámites.
  const tramitesF = useTramitesFicha(cuenta ?? null, d?.registros ?? null, ahora)
  // La forma de cobro de la columna («Domiciliación»), bajo cada factura de la actividad: la misma lectura (datosFiscalesLado).
  const formaCobro = useMemo(() => datosFiscalesLado(realesQ.data ?? null, extraQ.data?.fiscalCegid ?? null, hoyEnMadrid(ahora)).formaCobro?.valor ?? null, [realesQ.data, extraQ.data, ahora])
  const momentosAct = useMomentosActividad({ cuenta: cuenta ?? '', partyId: cliente, datos: d ?? null, notasCargo: nota.data?.notas ?? null, ahora, formaCobro })
  const ctx: ContextoFicha | null = useMemo(() => {
    if (!d || !d.party || !cuenta) return null
    const abiertas = d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada')
    const ultimo = lineaDeTiempo(d.actividad, d.registros, d.notas).find((m) => m.clase === 'conversacion' || m.nota?.tipo === 'llamada')?.at ?? null
    return {
      cuenta, partyId: cliente, yo: yo ?? null, nombre: d.party.name?.trim() || 'Sin nombre', datos: d, fiscal: fiscalQ.data ?? null,
      cobros: cobrosQ.data ?? null, resumen: cobrosQ.data ? resumenCobros(cobrosQ.data) : null, paga, nota, tareasAbiertas: abiertas.length,
      ultimoContacto: ultimo, ahora, recargar, qc, actividadCargando: !restoQ.data && !restoQ.isError, tramites: tramitesF, momentos: momentosAct,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, cuenta, cliente, yo, fiscalQ.data, cobrosQ.data, paga, nota, ahora, restoQ.data, restoQ.isError, tramitesF, momentosAct])

  // FD16 · Las que aplican a este cliente, ordenadas según el despacho y su tipo (sociedad, autónomo…); ocultas y plegadas.
  const aplican = useMemo(() => (ctx ? seccionesDe(ctx) : []), [ctx])
  const disp = useDisposicion({ cuenta: cuenta ?? null, partyId: cliente, yo: yo ?? null, secciones: aplican })
  const secciones = disp.ordenadas
  const [cajon, setCajon] = useState(false)
  const cerrarCajon = useCallback(() => setCajon(false), [])

  // FD4 · «Ver como» (recordado por persona), las secciones que se pintan y `?s=` (indice/useIndiceFicha.ts).
  const indice = useIndiceFicha({ cuenta: cuenta ?? null, yo: yo ?? null, secciones, ctx, ocultas: disp.ocultas, alLlegar: disp.desplegar })
  const { area, cuerpo, cambiarArea, ids: idsIndice, ocultasSinMostrar, mostrarOcultas } = indice

  const [panel, setPanel] = useState(false)
  // ── Pestañas: la de `?s=` al abrir (avisos, cifras y bandeja enlazan así); si no, Actividad ──
  const [params, setParams] = useSearchParams()
  const [pestana, setPestana] = useState<IdPestana>(() => {
    const s = params.get('s')
    const p = params.get('p')
    return s ? ((EXTRAS_DE_MAS as readonly string[]).includes(s) ? 'mas' : pestanaDe(s)) : esPestana(p) ? p : 'actividad'
  })
  const irIndice = indice.ir
  // La pestaña va en la URL (`?p=`): sobrevive a recargar y se puede enlazar.
  const elegir = useCallback((id: IdPestana) => {
    setPestana(id)
    setParams((p) => { const n = new URLSearchParams(p); n.set('p', id); n.delete('s'); return n }, { replace: true })
  }, [setParams])
  const ir = (id: string) => {
    if (id === 'siguiente') { setPanel(true); window.setTimeout(() => document.getElementById('fc-sec-siguiente')?.scrollIntoView({ block: 'nearest' }), 0); return }
    const extra = (EXTRAS_DE_MAS as readonly string[]).includes(id)
    setPestana(extra ? 'mas' : pestanaDe(id))
    window.setTimeout(() => {
      if (extra) { const el = document.getElementById(id === 'responsables' ? 'fc-responsables' : 'fc-bitrix'); el?.scrollIntoView({ block: 'start' }); el?.focus({ preventScroll: true }) }
      else irIndice(id)
    }, 0)
  }

  // ── La derecha como panel lateral (< 1440 px): «Tareas (N)» lo abre y Esc lo cierra ──
  // El panel se pega bajo lo que haya encima de la app (la franja de staging o nada): mide dónde empieza el CRM.
  useEffect(() => {
    if (!panel) return
    const arriba = Math.max(0, Math.round(document.querySelector('.crm-principal')?.getBoundingClientRect().top ?? 0))
    document.querySelector<HTMLElement>('.f4')?.style.setProperty('--f4-panel-arriba', `${arriba}px`)
  }, [panel])
  useEffect(() => {
    if (!panel) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) { e.preventDefault(); setPanel(false) } }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [panel])

  // ── J/K: el anterior y el siguiente de la lista de la que se viene, con los vecinos precargados ──
  const vec = useVecinos(cuenta, cliente)
  // Ficha v4 · PR 2 · El escritor está plegado en una línea: N lo abre en Nota y T en Tarea (y «Nuevo» de la cabecera).
  const escribir = useCallback((modo: 'nota' | 'tarea' = 'nota') => {
    setPestana('actividad')
    window.setTimeout(() => { irIndice('actividad'); abrirEscritor(modo) }, 60)
  }, [irIndice])
  const { anterior, siguiente } = vec
  const atajos = (t: string) => {
    if (t === 'j') { siguiente(); return true }
    if (t === 'k') { anterior(); return true }
    if (t === 't') { escribir('tarea'); return true }
    return false
  }
  useAtajosFicha(atajos)

  // Requisito de la obra 1: la ficha abre en menos de 300 ms. Se marca cuando ya están pintadas la cabecera, «Necesita
  // atención» y la primera pantalla de Actividad (la e2e lee la medida «ficha-abierta», desde el clic en la lista o J/K).
  const avisosModulos = ctx ? avisosRegistrados().map((a) => ({ a, v: a.leer(ctx) })).filter((x) => !!x.v) : []
  // Ficha v4 · PR 2 · «Necesita atención» con la regla (a): plazos legales, deuda vencida, FD9 y lo pospuesto.
  const hoy = hoyEnMadrid(ahora)
  const devueltosFechas = useMemo(() => (paga.data?.fila.devueltos ?? []).map((x) => x.fecha), [paga.data])
  const pospuestos = useMemo(() => q.data?.extra?.pospuestos ?? [], [q.data])
  // El teléfono de «Llamar» en el aviso de deuda: el mismo que el de «Datos» y los accesos (telefonoDe, regla 30).
  const telefonoAviso = useMemo(() => (q.data?.party ? telefonoDe(fiscalQ.data ?? null, datosClave(q.data.party, q.data.fuentes)) : null), [q.data, fiscalQ.data])
  // Datos reales (19/12) · Los trámites abiertos entran en «Necesita atención» (espera vencida, o de aviso) y en «Sugeridas».
  // Un trámite con una tarea abierta ya es trabajo en marcha: sale de «Necesita atención» (regla (a): nunca en los dos sitios).
  // V1 · Los días que lleva parado un trámite importado, con la vara de Hoy (MOVED_TIME de Bitrix24, si no paso_desde), y
  // los pasos de su embudo: con su dias_max cuenta el «Plazo vencido» (20/12, antes se leía sin pasos y nunca contaba).
  const tramitesAbiertos = useMemo(() => {
    if (!d) return []
    const conTarea = new Set(d.tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada' && t.registro_id).map((t) => t.registro_id))
    return tramitesF.lista.filter((t) => t.estado === 'abierto' && !conTarea.has(t.id))
  }, [d, tramitesF.lista])
  // Opción b (20/12) · Los que van al día: al pie de la atención y a Sugeridas. Los parados están en «Necesita atención» y no
  // pasan a Sugeridas (si no, se llevaban sus tres plazas antes de quitar los repetidos).
  const tramitesAlDia = useMemo(() => tramitesAbiertos.filter((t) => !tramiteParado(t)), [tramitesAbiertos])
  const at = useAtencion({
    cuenta: cuenta ?? '', partyId: cliente, listo: !!q.data, vencimientos: venceQ.data ?? null, pospuestos,
    debeCent: paga.data?.fila.debeCent ?? null, diasDeuda: diasDeLaDeuda(devueltosFechas, hoy), devueltos: paga.data ? paga.data.fila.devueltos.length : null,
    suspendido: suspensiones.length > 0, telefono: telefonoAviso, tramites: tramitesAbiertos,
  })
  const nModulos = avisosModulos.length
  const rojosModulos = avisosModulos.filter((x) => x.v!.tono === 'rojo').length
  const cuentaAvisos = useMemo(() => (at.atencion ? { total: at.atencion.total + nModulos, urgentes: at.atencion.urgentes + rojosModulos }
    : at.error ? { total: nModulos, urgentes: 0 } : null), [at.atencion, at.error, nModulos, rojosModulos])
  const avisosVivos = useMemo(() => new Set(at.atencion ? [...at.atencion.arriba, ...at.atencion.mas].flatMap((x) => [x.avisoId, x.llave]) : []), [at.atencion])
  const medida = useRef<string | null>(null)
  const inicio = useRef<string | null>(null)
  // Y «ficha-completa»: hasta que llega también la actividad de sus fichas de embudo (el resto, que no bloquea el pintado).
  useEffect(() => {
    if (!restoQ.data || !inicio.current || medida.current !== cliente) return
    const n = inicio.current
    const raf = requestAnimationFrame(() => { try { performance.measure('ficha-completa', n); performance.clearMarks(n) } catch { /* sin medida */ } inicio.current = null })
    return () => cancelAnimationFrame(raf)
  }, [restoQ.data, cliente])
  useEffect(() => {
    if (!ctx || !cuentaAvisos || medida.current === cliente) return
    let n = 0
    let raf = 0
    const mirar = () => {
      if (document.querySelector('#fc-sec-actividad [aria-label="Qué ver en la línea de tiempo"]') || pestana !== 'actividad') {
        medida.current = cliente
        const ini = performance.getEntriesByName('ficha-jk').at(-1) ?? performance.getEntriesByName('ficha-clic').at(-1)
        if (ini) {
          try {
            performance.measure('ficha-abierta', ini.name)
            // Si el resto ya estaba (precargado), la ficha ya está completa.
            if (restoQ.data) { performance.measure('ficha-completa', ini.name); performance.clearMarks(ini.name) } else inicio.current = ini.name
          } catch { /* sin medida */ }
        }
        return
      }
      if (++n < 600) raf = requestAnimationFrame(mirar)
    }
    raf = requestAnimationFrame(mirar)
    return () => cancelAnimationFrame(raf)
  }, [ctx, cuentaAvisos, cliente, pestana, restoQ.data])

  // La banda del suspendido es fija arriba: la barra, las pestañas y la derecha se pegan debajo de ella (--f4-arriba).
  const banda = useRef<{ obs: ResizeObserver | null; raiz: HTMLElement | null }>({ obs: null, raiz: null })
  const medirBanda = useCallback((el: HTMLDivElement | null) => {
    banda.current.obs?.disconnect(); banda.current.obs = null
    banda.current.raiz?.style.removeProperty('--f4-arriba')
    const raiz = el?.closest<HTMLElement>('.f4') ?? null
    banda.current.raiz = raiz
    if (!el || !raiz || typeof ResizeObserver === 'undefined') return
    const poner = () => raiz.style.setProperty('--f4-arriba', window.matchMedia('(max-width: 900px)').matches ? '0px' : `${el.offsetHeight}px`)
    banda.current.obs = new ResizeObserver(poner); banda.current.obs.observe(el); poner()
  }, [])

  // Ficha v4 · PR 2 · Cabecera mínima al bajar: cuando el nombre sale de la vista, avatar, nombre y estado se quedan encima
  // de las pestañas (en ordenador y en móvil: la columna izquierda se desplaza con la página).
  const [bajado, setBajado] = useState(false)
  const hayFicha = !!ctx
  useEffect(() => {
    const el = document.querySelector('.f4 .f4-nombre')
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(([e]) => setBajado(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 })
    obs.observe(el)
    return () => obs.disconnect()
  }, [hayFicha, cliente])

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
  // Datos reales (19/12) · Las de Bitrix24 y, detrás, las de GoCardless y DiezREC (con su fuente en el papel).
  const deBitrix = personasDeContacto(d.fuentes, papeles)
  const personas = [...deBitrix, ...personasDeOtrasFuentes(realesQ.data ?? null, deBitrix, ctx.nombre)]
  const e = d.estado
  // «Cliente desde»: la primera factura (DiezREC o Sumied) o la suscripción más antigua, la que sea antes. La de GoCardless sola
  // daba la fecha de la importación («nov 2026 (1 mes)») a clientes de años.
  const desde = clienteDesdeTexto(desdeReal(ctx.resumen?.clienteDesde ?? null, extraQ.data?.primeraFactura ?? null), hoyEnMadrid())
  const fiscales = datosFiscalesLado(realesQ.data ?? null, extraQ.data?.fiscalCegid ?? null, hoyEnMadrid())
  const estado = estadoUnico({ suspendido: suspensiones.length > 0, archivado: !!d.party.archived_at, estado: e?.estado, urgentes: cuentaAvisos?.urgentes ?? null, pendientes: cuentaAvisos?.total ?? null })

  // ── Las cuatro cifras de la cabecera, con el detalle en el tooltip ──
  const cifra = (id: string) => cifrasRegistradas().find((c) => c.id === id)?.leer(ctx) ?? null
  const cProx = cifra('proximo_cobro'), cDebe = cifra('debe')
  const debeCent = paga.data?.fila.debeCent ?? null
  const plazos = venceQ.data ? resumir(venceQ.data) : null
  const sig = plazos?.siguiente ?? null
  const contacto = contactoCorto(haceCuanto(ctx.ultimoContacto, ahora))
  // «—» es «no se sabe» (sin dato o sin leer); «0 €» y «Ninguno», lo comprobado. Con suspensión, «Debe» sale de la misma
  // fuente que la banda (la deuda de la suspensión), para que nunca se contradigan.
  const contratado = contratadoDeCtx(ctx)
  const deudaSusp = suspensiones.length ? suspensiones.reduce((t, x) => t + Math.max(0, x.deuda_cent), 0) : null
  const debeVisto = deudaSusp ?? debeCent
  // Leído sin error: si no hay deuda, está comprobado que no debe nada.
  const debeComprobado = !paga.isLoading && !paga.isError
  const vencidas = plazos?.atrasadas ?? 0
  const cifras: CifraCabecera[] = [
    // Datos reales (19/12) · «Al mes» y el total de Contratado salen de la MISMA lectura (v4/contratadoFicha.ts, regla 30):
    // la última nota de cargo y, sin ella, la suma de sus cuotas («según contrato»).
    { id: 'almes', etiqueta: 'Al mes', valor: !contratado ? '…' : contratado.alMesCent != null ? eurV4(contratado.alMesCent) : '—',
      tip: [contratado?.deDonde ?? (contratado ? 'Sin nota de cargo ni cuotas' : 'Cargando lo contratado'), contratado?.otraFuente, cProx ? `Próximo cobro: ${cProx.valor}${cProx.sub ? ` (${cProx.sub})` : ''}` : null].filter(Boolean).join(' · '),
      // V5 · Si la cifra sale de las cuotas, el clic lleva a Contratado (de donde sale), no a «última factura».
      vacia: !!contratado && contratado.alMesCent == null, alPulsar: () => (contratado?.origen === 'cuotas' ? ir('contratado') : setPanelNota('ultima_factura')) },
    // D1 · Comprobado y sin deuda: «0 €», no «—» («—» es solo «no se sabe»).
    { id: 'debe', etiqueta: 'Debe', valor: debeVisto === null ? (paga.isLoading && deudaSusp === null ? '…' : debeComprobado ? '0 €' : '—') : eurV4(debeVisto), rojo: debeEnRojo(debeVisto),
      tip: deudaSusp !== null ? 'Lo que debe según su suspensión por impago (la banda de arriba)'
        : debeCent === null ? (debeComprobado ? 'Comprobado: no tiene recibos vencidos con el despacho' : 'No se sabe: no se han podido leer sus cobros') : cDebe?.sub || 'Lo vencido y sin cobrar',
      vacia: debeVisto === null && !debeComprobado, alPulsar: () => ir('cobros') },
    // PR 2 · Una línea corta por cifra; lo secundario («1 vencido», «según contrato»), en el tooltip. El rojo, solo para la
    // cifra de vencidos: la fecha del próximo plazo va en su color (en rojo parecería vencida).
    // Sin próximo plazo y con algo vencido, la casilla pasa a «Vencidos · 2» (en rojo): «2 vencidos» no cabe en una línea.
    { id: 'plazo', etiqueta: !sig && vencidas && !venceQ.isLoading && !venceQ.isError ? (vencidas === 1 ? 'Vencido' : 'Vencidos') : 'Plazo',
      valor: venceQ.isLoading ? '…' : venceQ.isError ? '—' : sig ? diaCortoDe(sig.presentacion) ?? '—' : vencidas ? String(vencidas) : 'Sin plazo',
      rojo: !sig && vencidas > 0,
      tip: [sig ? `${sig.form_code} ${etiquetaPeriodo(sig.cadence, sig.periodo, sig.ejercicio)}: vence el ${diaCortoDe(sig.presentacion)} (calendario de Obligaciones)` : venceQ.isError ? 'No se ha podido leer el calendario' : `Nada vence en ${DIAS_PLAZO} días`,
        vencidas ? `${vencidas} fuera de plazo y sin presentar` : null].filter(Boolean).join(' · '),
      vacia: !sig && !vencidas, alPulsar: () => ir('obligaciones') },
    { id: 'contacto', etiqueta: 'Contacto', valor: contacto ?? 'Nunca', tip: contacto ? 'Último correo, WhatsApp o llamada' : 'Sin correos, WhatsApp ni llamadas apuntados', vacia: !contacto, alPulsar: () => ir('actividad') },
  ]

  const porPestana = seccionesPorPestana(cuerpo)
  const enMas = [...porPestana.mas.map((s) => s.titulo), 'Quién lo lleva', 'Bitrix24']
  const pintadas = PESTANAS.map((p) => {
    const todas = secciones.filter((s) => pestanaDe(s.id) === p.id)
    const numero = todas.reduce<number | null>((t, s) => { const n = s.cuenta?.(ctx) ?? null; return n === null ? t : (t ?? 0) + n }, null)
    return { id: p.id, titulo: p.titulo, numero: p.id === 'mas' ? null : numero, tenue: pestanaTenue(todas, area) }
  })
  const deLaPestana = porPestana[pestana]
  // La de otra área que se pulsa se ve (regla 7): si la pestaña no tiene ninguna de las que se pintan, se muestran las suyas.
  const ocultasDeLaPestana = secciones.filter((s) => pestanaDe(s.id) === pestana && !deLaPestana.includes(s))

  const otros = avisosModulos.length > 0 ? (
    <div className="fc-avisos">
      {avisosModulos.map(({ a, v }) => (
        <div key={a.id} className={`fc-aviso fc-aviso-${v!.tono}`} role="status">
          <AlertTriangle size={14} aria-hidden /><b>{v!.titulo}</b>{v!.texto && <span>{v!.texto}</span>}{v!.origen && <span className="fc-tenue">{v!.origen}</span>}
          {v!.botones?.map((b) => <button key={b.etiqueta} className="eq-boton eq-boton-chico fc-der" onClick={() => void b.hacer(ctx)}>{b.etiqueta}</button>)}
        </div>
      ))}
    </div>
  ) : undefined

  const pintaSeccion = (s: typeof cuerpo[number], sola: boolean) => (
    <MarcoSeccion key={s.id} id={s.id} titulo={s.titulo} modulo={s.modulo} resumen={s.resumen?.(ctx)} acciones={s.acciones} ctx={ctx}
      plegada={disp.plegada(s.id)} alPlegar={() => disp.alternar(s.id)} sinBarra={sola}>
      <Suspense fallback={<Esqueleto filas={4} etiqueta={`Cargando ${s.titulo.toLowerCase()}…`} />}>
        <s.Componente ctx={ctx} />
      </Suspense>
    </MarcoSeccion>
  )
  const tareas = ctx.tareasAbiertas
  const detalleEstado = suspensiones.length
    ? <div className="f4-estado-detalle">{suspensiones.map((s) => <p key={s.id}>{fraseBanda(s)}</p>)}<p className="fc-tenue">Se levanta sola al pagar todo lo vencido. Contestarle no pide motivo.</p></div>
    : <BandaEstado e={e ?? null} ahora={ahora}
        comprobaciones={comprobacionesBanda({ activas: ctx.resumen ? ctx.resumen.activas : null, devueltos: paga.data ? paga.data.fila.devueltos.length : null, responsable: respQ.data ?? null })} />

  return (
    <MarcoCrm actual="clientes">
      <ProveedorAvisos>
      <div className="f4" data-panel={panel ? 'abierto' : 'cerrado'} data-suspendido={suspensiones.length ? 'si' : undefined} data-bajado={bajado ? 'si' : undefined}>
        {suspensiones.length > 0 && <div className="f4-banda" ref={medirBanda}><BandaSuspendido cuenta={cuenta!} partyId={cliente} ficha /></div>}

        <aside className="f4-izq" aria-label="El cliente">
          <nav className="f4-migas" aria-label="Dónde estás">{volver}</nav>
          <Cabecera ctx={ctx} personas={personas} clave={clave} desde={desde} responsable={respQ.data ?? null} ir={ir} estado={estado} detalleEstado={detalleEstado} cifras={cifras}
            alEscribir={() => escribir('nota')} alPersonalizar={esAdmin ? () => setCajon(true) : undefined}
            marcas={{ soloRenta: !!e?.solo_renta, porque: e?.solo_renta_porque ?? null, archivado: !!d.party.archived_at }} />
          <div className="f4-izq-resto">
            <PersonasContacto personas={personas} ir={ir} />
            <DatosLado ir={ir} datos={datosDeLado({
              razon: ctx.fiscal?.legal_name ?? d.party.name, nif: clave.nif, forma: formaJuridica(ctx.fiscal?.entity_kind),
              calle: ctx.fiscal?.fiscal_street ?? null, cp: ctx.fiscal?.fiscal_postal_code ?? null, ciudad: ctx.fiscal?.fiscal_city ?? null, provincia: ctx.fiscal?.fiscal_province ?? null,
              telefono: telefonoDe(ctx.fiscal, clave), correo: correoDe(ctx.fiscal, clave), web: ctx.fiscal?.website ?? null,
              iva: fiscales.iva, retencion: fiscales.retencion, formaCobro: fiscales.formaCobro, certificado: fiscales.certificado, certificadoCaducado: fiscales.certificadoCaducado,
            })} />
          </div>
        </aside>

        <main className="f4-centro">
          <div className="f4-fijo">
            <BarraFicha vecinos={vec.vecinos} etiquetaLista={vec.etiqueta} porQueNo={vec.porQueNo} alAnterior={anterior} alSiguiente={siguiente}
              area={area} alCambiarArea={cambiarArea} alPersonalizar={esAdmin ? () => setCajon(true) : undefined}
              tareas={tareas} panelAbierto={panel} alPanel={() => setPanel(!panel)} />
            <div className="f4-mini" aria-hidden={!bajado}>
              <span className={`f4-mini-av eq-cara-${colorDe(cliente)}`} aria-hidden>{iniciales(ctx.nombre)}</span>
              <b title={ctx.nombre}>{ctx.nombre}</b>
              {suspensiones.length
                ? <span className="f4-mini-estado f4-mini-sus"><Ban size={12} aria-hidden />Suspendido</span>
                : <span className={`f4-mini-estado f4-mini-${estado.tono}`}><span className="f4-mini-punto" aria-hidden />{estado.texto}</span>}
            </div>
            <PestanasFicha pestanas={pintadas} activa={pestana} alElegir={elegir} enMas={enMas} />
          </div>
          <AtajosFicha ids={idsIndice} nif={clave.nif} alIr={ir} />
          {ocultasSinMostrar.length > 0 && <FranjaOcultas texto={textoOcultas(ocultasSinMostrar.map((s) => s.titulo), disp.tipo)} alMostrar={mostrarOcultas} alPersonalizar={esAdmin ? () => setCajon(true) : undefined} />}
          {disp.error && <p className="eq-error" role="alert">{disp.error} Se ven todas las secciones.</p>}

          <div className="f4-panel" role="tabpanel" id={`f4-panel-${pestana}`} aria-labelledby={`f4-pest-${pestana}`}>
            {pestana === 'actividad' && <AtencionFicha cuenta={ctx.cuenta} partyId={ctx.partyId} ir={ir} otros={otros} atencion={at.atencion} hoy={hoy} error={at.error} alReintentar={at.reintentar} enCurso={tramitesAlDia.length} />}
            {pestana === 'cobros' && (
              <div className="f4-cobros-cab">
                <span>Solo lectura: lo que se cobra se cambia en Cobros.</span>
                <button type="button" className="f4-enlace" onClick={() => setPanelNota('proximo_cobro')}>Próximo cobro{cProx && !cProx.vacio ? `: ${cProx.valor}` : ''}</button>
                <button type="button" className="f4-enlace" onClick={() => setPanelNota('ultima_factura')}>Última factura</button>
              </div>
            )}
            {deLaPestana.map((s) => pintaSeccion(s, deLaPestana.length === 1 && pestana !== 'mas'))}
            {deLaPestana.length === 0 && ocultasDeLaPestana.length > 0 && (
              <div className="f4-vacio-pestana">
                <p>{ocultasDeLaPestana.map((s) => s.titulo).join(' y ')}: {ocultasDeLaPestana.every((s) => disp.ocultas.has(s.id))
                  ? 'el despacho la tiene oculta en las fichas de este tipo (Personalizar).' : 'es de otra área de «Ver como».'}</p>
                <button type="button" className="eq-boton eq-boton-chico" onClick={() => ocultasDeLaPestana.forEach((s) => irIndice(s.id))}>Mostrar aquí</button>
              </div>
            )}
            {pestana === 'mas' && <LadoMas ctx={ctx} enlaceCrm={clave.enlaceCrm ?? null} />}
          </div>
        </main>

        <div className="f4-der-fondo" aria-hidden onClick={() => setPanel(false)} />
        <div className="f4-der" id="f4-derecha" role={panel ? 'dialog' : undefined} aria-label={panel ? 'Tareas, resumen y contratado' : undefined}>
          <header className="f4-der-cab">
            <h2>Panel del cliente</h2>
            <button type="button" className="f4-icono" onClick={() => setPanel(false)} aria-label="Cerrar el panel · Esc" title="Cerrar · Esc"><X size={16} aria-hidden /></button>
          </header>
          <LadoFicha ctx={ctx} ir={ir} avisos={avisosVivos} vencimientos={venceQ.data ?? null} tramites={tramitesAlDia} />
        </div>
      </div>
      {panelNota === 'proximo_cobro' && <PanelProximoCobro ctx={ctx} alCerrar={cerrarPanelNota} ir={ir} />}
      {panelNota === 'ultima_factura' && <PanelUltimaFactura ctx={ctx} alCerrar={cerrarPanelNota} ir={ir} />}
      {cajon && <PersonalizarFicha cuenta={cuenta!} todas={todasLasSecciones()} filas={disp.filas} tipoDeEstaFicha={disp.tipo} puedeCambiar={esAdmin} alCerrar={cerrarCajon} />}
      </ProveedorAvisos>
    </MarcoCrm>
  )
}
