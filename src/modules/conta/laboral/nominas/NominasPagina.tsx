// src/modules/conta/laboral/nominas/NominasPagina.tsx
//
// NOM2d (27/12/2026) · Laboral › Nóminas, igual que la maqueta aprobada por Julio: el mes de la empresa abierta, el recibo de cada
// persona y confirmar antes de calcular. El mes y lo que se mira van en la dirección (?mes=2026-12&recibo=…&vista=confirmar).

import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton } from '@/modules/conta/diseno'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { Caja, PantallaLaboral } from '@/modules/conta/laboral/piezas/Piezas'
import { pestanasLaboral } from '@/modules/conta/laboral/piezas/pestanas'
import type { Aviso } from './comun'
import MesVista from './MesVista'
import ReciboVista from './ReciboVista'
import ConfirmarVista from './ConfirmarVista'
import { calcular, confirmar, guardarActividad, leerDelRecibo, leerMes, leerPorConfirmar, pasarEstado } from './nominasService'
import { calculadas, claveMes, cuentaDeDatos, leerMesDe, sumaMeses, tituloMes, versionCnae, type Mes } from './nominas'
import './nominas.css'

const dicho = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function NominasPagina() {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const despacho = useLeer(accountId ? () => leerSoyAsesoria(accountId).catch(() => null) : null, `${accountId}:nom2d-soy`)
  const [q, setQ] = useSearchParams()
  const hoy = new Date(`${hoyEnMadrid()}T12:00:00`)
  const mes = leerMesDe(q.get('mes'), hoy)
  const empresa = activa?.id ?? null
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [impide, setImpide] = useState<string[] | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const lectura = useLeer(empresa ? async () => {
    const vista = await leerMes(empresa, mes)
    if (!vista) return { vista: null, del: new Map(), porConfirmar: null }
    const [del, porConfirmar] = await Promise.all([leerDelRecibo(calculadas(vista).map((f) => f.recibo_id!)), leerPorConfirmar(empresa, mes)])
    return { vista, del, porConfirmar }
  } : null, `${empresa}:${claveMes(mes)}:nom2d`)

  const pestanas = pestanasLaboral(despacho.datos?.asesoria === true || (despacho.datos?.clientes ?? 0) > 0)
  const marco = (apoyo: string, dentro?: React.ReactNode) => <PantallaLaboral pestanas={pestanas} actual="nominas" titulo="Nóminas" apoyo={apoyo} prueba="laboral-nominas">{dentro}</PantallaLaboral>
  if (!empresa || !activa) return marco('Elige una empresa para ver sus nóminas.')
  if (lectura.error) return marco('No se han podido leer.', <Caja><p role="alert">{lectura.error}</p><div><Boton onClick={lectura.recargar}>Volver a intentar</Boton></div></Caja>)
  if (!lectura.datos) return marco('Cargando…', <Caja><p role="status">Cargando…</p></Caja>)
  const { vista, del, porConfirmar } = lectura.datos
  if (!vista || !porConfirmar) return marco('Las nóminas son para quien administra la cuenta o lleva Laboral en esta empresa.')

  // La clave de la empresa va con cada cambio de dirección: el aviso de lo anterior no se queda.
  const ir = (m: Mes, extra: Record<string, string> = {}) => { setAviso(null); setImpide(null); setQ({ mes: claveMes(m), ...extra }) }
  const hacer = async (que: () => Promise<string>): Promise<boolean> => {
    setOcupado(true); setAviso(null); setImpide(null)
    try {
      const texto = await que()
      if (texto) setAviso({ texto })
      return true
    } catch (e) {
      setAviso({ texto: dicho(e), mal: true })
      return false
    } finally { setOcupado(false); lectura.recargar() }
  }
  const recuento = (r: { calculados: number; sin_calcular: number }) =>
    `${r.calculados} ${r.calculados === 1 ? 'nómina calculada' : 'nóminas calculadas'}${r.sin_calcular ? ` y ${r.sin_calcular} sin calcular` : ''}`
  const alCalcular = (personas?: string[]) => void hacer(async () => `Calculado ${tituloMes(mes).toLowerCase()}: ${recuento(await calcular(empresa, mes, personas))} en el mes.`)

  const recibo = q.get('recibo')
  if (q.get('vista') === 'confirmar') {
    return (
      <ConfirmarVista pestanas={pestanas} mes={mes} datos={porConfirmar} oficial={vista.oficial} ocupado={ocupado} aviso={aviso}
        puede={porConfirmar.puede_modificar} volver={() => ir(mes)}
        confirmar={(personas, texto) => hacer(async () => {
          await confirmar(empresa, mes, personas)
          try {
            const r = await calcular(empresa, mes, [...new Set(personas.map((p) => p.employee_id))])
            return `${texto} Recalculado: ${recuento(r)} en el mes.`
          } catch (e) { return `${texto} Guardado, pero no se ha podido calcular: ${dicho(e)}` }
        })}
        actividad={(cuenta, codigo) => void hacer(async () => {
          await guardarActividad(empresa, cuenta, versionCnae(mes.anio), codigo)
          return `Guardada la actividad ${codigo} de la cuenta ${cuenta}. Vuelve a calcular el mes para que cuente.`
        })} />
    )
  }
  if (recibo) {
    return (
      <ReciboVista pestanas={pestanas} empresa={activa.nombre} mes={mes} id={recibo} vista={vista} del={del} ocupado={ocupado} aviso={aviso}
        volver={() => ir(mes)} ver={(id) => ir(mes, { recibo: id })} recalcular={(persona) => alCalcular([persona])} />
    )
  }
  return (
    <MesVista pestanas={pestanas} empresa={activa.nombre} mes={mes} maximo={sumaMeses({ anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 }, 1)} vista={vista} del={del}
      porConfirmar={vista.puede_modificar && vista.recibos ? cuentaDeDatos(porConfirmar, mes.anio).pendientes : null} aviso={aviso} ocupado={ocupado} impide={impide}
      irMes={(m) => ir(m)} verRecibo={(id) => ir(mes, { recibo: id })} verConfirmar={() => ir(mes, { vista: 'confirmar' })} calcular={alCalcular}
      pasar={(a) => void (async () => {
        setOcupado(true); setAviso(null); setImpide(null)
        try {
          const r = await pasarEstado(empresa, mes, a)
          if (r.ok) setAviso({ texto: `El mes de ${tituloMes(mes).toLowerCase()} queda en «${a}».` })
          else setImpide(r.impide ?? [])
        } catch (e) { setAviso({ texto: dicho(e), mal: true }) } finally { setOcupado(false); lectura.recargar() }
      })()} />
  )
}
