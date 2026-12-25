// src/modules/conta/gestoria/g05/pagina.tsx
//
// G05 · Tarea 4 · «Revisar el cobro» con sus datos: lee en una llamada
// (datos.ts · conta_pantalla_cobro) y pinta con Cobro.tsx, que no lee nada
// (así se prueba y se captura con datos inventados). La empresa es la activa de
// Sumied (o la de ?empresa=) y el mes, el de hoy (o el de ?mes=AAAA-MM).

import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaClientesCuotas, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer as useLeerDeLibros } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { anularNota, aprobarIguales, comprobarCobro, decidir, dejarFuera, leerComprobacion, emitirNotas, avisarDelCargo, enviarCobro, leerCobro, leerCuadre, leerFrente, opcionesDevuelto, prepararCobro, reanudar, volverACobrar, volverAPasar } from './datos'
import { CABECERA_EXCEL, filasExcel, frenteAGocardless } from './frenteAGocardless'
import { FrenteAGocardless } from './FrenteAGocardless'
import { excelTabla } from '@/modules/conta/libros/exportar'
import { nombreDelMes } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { modeloCobro, type DatosCobro } from './modeloCobro'
import { Cobro } from './Cobro'
import { cuadreCobro } from './cuadreCobro'
import { CuadreDelCobro } from './CuadreDelCobro'
import { repetidosDelCobro } from './repetidosCobro'
import { leerGocardless } from '@/modules/conta/services/gestoriaService'

/** Como useLeer, pero al recargar sigue enseñando lo de antes hasta que llega lo nuevo (no se pierde la frase de lo hecho). */
function useLeer<T>(leer: (() => Promise<T>) | null, clave: string) {
  const r = useLeerDeLibros(leer, clave)
  const [ultimo, setUltimo] = useState<{ clave: string; datos: T } | null>(null)
  if (r.datos && (ultimo?.datos !== r.datos || ultimo.clave !== clave)) setUltimo({ clave, datos: r.datos })
  const datos = r.datos ?? (!r.error && ultimo?.clave === clave ? ultimo.datos : null)
  return { ...r, datos }
}

export function CobroG05Page() {
  const { accountId, cargando } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes')! : hoyEnMadrid().slice(0, 7)
  const d = useLeer<DatosCobro>(!cargando && accountId && empresa ? () => leerCobro(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:g05-cobro`)
  // Q08 · Frente a GoCardless: cuatro lecturas en paralelo (solo lee). Se vuelve a leer con el cobro.
  const fr = useLeer(!cargando && accountId && empresa ? () => leerFrente(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:g05-frente:${d.datos?.mes?.preparado_at ?? ''}`)
  // C5b · El cuadre del cobro: una lectura más (solo lee). Se vuelve a leer con el cobro.
  const cu = useLeer(!cargando && accountId && empresa ? () => leerCuadre(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:g05-cuadre:${d.datos?.mes?.preparado_at ?? ''}:${d.datos?.recibos.length ?? 0}`)
  // CB2 · La comprobación del cobro de cada ficha (solo lee): la banda de las que frenan. Se vuelve a leer con el cobro.
  const cb = useLeer(!cargando && accountId && empresa ? () => leerComprobacion(empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:g05-comprobar:${d.datos?.mes?.preparado_at ?? ''}:${d.datos?.recibos.length ?? 0}`)
  if (d.error) return <ErrorConReintento mensaje={`No se ha podido leer el cobro: ${d.error}`} reintentar={d.recargar} />
  if (!d.datos || !empresa) return <TarjetaCargando />
  // EP1 · Los clientes cuya cuota repite un cargo suelto de GoCardless. Si no se han podido leer (se dice abajo), los para el servidor.
  const suscripciones = fr.datos ? fr.datos.suscripciones.map((s) => ({ partyId: fr.datos!.clientes.find((c) => c.gcId === s.gcClienteId)?.partyId ?? null, nombre: s.nombre })) : []
  const repetidos = cu.error ? [] : cu.datos && (fr.datos || fr.error) ? repetidosDelCobro(mes, d.datos.recibos, cu.datos, suscripciones) : 'leyendo' as const
  const modelo = modeloCobro(d.datos, { id: empresa.id, nombre: empresa.nombre }, mes, new Set(repetidos === 'leyendo' ? [] : repetidos.map((x) => x.clave)))
  const frente = fr.datos ? frenteAGocardless(mes, fr.datos.recibos, fr.datos.suscripciones, fr.datos.clientes, fr.datos.enlaces, fr.datos.pausados) : null
  const descargar = () => {
    if (!frente) return 'Aún se está leyendo lo de GoCardless.'
    // Sin tildes ni signos: con una «í» (o «·», comas…), SheetJS 0.18.5 en Chromium lo baja como «download», sin nombre ni
    // extensión (e2e 45403458600 y 45405018413; reproducido en local con «Gestoría.xlsx»).
    const nombre = `Cobro de ${nombreDelMes(mes)} frente a GoCardless - ${empresa.nombre}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ñ/gi, 'n')
      .replace(/[^A-Za-z0-9 -]+/g, ' ').replace(/\s+/g, ' ').trim()
    const ok = excelTabla(`${nombre}.xlsx`, 'Frente a GoCardless', CABECERA_EXCEL, filasExcel(frente))
    return ok ? `Bajado: ${nombre}.xlsx, ${frente.filas.length + frente.loCobraSumied.filas.length} clientes (${frente.diferencias.length} con diferencias).` : 'No había nada que bajar.'
  }
  const bloqueFrente = fr.error
    ? <p className="g5-frase" data-tono="mal" role="alert">No se ha podido leer lo de GoCardless: {fr.error}</p>
    : frente && (frente.filas.length + frente.loCobraSumied.filas.length > 0 || d.datos.conexion)
      ? <FrenteAGocardless frente={frente} rutaFicha={(c) => rutaClienteGestoria(c, empresa.id)} alDescargar={descargar} preparado={!!d.datos.mes?.preparado_at} />
      : null
  const cuadre = cu.datos ? cuadreCobro(cu.datos) : null
  const bloqueCuadre = cu.error
    ? <p className="g5-frase" data-tono="mal" role="alert">No se ha podido leer el cuadre del cobro: {cu.error}</p>
    : cuadre && (cuadre.filas.length > 0 || cuadre.abonos.length > 0 || d.datos.conexion)
      ? <CuadreDelCobro cuadre={cuadre} rutaFicha={(c) => rutaClienteGestoria(c, empresa.id)}
          reintento={{ leer: opcionesDevuelto, alPasar: async (recibo, dia, c) => { const f = await volverAPasar(empresa.id, recibo, dia, c); d.recargar(); return f } }} />
      : null
  // C7a · Las mismas notas, como tarjetas del embudo «Cobros» del CRM (se mueven solas; se enciende por empresa allí).
  const enlaceEmbudo = (
    <p className="g5-frase"><Link to={`${rutaConta('crm/embudos')}?embudo=cobros&empresa=${empresa.id}&mes=${mes}`}>Ver las notas en el embudo de Cobros del CRM</Link></p>
  )
  const yRecargar = (fn: () => Promise<string>) => async () => { const f = await fn(); d.recargar(); return f }
  return (
    <Cobro modelo={modelo} empresa={empresa.nombre} rutaVolver={rutaClientesCuotas()}
      rutaFicha={(cliente) => rutaClienteGestoria(cliente, empresa.id)}
      rutaPonerCuota={(cliente) => `${rutaClienteGestoria(cliente, empresa.id)}&anadir=1`}
      alPreparar={yRecargar(() => prepararCobro(empresa.id, mes))}
      alDecidir={(id, decision) => yRecargar(() => decidir(id, decision))()}
      comprobacion={cb.datos ?? undefined} comprobacionError={cb.error} alDejarFuera={(id, motivo) => yRecargar(() => dejarFuera(id, motivo))()}
      empresaId={empresa.id} alArreglado={() => { cb.recargar(); d.recargar() }}
      alAprobarIguales={yRecargar(() => aprobarIguales(empresa.id, mes))}
      alReanudar={(id) => yRecargar(() => reanudar(id))()}
      alEmitir={(sel) => yRecargar(() => emitirNotas(empresa.id, mes, sel))()}
      alAnular={(id, motivo) => yRecargar(() => anularNota(id, motivo))()}
      alAvisar={(prueba, ids) => yRecargar(() => avisarDelCargo(empresa.id, mes, prueba, ids))()}
      alEnviar={(confirmar, ids) => yRecargar(() => enviarCobro(empresa.id, mes, confirmar, ids))()}
      alVolverACobrar={(id) => yRecargar(() => volverACobrar(empresa.id, id))()}
      alComprobar={(ids) => comprobarCobro(empresa.id, mes, ids)} frenteDatos={frente} repetidos={repetidos}
      alLeerGc={async () => { const f = await leerGocardless(empresa.id); cu.recargar(); fr.recargar(); cb.recargar(); return f }} frente={<>{bloqueFrente}{bloqueCuadre}{enlaceEmbudo}</>} />
  )
}
