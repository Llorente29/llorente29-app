// src/modules/conta/empresa/EmpresasProveedor.tsx
//
// Carga las empresas de la cuenta y recuerda cuál está elegida (por cuenta, en
// el almacén local del navegador: es una comodidad, no un dato; si se pierde,
// queda la primera).

import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { listarEmpresas } from '@/modules/conta/services/empresaService'
import { listarInactivas } from '@/modules/conta/services/empresasInactivasService'
import { cargarNombresDeSerie } from '@/modules/conta/services/seriesAsientoService'
import { escucharNombresDeSerie } from '@/modules/conta/lib/seriesAsiento'
import {
  EmpresasContexto, claveEmpresaElegida, empresaQueQuedaActiva,
  type EmpresaResumen, type EstadoEmpresas,
} from '@/modules/conta/empresa/contexto'

function leerRecordada(accountId: string): string | null {
  try { return window.localStorage.getItem(claveEmpresaElegida(accountId)) } catch { return null }
}
function recordar(accountId: string, id: string): void {
  try { window.localStorage.setItem(claveEmpresaElegida(accountId), id) } catch { /* sin almacén: se queda la primera */ }
}

interface Carga { accountId: string | null; empresas: EmpresaResumen[]; inactivas: EmpresaResumen[]; error: string | null }

/**
 * K03 · Si ya hay empresas por encima (una pestaña de trabajo del marco del
 * núcleo, que vuelve a pintar la ruta entera), se usan esas: una sola empresa
 * elegida para todas las pestañas, y una sola lectura. Fuera de eso, como
 * siempre.
 */
export function EmpresasProveedor({ children }: { children: ReactNode }) {
  const encima = useContext(EmpresasContexto)
  if (encima) return <>{children}</>
  return <EmpresasProveedorPropio>{children}</EmpresasProveedorPropio>
}

function EmpresasProveedorPropio({ children }: { children: ReactNode }) {
  const { accountId, cargando: cargandoCuenta } = useCuentaConta()
  const [carga, setCarga] = useState<Carga>({ accountId: null, empresas: [], inactivas: [], error: null })
  const [vuelta, setVuelta] = useState(0)
  const [elegida, setElegida] = useState<string | null>(null)

  useEffect(() => {
    if (!accountId) return
    let vivo = true
    // A01b · Las inactivas, aparte: si no se pueden leer, las activas salen igual.
    Promise.all([listarEmpresas(accountId), listarInactivas(accountId).catch(() => [] as EmpresaResumen[])])
      .then(([empresas, inactivas]) => { if (vivo) setCarga({ accountId, empresas, inactivas, error: null }) })
      .catch((e: unknown) => { if (vivo) setCarga({ accountId, empresas: [], inactivas: [], error: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [accountId, vuelta])

  const elegir = useCallback((id: string) => {
    if (accountId) recordar(accountId, id)
    setElegida(id)
  }, [accountId])
  const recargar = useCallback(() => setVuelta((v) => v + 1), [])

  // E5a · Los nombres de las series son de cada empresa (Definiciones › Series): al cambiar de empresa se leen y van a
  // NOMBRE_SERIE; cuando cambian (al leerlos o al guardar uno en la ventana), el contexto cambia y se vuelve a pintar.
  const [versionSeries, setVersionSeries] = useState(0)
  useEffect(() => escucharNombresDeSerie(() => setVersionSeries((v) => v + 1)), [])

  const valor = useMemo<EstadoEmpresas>(() => {
    const alDia = carga.accountId === accountId
    const empresas = alDia ? carga.empresas : []
    const inactivas = alDia ? carga.inactivas : []
    const recordada = elegida ?? (accountId ? leerRecordada(accountId) : null)
    return {
      cargando: cargandoCuenta || !accountId || !alDia,
      error: alDia ? carga.error : null,
      empresas,
      inactivas,
      activa: empresaQueQuedaActiva(empresas, recordada, inactivas),
      elegir,
      recargar,
      versionSeries,
    }
  }, [carga, accountId, cargandoCuenta, elegida, elegir, recargar, versionSeries])

  const activaId = valor.activa?.id ?? null
  useEffect(() => { if (activaId) void cargarNombresDeSerie(activaId) }, [activaId])

  return <EmpresasContexto.Provider value={valor}>{children}</EmpresasContexto.Provider>
}
