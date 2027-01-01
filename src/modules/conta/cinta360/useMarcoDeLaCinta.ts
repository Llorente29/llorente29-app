// src/modules/conta/cinta360/useMarcoDeLaCinta.ts
//
// Paso 2 de Sumied (20/12) · Lo que el marco de siempre (marco/Marco.tsx) deja a sus pantallas, ahora desde el de la
// cinta: con él, cada pantalla de Sumied se abre dentro de la cinta tal cual, con su fila de acciones, su periodo,
// lo de la empresa (hostelería, analítica, Diez), el nivel de quien mira y lo que la pantalla pone en sus acciones: sus
// números (los de «Ver», en los libros) y sus entradas (las de Calendario y Certificados, en Impuestos).

import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useProductoSolo } from '@/modules/conta/cuenta/useProductoSolo'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import type { Densidad } from '@/modules/conta/esqueleto/preferencias'
import { dondeEsta } from '@/modules/conta/esqueleto/productos'
import { cintaDe } from '@/modules/conta/esqueleto/ordenes'
import { usePreferenciasEsqueleto, useContextoEsqueleto } from '@/modules/conta/esqueleto/useEsqueleto'
import { leerEjercicios } from '@/modules/conta/services/esqueletoService'
import { resolverGrupos } from '@/modules/conta/marco/resolverGrupos'
import type { Ejercicio } from '@/modules/conta/marco/periodo'
import type { DatosCinta, EntradasCinta, Marco as ValorMarco, Propias } from '@/modules/conta/marco/nuevo/contexto'

export function useMarcoDeLaCinta({ densidad, abrirBuscador }: { densidad: Densidad; abrirBuscador: () => void }) {
  const solo = useProductoSolo()
  const { accountId, userId } = useCuentaConta()
  const { activa, cargando: cargandoEmpresas } = useEmpresas()
  const { pathname, search } = useLocation()
  const { prefs, cambiar, aviso, quitarAviso } = usePreferenciasEsqueleto(accountId, userId)
  const { ctx: ctxBase, listo, error, analitica } = useContextoEsqueleto(accountId, activa?.id ?? null, !cargandoEmpresas)
  const ctx = useMemo(() => ({ ...ctxBase, solo }), [ctxBase, solo])
  const [huecoAcciones, setHuecoAcciones] = useState<HTMLDivElement | null>(null)
  const [huecoPeriodo, setHuecoPeriodo] = useState<HTMLDivElement | null>(null)
  const [datosCinta, setDatosCinta] = useState<DatosCinta | null>(null)
  const [entradasCinta, setEntradasCinta] = useState<EntradasCinta | null>(null)
  const [propias, setPropias] = useState<Propias | null>(null)
  const [ejercicios, setEjercicios] = useState<{ empresa: string; lista: Ejercicio[] } | null>(null)

  const donde = dondeEsta(pathname, undefined, search)
  const producto = donde?.producto ?? null
  const pestana = donde?.pestana ?? null
  const catalogo = producto && pestana ? cintaDe(producto.id, pestana.id, ctx, { pathname, search }) : []
  const grupos = resolverGrupos(catalogo, { datos: datosCinta, entradas: entradasCinta, pathname, search, abrirBuscador })

  useEffect(() => {
    if (!accountId || !activa) return
    let vivo = true
    leerEjercicios(accountId, activa.id).then((lista) => { if (vivo) setEjercicios({ empresa: activa.id, lista }) })
    return () => { vivo = false }
  }, [accountId, activa])

  const clave = JSON.stringify(grupos.map((g) => [g.titulo, g.acciones.map((a) => [a.id, a.numero, a.aviso, a.actual])]))
  const marco: ValorMarco = useMemo(() => ({
    densidad,
    documentoOculto: prefs.documentoOculto,
    ocultarDocumento: (documentoOculto: boolean) => cambiar({ documentoOculto }),
    huecoAcciones,
    huecoPeriodo,
    ponerDatosCinta: setDatosCinta,
    ponerEntradasCinta: setEntradasCinta,
    hosteleria: listo ? ctx.hosteleria : null,
    ventasPorDia: listo ? ctx.ventasPorDia === true : null,
    gestoria: listo ? ctx.gestoria === true : null,
    // F25 · En cuanto se sabe, sin esperar al resto; y si aún no se sabe, se dice: la ficha no pinta «Local» y «Marca» para quitarlos.
    analitica: analitica.ejes,
    analiticaSabida: analitica.sabida,
    nivel: prefs.nivel,
    ponerConPropias: setPropias,
    accionesDelCatalogo: grupos,
    ejercicios: ejercicios && ejercicios.empresa === activa?.id ? ejercicios.lista : [],
    diez: listo ? ctx.diez : null,
    abrirBuscador,
    colorEmpresa: ctx.colorEmpresa ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [densidad, prefs.nivel, prefs.documentoOculto, cambiar, huecoAcciones, huecoPeriodo, listo, ctx.hosteleria, ctx.ventasPorDia, ctx.gestoria, analitica.ejes, analitica.sabida, ctx.diez, ctx.colorEmpresa, clave, ejercicios, activa?.id, abrirBuscador])

  // Documentos y Qué esperas son del producto Inicio, pero son pantallas de siempre: con su marco y sus márgenes (22/12).
  const esDocumentos = pathname.startsWith(rutaConta(CONTA.rutas.puerta))
  // Las portadas de las áreas (inicio/modulos/ResumenDelArea) llevan su piel, también con los márgenes de siempre.
  const esPortada = pathname.startsWith(`${rutaConta(CONTA.rutas.resumenCinta)}/`)
  const nombrePagina = pestana?.etiqueta ?? producto?.etiqueta ?? 'la página'
  return { ctx, listo, errorDelContexto: error !== null, marco, cambiarPreferencias: cambiar, avisoPreferencias: aviso, quitarAvisoPreferencias: quitarAviso, grupos, propias, setHuecoAcciones, setHuecoPeriodo, nombrePagina, esInicio: producto?.id === 'inicio' && !esDocumentos && !esPortada }
}
