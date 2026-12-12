// src/modules/conta/analitica/AnaliticaPage.tsx
//
// S01 · Contabilidad › Definiciones › Analítica (inventario del paso 1, §4.2,
// aprobado por Julio). Los ejes que ya guardan los apuntes (el local y la
// marca) se encienden o se apagan por empresa, y se llaman como la empresa
// quiera («Proyecto», «Centro de coste»…). K13r (Julio, 05/12): también la
// plataforma; en la contrapartida de la recibida, cada uno sale solo encendido.
//
// Apagado, el eje ni se pide ni se enseña (el asiento a mano, subir una
// factura, los bancos, el Mayor…), y la validación deja de pedir el local
// (0140). Lo guardado se queda: encenderlo otra vez lo enseña como estaba.
//
// E5b (regla 2 de Julio, 07/12: cada dato en un solo sitio): los niveles se encienden, se apagan y se nombran en
// Definiciones › Parámetros › Parametrización, como en ERP10. Aquí se ven como están, con el enlace, y los códigos cortos.
//
// MFC (Julio, 07–08/12): y las subcuentas de ventas de cada marca, con las de sus nombres comerciales (MarcasSubcuentas).

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaParametros } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { Chip, Tarjeta } from '@/modules/conta/diseno'
import { useNombreDePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { leerEjes, type FilaEje, type IdEje } from '@/modules/conta/services/esqueletoService'
import { ErrorConReintento, TarjetaCargando, Vacio } from '@/modules/conta/ui/piezas'
import { CabeceraEntradaMovil, MarcoAjustes } from '@/modules/conta/ajustes/MarcoAjustes'
import { useAjustes } from '@/modules/conta/ajustes/contextoAjustes'
import { CodigosCortos } from './CodigosCortos'
import { MarcasSubcuentas } from './MarcasSubcuentas'

const EJES: { eje: IdEje; deSerie: string; plural: string; queGuarda: string; donde: string }[] = [
  { eje: 'local', deSerie: 'Local', plural: 'Locales', queGuarda: 'el local de cada apunte',
    donde: 'el asiento a mano, al subir una factura, en cada banco y tarjeta, y en el Mayor y la cuenta de resultados' },
  { eje: 'marca', deSerie: 'Marca', plural: 'Marcas', queGuarda: 'la marca de cada apunte', donde: 'el Mayor y el libro diario' },
  { eje: 'plataforma', deSerie: 'Plataforma', plural: 'Plataformas', queGuarda: 'la plataforma de cada apunte', donde: 'la contrapartida de la factura recibida' },
]

// S01e: dentro del marco, como el plan y las tablas: «Definiciones» encima y
// «Analítica» de título, a la vista (antes solo para lectores de pantalla).
export default function AnaliticaPage() {
  return <MarcoAjustes entrada="analitica"><Analitica /></MarcoAjustes>
}

function Analitica() {
  // E5b · Su dirección es del botón «Parámetros» (mapa.ts): la ventana se llama como la página.
  useNombreDePestana('Analítica')
  const { movil } = useAjustes()
  const { accountId, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const [filas, setFilas] = useState<FilaEje[] | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const recargar = useCallback(() => setVuelta((v) => v + 1), [])

  useEffect(() => {
    if (!accountId || !activa) return
    let vivo = true
    leerEjes(accountId, activa.id).then((f) => { if (vivo) { setFilas(f); setError(null) } },
      (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [accountId, activa, vuelta])

  if (!activa) return <Vacio titulo="Aún no hay ninguna empresa." explicacion="Da de alta tu empresa y aquí decides su analítica." />
  return (
    <div className="s-pantalla s-pantalla-estrecha">
      {movil && <CabeceraEntradaMovil titulo="Analítica" antetitulo="Definiciones" atras={null} />}
      <p className="s-apoyo">
        Los apuntes pueden llevar el local, la marca y la plataforma. Si en {activa.nombre} se piden y se enseñan, y cómo se llaman, se
        decide en <Link to={rutaParametros('parametrizacion')} className="cx-enlace">Definiciones › Parámetros › Parametrización</Link>, como
        en ERP10. Apagar uno no borra nada: lo guardado se queda y vuelve a salir si lo enciendes.
      </p>
      {error && <ErrorConReintento mensaje={error} reintentar={recargar} />}
      {!error && filas === undefined && <TarjetaCargando />}
      {!error && filas === null && (
        <Tarjeta titulo="La analítica aún no está en esta base">
          <p>Mientras, el local y la marca salen como siempre.</p>
        </Tarjeta>
      )}
      {!error && filas && accountId && EJES.map((x) => (
        <Eje key={x.eje} def={x} fila={filas.find((f) => f.eje === x.eje) ?? null} />
      ))}
      {/* MFC · Las subcuentas de ventas de cada marca, con las de sus nombres comerciales. */}
      {accountId && <MarcasSubcuentas accountId={accountId} companyId={activa.id} quien={userName} />}
      {/* K13 · El código corto de cada local, marca y plataforma (se escribe en la analítica de la recibida). */}
      {accountId && <CodigosCortos accountId={accountId} />}
    </div>
  )
}

function Eje({ def, fila }: { def: (typeof EJES)[number]; fila: FilaEje | null }) {
  const encendido = fila?.activo ?? false
  return (
    <Tarjeta titulo={fila?.nombre ?? def.deSerie} apoyo={`Guarda ${def.queGuarda}. Sale en ${def.donde}.`}
      accion={<Chip tono={encendido ? 'seguro' : 'neutro'}>{encendido ? 'Encendido' : 'Apagado'}</Chip>}>
      <p className="s-apoyo">
        {encendido
          ? <>Se llama «{fila?.nombre}»{fila?.nombrePlural ? <> («{fila.nombrePlural}» en el menú)</> : null}.</>
          : 'Apagado: no se pide ni se enseña.'}
      </p>
    </Tarjeta>
  )
}
