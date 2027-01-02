// src/modules/conta/gestoria/g04/paginas.tsx
//
// G04 · Tarea 4 · Las pantallas nuevas con sus datos: Clientes (con su panel),
// la ficha del cliente y «Tarifa y paquetes». Leen por datos.ts (una llamada
// por pantalla, ya agregada en la base: la 2308) y pintan con las piezas de esta carpeta, que no leen nada (así se
// prueban y se capturan con datos inventados).

import TrabajoExtraFuera from '@/modules/conta/crm/clientes/ficha/TrabajoExtraFuera'
import { BotonCopiaGc } from './CopiaGc'
import { descargaXlsx } from '@/lib/descargaXlsx'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaCobroGestoria, rutaFacturaVenta, rutaTarifasGestoria } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer as useLeerDeLibros } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { acciones, leerAsignar, leerClientes, leerFicha } from './datos'
import { altaEmpleado, bajaLinea, leerGocardless, lineaDesdeGc, noContar, revisada } from '@/modules/conta/services/gestoriaService'
import { empresasQueCobran, modeloClientes, modeloFicha, nombreDelCrmDe, referenciasDelCrm } from './modelo'
import { Ficha } from './Ficha'
import { DireccionFactura } from './DireccionFactura'
import { modeloDireccion } from './direccion'
import { enlaceAGocardless, mandaCobros, suscripcionesEnGocardless } from './dondeSeCambia'
import { PortalFicha } from '../portal/PortalFicha'
import { PortalPendiente } from '../portal/PortalPendiente'
import { Clientes } from './Clientes'
import { descargarPrecios, enlaceAlCrm, exportar, imprimirPrecios, imprimirTarifa, mesEnPalabras } from './enlaces'
import { Tarifa } from './Tarifa'
import { Asignar } from './Asignar'
import { BotonDecisionesQbo, ResultadoDecisionesQbo, type EstadoDecisiones } from './DecisionesQbo'
import { cargarDecisionesQbo } from '@/modules/conta/services/decisionesQboService'
import { useAlDiaConLasLecturas } from '../useAlDia'
import { apuntadosParaQbo, clientesParaCasar, porAsignar } from './asignar'
import { formaParaGuardar, formaEnPalabras, modeloTarifa } from './modeloTarifa'
import { euros, type Forma, type Objetivo } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { leerActividadesSiEstimacion } from '@/modules/conta/services/estimacionService'
import { leerActividadesDeServicios, ponerActividadAServicio } from '@/modules/conta/services/gestoriaService'
import { nombreActividad } from '@/modules/conta/estimacion/actividad'

/**
 * Como useLeer, pero al recargar después de guardar sigue enseñando lo de
 * antes hasta que llega lo nuevo: si no, la pantalla se desmonta y se pierde
 * el mensaje de lo que se acaba de hacer (regla 8).
 */
function useLeer<T>(leer: (() => Promise<T>) | null, clave: string) {
  const r = useLeerDeLibros(leer, clave)
  const [ultimo, setUltimo] = useState<{ clave: string; datos: T } | null>(null)
  // Ajustar el estado mientras se pinta (el patrón de React para «lo último que llegó»): solo cuando llega algo nuevo.
  if (r.datos && (ultimo?.datos !== r.datos || ultimo.clave !== clave)) setUltimo({ clave, datos: r.datos })
  const datos = r.datos ?? (!r.error && ultimo?.clave === clave ? ultimo.datos : null)
  return { ...r, datos }
}

export function ClientesG04Page() {
  const { accountId, cargando } = useCuentaConta()
  const { empresas, activa, elegir } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const d = useLeer(!cargando && accountId ? () => leerClientes(accountId) : null, `${accountId}:g04-clientes:${hoyEnMadrid().slice(0, 7)}`)
  // GD (nº71): al acabar una lectura del CRM o de GoCardless de la cuenta, se pone al día sola (con el panel abierto).
  useAlDiaConLasLecturas(accountId, d.recargar)
  // Q08 · «Cargar decisiones de QBO»: el Excel se lee en el navegador (no pasa por el repositorio, T11).
  const [qbo, setQbo] = useState<EstadoDecisiones>({ cargando: false, aviso: null, lineas: null })
  const cargarQbo = async (f: File) => {
    if (!accountId) return
    setQbo({ cargando: true, aviso: null, lineas: null })
    try {
      const r = await cargarDecisionesQbo(accountId, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), f)
      setQbo({ cargando: false, aviso: { ok: true, texto: r.frase }, lineas: r.lineas }); d.recargar()
    } catch (e) {
      setQbo({ cargando: false, aviso: { ok: false, texto: `No se han podido cargar las decisiones de QBO: ${e instanceof Error ? e.message : String(e)}` }, lineas: null })
    }
  }
  if (d.error) return <ErrorConReintento mensaje={`No se han podido leer los clientes: ${d.error}`} reintentar={d.recargar} />
  if (!d.datos || !activa) return <TarjetaCargando />
  // Solo las empresas con las que cobra el despacho: las de sus clientes también están en Sumied y salían todas de pestaña (Julio, 31/12).
  const lista = empresasQueCobran(empresas, d.datos, activa.id)
  const lasDos = params.get('empresa') === 'las-dos' && lista.length > 1
  const elegidas = lasDos ? lista.map((e) => e.id) : [activa.id]
  if (params.get('ver') === 'sin-cliente') {
    return <AsignarG04 accountId={accountId!} datos={d.datos} empresas={lista} elegidas={elegidas} lasDos={lasDos} recargar={d.recargar}
      rutaVolver={lasDos ? `${rutaClientesCuotas()}?empresa=las-dos` : rutaClientesCuotas()} />
  }
  const hoy = hoyEnMadrid()
  const modelo = modeloClientes(d.datos, lista, elegidas, hoy)
  const crm = d.datos.crm[0] ?? null
  const portal = crm && typeof crm.portal === 'string' ? crm.portal : null
  const nombreCrm = nombreDelCrmDe(crm ? String(crm.crm) : null)
  // R19 · Las empresas que se ven y tienen GoCardless conectado (sus cuotas de GoCardless), para «Leer ahora».
  const conGc = elegidas.filter((e) => d.datos!.cuotasGc.some((c) => c.empresa_id === e))
  const deFila = new Map(d.datos.clientes.map((r) => [`${String(r.cliente_id)}|${r.empresa_id ?? ''}`, r]))
  return (
    <Clientes modelo={modelo} empresas={lista} elegida={lasDos ? null : activa.id} mes={mesEnPalabras(hoy)} crm={nombreCrm}
      alElegir={(id) => {
        if (id === null) { setParams({ empresa: 'las-dos' }); return }
        if (id !== activa.id) elegir(id)
        setParams({})
      }}
      rutaFicha={(cliente, empresa) => rutaClienteGestoria(cliente, empresa)} rutaTarifa={rutaTarifasGestoria()}
      rutaCrm={(f) => {
        const r = deFila.get(`${f.clienteId}|${f.empresaId ?? ''}`)
        return enlaceAlCrm(crm ? String(crm.crm) : null, portal, r ? String(r.tipo_ficha ?? '') : null, r && r.ficha_en_el_crm ? String(r.ficha_en_el_crm) : null)
      }}
      alExportar={exportar} alAsignar={() => setParams(lasDos ? { empresa: 'las-dos', ver: 'sin-cliente' } : { ver: 'sin-cliente' })}
      portal={(otras) => <PortalPendiente cuenta={accountId!} otras={otras} rutaFicha={(c) => `${rutaClienteGestoria(c, lasDos ? null : activa.id)}${lasDos ? '?' : '&'}pestana=portal`} />}
      decisiones={d.datos.cuotasGc.length > 0
        ? { boton: <BotonDecisionesQbo cargando={qbo.cargando} alElegir={(f) => void cargarQbo(f)} />, resultado: <ResultadoDecisionesQbo {...qbo} /> } : undefined}
      copiaGc={d.datos.cuotasGc.length > 0 ? <BotonCopiaGc empresas={lista.filter((e) => elegidas.includes(e.id))} /> : undefined}
      leerGc={conGc.length ? async () => {
        // R19 · «Leer ahora»: las empresas que se ven y tienen GoCardless, una detrás de otra; después, la pantalla al día.
        const frases: string[] = []
        for (const e of conGc) frases.push(await leerGocardless(e))
        d.recargar()
        return frases.join(' ')
      } : undefined}
      hoy={hoy} rutaPonerCuota={(cliente, empresa) => `${rutaClienteGestoria(cliente, empresa)}${empresa ? '&' : '?'}anadir=1`}
      rutaCobro={lasDos ? null : rutaCobroGestoria(activa.id)}
      alCobradoPorOtraVia={async (empresa, cargos, via, fecha) => {
        const frases: string[] = []
        for (const c of cargos) frases.push((await acciones.cobradoPorOtraVia(empresa, c, via, fecha)).frase)
        d.recargar()
        return cargos.length === 1 ? frases[0] : `Guardados ${cargos.length} cargos como cobrados ${via === 'transferencia' ? 'por transferencia' : 'en efectivo'}. Ya no salen en «Te deben». En GoCardless no cambia nada.`
      }} />
  )
}

/** «Asignar a un cliente»: lee las suscripciones activas y los clientes de GoCardless (nombre, email y NIF, para proponer), en su propia llamada, y une con conta_gestoria_enlazar. */
function AsignarG04({ accountId, datos, empresas, elegidas, lasDos, recargar, rutaVolver }: {
  accountId: string; datos: Awaited<ReturnType<typeof leerClientes>>; empresas: { id: string; nombre: string }[]; elegidas: string[]; lasDos: boolean; recargar: () => void; rutaVolver: string
}) {
  const gc = useLeer(() => leerAsignar(accountId), `${accountId}:g04-asignar`)
  if (gc.error) return <ErrorConReintento mensaje={`No se han podido leer los clientes de GoCardless: ${gc.error}`} reintentar={gc.recargar} />
  if (!gc.datos) return <TarjetaCargando />
  // R19 · Lo apuntado para QBO, con su Excel; y el mes que se cuenta (la forma de contar de la copia).
  const apuntados = apuntadosParaQbo(gc.datos.suscripciones, gc.datos.gcClientes, empresas, elegidas)
  const mesQueCuenta = gc.datos.meses.map((m) => String(m.mes ?? '')).filter((m) => m && elegidas.includes(String(gc.datos!.meses.find((x) => String(x.mes) === m)?.company_id))).sort()[0]
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return (
    <Asignar lista={porAsignar(datos, gc.datos.suscripciones, gc.datos.gcClientes, empresas, elegidas, gc.datos.pendientesQbo, gc.datos.mandatos)} clientes={clientesParaCasar(datos)} lasDos={lasDos} rutaVolver={rutaVolver}
      mes={mesQueCuenta ? MESES[Number(mesQueCuenta.slice(5, 7)) - 1] : undefined}
      alUnir={async (empresa, gcCliente, cliente) => { const r = await acciones.enlazar(empresa, gcCliente, cliente); recargar(); return r.frase }}
      alConfirmar={async (empresa, gcCliente, cliente) => { const r = await acciones.confirmarEnlace(empresa, gcCliente, cliente); recargar(); gc.recargar(); return r.frase }}
      alSinFicha={async (empresa, gcCliente) => { const r = await acciones.sinFicha(empresa, gcCliente); recargar(); gc.recargar(); return r.frase }}
      apuntados={apuntados}
      alBajarApuntados={() => descargaXlsx(apuntados.map((a) => ({ Empresa: a.empresa, 'Cliente de GoCardless': a.nombre, 'Su código en GoCardless': a.gcClienteId,
        Correo: a.correo ?? '', NIF: a.nif ?? '', 'Cobrará este mes': a.alMesCent / 100, 'Lo apuntó': a.quien ?? '' })), `sumied-sin-ficha-para-qbo-${hoyEnMadrid()}.xlsx`, 'Sin ficha para QBO')} />
  )
}

type Fila = Record<string, unknown>
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

export function FichaClienteG04Page() {
  const { accountId, cargando, esDemo } = useCuentaConta()
  const { empresas } = useEmpresas()
  const { cliente = '' } = useParams()
  const [params] = useSearchParams()
  const empresa = params.get('empresa')
  const d = useLeer(!cargando && accountId && cliente ? async () => {
    // Las dos a la vez: lo de la lista y lo que solo hace falta al abrir este cliente.
    const [datos, extra] = await Promise.all([leerClientes(accountId), leerFicha(accountId, cliente)])
    return { datos, extra }
  } : null, `${accountId}:g04-ficha:${cliente}`)
  useAlDiaConLasLecturas(accountId, d.recargar)
  if (d.error) return <ErrorConReintento mensaje={`No se ha podido leer la ficha: ${d.error}`} reintentar={d.recargar} />
  if (!d.datos) return <TarjetaCargando />
  const { datos, extra } = d.datos
  const hoy = hoyEnMadrid()
  const lista = empresas.map((e) => ({ id: e.id, nombre: e.nombre }))
  const pendientes = extra.pendientes.filter((x) => !empresa || !x.company_id || x.company_id === empresa).map((x) => ({ id: String(x.id), tipo: String(x.tipo), porque: String(x.porque ?? '') }))
  const modelo = modeloFicha(datos, extra, lista, cliente, empresa, hoy, pendientes)
  if (!modelo) return <ErrorConReintento mensaje="Ese cliente no está en esta cuenta." reintentar={d.recargar} />
  const crm = datos.crm[0] ?? null
  const nombreCrm = nombreDelCrmDe(crm ? String(crm.crm) : null)
  const fila = datos.clientes.find((r) => String(r.cliente_id) === cliente && (r.empresa_id ?? null) === (modelo.fila.empresaId ?? null))
  const ficha = extra.ficha
  const direccion = [texto(ficha.calle), texto(ficha.cp), texto(ficha.poblacion), texto(ficha.provincia)].filter(Boolean).join(', ') || null
  const leido = extra.leidoAt
  const e = modelo.fila.empresaId
  const deEmpresa = datos.servicios.filter((x) => x.company_id === e && x.activo !== false)
  const tras = async (p: Promise<{ frase: string } | string>) => { const r = await p; d.recargar(); return typeof r === 'string' ? r : r.frase }
  // R25 · El cliente en GoCardless: el de sus suscripciones (o mandatos) en esta empresa.
  const gcCliente = [...extra.suscripciones, ...extra.mandatos].map((x) => (x.company_id === e ? texto(x.gc_cliente_id) : null)).find(Boolean) ?? null
  // F3b-2 · Desde «Completar la ficha» del paso 2 de Facturar el mes: «← Volver a facturar el mes» (solo rutas de dentro de la app).
  const volverA = ((v) => (v && v.startsWith('/') && !v.startsWith('//') ? v : null))(params.get('volver'))
  return (
    <Ficha modelo={modelo} mandaCobros={mandaCobros(datos.ajustes, e ?? null)} rutaGocardless={enlaceAGocardless(gcCliente, esDemo)} crm={nombreCrm} hoy={hoy} rutaVolver={volverA ?? rutaClientesCuotas()} textoVolver={volverA ? '← Volver a facturar el mes' : undefined} rutaTarifa={rutaTarifasGestoria()} rutaFactura={rutaFacturaVenta} anadirAbierto={params.get('anadir') === '1'}
      pestanaInicial={params.get('pestana') === 'portal' ? 'Portal' : params.get('pestana') === 'contacto' ? 'Contacto' : undefined}
      direccionFactura={<DireccionFactura d={modeloDireccion(extra.direccion?.datos ?? null)} error={extra.direccion?.error ?? null}
        alPonerCiudad={(ciudad) => tras(acciones.confirmarCiudad(accountId!, cliente, ciudad))} />}
      trabajoExtra={<TrabajoExtraFuera cuenta={accountId!} partyId={cliente} empresa={e ?? null} />}
      portal={<PortalFicha cuenta={accountId!} cliente={cliente} nombreCliente={modelo.fila.nombre} esDemo={esDemo}
        serviciosPorTrabajador={deEmpresa.filter((x) => x.forma === 'por_empleado').map((x) => ({ id: String(x.id), nombre: String(x.nombre) }))} />}
      rutaCrm={enlaceAlCrm(crm ? String(crm.crm) : null, crm ? texto(crm.portal) : null, fila ? texto(fila.tipo_ficha) : null, fila ? texto(fila.ficha_en_el_crm) : null)}
      datosCrm={{ situacion: modelo.fila.situacionTexto, formaPago: texto(ficha.formaPago), servicios: Array.isArray(ficha.servicios) ? (ficha.servicios as string[]).join(', ') : texto(ficha.servicios),
        leido: typeof leido === 'string' ? new Date(leido).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null,
        referencias: referenciasDelCrm(ficha), direccion }}
      personas={extra.personas.map((x) => { const f = (x.ficha ?? {}) as Fila
        return { nombre: String(f.nombre ?? `Contacto ${String(x.id_externo)}`), correos: Array.isArray(f.correos) ? f.correos.map(String) : [], telefonos: Array.isArray(f.telefonos) ? f.telefonos.map(String) : [] } })}
      catalogo={{
        servicios: deEmpresa.map((x) => ({ id: String(x.id), nombre: String(x.nombre), clave: String(x.clave ?? ''), porTrabajador: x.forma === 'por_empleado',
          niveles: datos.niveles.filter((n) => n.servicio_id === x.id && n.activo !== false).map((n) => ({ id: String(n.id), nombre: String(n.nombre) })) })),
        paquetes: datos.paquetes.filter((x) => x.company_id === e && x.activo !== false).map((x) => ({ id: String(x.id), nombre: String(x.nombre) })),
      }}
      acciones={{
        cobradoPorOtraVia: async (cargos, via, fecha) => {
          for (const c of cargos) await acciones.cobradoPorOtraVia(modelo!.fila.devueltos.find((x) => x.id === c)?.empresaId ?? e!, c, via, fecha)
          d.recargar()
          return cargos.length === 1 ? 'Guardado: ese cargo ya no sale en «Te deben». En GoCardless no cambia nada.' : `Guardados ${cargos.length} cargos como cobrados ${via === 'transferencia' ? 'por transferencia' : 'en efectivo'}. Ya no salen en «Te deben». En GoCardless no cambia nada.`
        },
        altaTrabajador: (servicio, nombre, desde) => tras(altaEmpleado(e!, cliente, servicio, nombre, desde)),
        bajaTrabajador: (linea, mes) => tras(bajaLinea(linea, mes)),
        lineaDesdeGc: (suscripcion, servicio, trabajador) => tras(lineaDesdeGc(e!, suscripcion, servicio, trabajador)),
        noContar: (suscripcion) => tras(noContar(e!, suscripcion, 'Desde la ficha: es una baja que GoCardless sigue cobrando.')),
        revisada: (diferencia) => tras(revisada(diferencia, 'Revisado desde la ficha.')),
        anadir: async (o, desde, ensayo) => { const r = await acciones.anadir(e!, cliente, o, desde, null, ensayo); if (!ensayo) d.recargar(); return r.frase },
        cambiarNivel: async (linea, nivel, desde, ensayo) => { const r = await acciones.cambiarNivel(linea, nivel, desde, ensayo); if (!ensayo) d.recargar(); return r.frase },
      }} />
  )
}

const objetivoParaGuardar = (o: Objetivo) => (o.tipo === 'paquete' ? { paquete: o.paqueteId } : o.tipo === 'nivel' ? { servicio: o.servicioId, nivel: o.nivelId } : { servicio: o.servicioId })

export function TarifaG04Page() {
  const { accountId, cargando, logoCuenta, esDemo } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const d = useLeer(!cargando && accountId ? () => leerClientes(accountId) : null, `${accountId}:g04-tarifa:${hoyEnMadrid().slice(0, 7)}`)
  // ACT1 · Las actividades de la empresa y la de cada servicio (la «Actividad» de su ficha).
  const [vueltaAct, setVueltaAct] = useState(0)
  const act = useLeerDeLibros(!cargando && accountId && activa ? async () => {
    const [actividades, deServicio] = await Promise.all([leerActividadesSiEstimacion(accountId, activa.id), leerActividadesDeServicios(accountId, activa.id)])
    return { actividades: actividades.map((a) => ({ id: a.id, nombre: nombreActividad(a) })), deServicio }
  } : null, `${accountId}:${activa?.id}:g04-tarifa-actividades:${vueltaAct}`)
  if (d.error) return <ErrorConReintento mensaje={`No se ha podido leer la tarifa: ${d.error}`} reintentar={d.recargar} />
  if (!d.datos || !activa) return <TarjetaCargando />
  const datos = d.datos
  const e = activa.id
  const hoy = hoyEnMadrid()
  const modelo = modeloTarifa(datos, e, hoy)
  const lista = empresas.map((x) => ({ id: x.id, nombre: x.nombre }))
  const precio = async (o: Objetivo, f: Forma, desde: string) => {
    const g = formaParaGuardar(f)
    return (await acciones.guardarPrecio(e, objetivoParaGuardar(o), null, g.forma, g.periodo, g.importe, g.tramos, `${desde}-01`, false)).frase
  }
  const tras = async (f: () => Promise<string>) => { const r = await f(); d.recargar(); return r }
  const filasDePrecios = () => modeloClientes(datos, lista, [e], hoy).filas.map((f) => ({
    cliente: f.nombre, nif: f.nif ?? '', servicios: f.servicios || '—', esteMes: f.esteMes.principalCent === null ? '—' : euros(f.esteMes.principalCent),
  }))
  return (
    <Tarifa modelo={modelo} empresa={activa.nombre} hoy={hoy} rutaClientes={rutaClientesCuotas()} rutaFicha={(c) => rutaClienteGestoria(c, e)}
      elegidaInicial={params.get('ver') ?? undefined} cambioAbierto={params.get('cambiar') === '1'}
      mandaCobros={mandaCobros(datos.ajustes, e)} rutaGocardless={suscripcionesEnGocardless(esDemo)}
      actividades={act.datos?.actividades} actividadDeServicio={act.datos?.deServicio}
      servicios={datos.servicios.filter((s) => s.company_id === e && s.activo !== false).map((s) => ({ id: String(s.id), nombre: String(s.nombre), porTrabajador: s.forma === 'por_empleado',
        niveles: datos.niveles.filter((n) => n.servicio_id === s.id && n.activo !== false).map((n) => ({ id: String(n.id), nombre: String(n.nombre) })) }))}
      alDescargar={(que) => {
        if (que === 'excel') return descargarPrecios(filasDePrecios(), activa.nombre)
        if (que === 'pdf') return imprimirPrecios(filasDePrecios(), activa.nombre, mesEnPalabras(hoy))
        return imprimirTarifa(activa.nombre, logoCuenta, modelo.entradas.map((x) => {
          const det = modelo.detalle(x.id)!
          const lineas = det.niveles.length ? det.niveles.map((n) => `${n.nombre}: ${n.precio ? `${n.precio} € al mes` : 'a consultar'}${n.incluye.length ? ` · ${n.incluye.join(', ')}` : ''}`)
            : det.paquete ? [...det.paquete.lineas.map((l) => `${l.texto} · ${l.detalle}`), det.paquete.precio ? `Precio: ${det.paquete.precio} € al mes` : 'Precio a consultar']
              : [det.general ? formaEnPalabras(det.general.forma) : 'Precio a consultar']
          return { nombre: x.nombre, descripcion: det.descripcion, lineas }
        }), mesEnPalabras(hoy))
      }}
      acciones={{
        crearServicio: (nombre, f, conPrecio, desde) => tras(async () => {
          const g = formaParaGuardar(f)
          return (await acciones.crearServicio(e, nombre, g.forma, g.periodo, conPrecio ? g.importe : null, conPrecio ? g.tramos : null, conPrecio ? `${desde}-01` : null, false)).frase
        }),
        guardarPrecio: (o, f, desde) => tras(() => precio(o, f, desde)),
        guardarQueIncluye: (servicio, texto) => tras(async () => (await acciones.queIncluye(e, servicio, texto, false)).frase),
        guardarActividad: async (servicio, actividad) => { const r = await ponerActividadAServicio(e, servicio, actividad); setVueltaAct((v) => v + 1); return r },
        guardarNivel: (servicio, nombre, orden, incluye, f, desde) => tras(async () => {
          const r = await acciones.guardarNivel(e, servicio, null, nombre, orden, incluye, false, false)
          if (!f || !r.id) return r.frase
          return `${r.frase} ${await precio({ tipo: 'nivel', servicioId: servicio, nivelId: r.id }, f, desde)}`
        }),
        guardarPaquete: (paquete, nombre, descripcion, excesoCent, lineas, f, desde) => tras(async () => {
          const r = await acciones.guardarPaquete(e, paquete, nombre, descripcion, excesoCent === null ? null : excesoCent / 100, lineas, false)
          if (!f || !r.id) return r.frase
          return `${r.frase} ${await precio({ tipo: 'paquete', paqueteId: r.id }, f, desde)}`
        }),
        aplicarCambio: async (op, ensayo) => {
          const guardado = await acciones.ensayarCambio(e, { ...op, empresaId: e }, ensayo)
          if (!guardado.id) throw new Error('No se ha podido guardar el ensayo: no se ha aplicado nada.')
          const r = await acciones.aplicarCambio(guardado.id)
          d.recargar()
          return { frase: r.frase, id: guardado.id }
        },
        deshacerCambio: (id) => tras(async () => (await acciones.deshacerCambio(id)).frase),
      }} />
  )
}
