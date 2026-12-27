// src/modules/conta/laboral/nominas/ConfirmarVista.tsx
//
// NOM2d · «Confirmar antes de calcular»: la actividad de cada cuenta de cotización y, persona a persona, el sueldo y la retención.
// Lo traído de Cegid no se usa hasta que alguien del despacho dice que está bien.

import { useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { eurosExactos, fechaLarga } from '@/modules/conta/lib/formato'
import { Boton } from '@/modules/conta/diseno'
import { Avatar, Caja, PantallaLaboral, type Pestana } from '@/modules/conta/laboral/piezas/Piezas'
import { DePrueba, Dicho, type Aviso } from './comun'
import {
  actividadDe, cuentaDeDatos, cuentas, deDondeLaRetencion, dudaDeSueldo, leerNumero, loQueSeManda, nombreMes, retencionPendiente,
  retencionPropuesta, sinDudas, sueldoAlMes, sueldoPendiente, versionCnae, type Mes, type PorConfirmar, type VistaConfirmar,
} from './nominas'

interface Edicion { quien: string; importes: Record<string, string>; base: string; retencion: string; error: string }
const clave = (p: PorConfirmar) => `${p.employee_id}:${p.contrato_id}`
const coma = (t: string) => t.replace('.', ',')

export default function ConfirmarVista({ pestanas, mes, datos, oficial, ocupado, aviso, puede, volver, confirmar, actividad }: {
  pestanas: Pestana[]; mes: Mes; datos: VistaConfirmar; oficial: boolean; ocupado: boolean; aviso: Aviso | null; puede: boolean
  volver: () => void
  confirmar: (personas: ReturnType<typeof loQueSeManda>[], texto: string) => Promise<boolean>
  actividad: (cuenta: string, codigo: string) => void
}) {
  const [ed, setEd] = useState<Edicion | null>(null)
  const [cnae, setCnae] = useState<Record<string, string>>({})
  const n = cuentaDeDatos(datos, mes.anio)
  const faciles = datos.personas.filter(sinDudas)
  const hechos = n.total - n.pendientes

  const cambiar = (p: PorConfirmar) => setEd({
    quien: clave(p), error: '', base: '', retencion: coma(p.retencion.confirmada ?? retencionPropuesta(p.retencion) ?? ''),
    importes: Object.fromEntries(p.conceptos.map((c) => [`${c.id}|${c.desde}`, coma(String(c.importe))])),
  })

  async function guardar(p: PorConfirmar) {
    if (!ed) return
    const importes: Record<string, number> = {}
    for (const [k, t] of Object.entries(ed.importes)) {
      const x = leerNumero(t)
      if (x === null) return setEd({ ...ed, error: 'Escribe cada importe en euros, por ejemplo 1.480,00. Un 0 lo quita.' })
      importes[k] = x
    }
    const base = p.falta_base ? leerNumero(ed.base) : null
    if (p.falta_base && !base) return setEd({ ...ed, error: 'Escribe su sueldo base de un mes entero, por ejemplo 1.480,00.' })
    const retencion = leerNumero(ed.retencion)
    if (retencion === null || retencion > 100) return setEd({ ...ed, error: 'Escribe la retención, de 0 a 100.' })
    if (await confirmar([loQueSeManda(p, { importes, base: base ?? undefined, retencion })], `Confirmado: ${p.nombre}.`)) setEd(null)
  }

  return (
    <PantallaLaboral pestanas={pestanas} actual="nominas" prueba="laboral-confirmar"
      sobreTitulo={<button type="button" className="lab-nom-atras" onClick={volver} data-prueba="nom-volver"><ChevronLeft size={18} aria-hidden="true" />Las nóminas de {nombreMes(mes)}</button>}
      titulo={n.pendientes ? <>Confirma <b>con qué se calcula</b></> : <>Ya está <b>todo confirmado</b></>}
      apoyo="Sumied trajo de Cegid lo último que cobró cada uno. Antes de calcular con ello, alguien del despacho dice que está bien.">
      <DePrueba oficial={oficial} />
      <Caja etiqueta="Lo que falta">
        <p className="lab-cifra-total" data-prueba="nom-pendientes"><b>{n.pendientes}</b> <span>{n.pendientes === 1 ? 'dato por confirmar' : 'datos por confirmar'}, de {n.total}: {n.cuentas} de actividad, {n.contratos} {n.contratos === 1 ? 'sueldo' : 'sueldos'} y {n.contratos} {n.contratos === 1 ? 'retención' : 'retenciones'}</span></p>
        <div className="lab-barra" aria-hidden="true">
          {hechos > 0 && <span data-tono="ok" style={{ flexGrow: hechos }} />}
          {n.pendientes > 0 && <span data-tono="sol" style={{ flexGrow: n.pendientes }} />}
        </div>
        <p className="lab-nom-linea"><span>Confirmados <b>{hechos}</b></span><span>Por confirmar <b>{n.pendientes}</b></span></p>
        {puede && faciles.length > 1 && (
          <div><Boton data-prueba="nom-confirmar-todos" disabled={ocupado} onClick={() => void confirmar(faciles.map((p) => loQueSeManda(p, {})), `Confirmados el sueldo y la retención de ${faciles.length} personas.`)}>Confirmar a las {faciles.length} personas sin dudas</Boton></div>
        )}
        <Dicho aviso={aviso} />
      </Caja>

      <Caja titulo="A qué se dedica la empresa" apoyo="Decide lo que paga por accidentes de trabajo. Se pone una vez por cada cuenta de cotización.">
        {cuentas(datos).length === 0 && <p className="lab-nom-nota">Ningún contrato tiene puesta la cuenta de cotización: se pone en la ficha de cada persona.</p>}
        {cuentas(datos).map((c) => {
          const a = actividadDe(datos, c, mes.anio)
          const valor = cnae[c] ?? a?.codigo ?? ''
          return (
            <form key={c} className="lab-nom-actividad" onSubmit={(e) => { e.preventDefault(); actividad(c, valor) }}>
              <label>Actividad (CNAE {versionCnae(mes.anio)}) de la cuenta {c}
                <input className="s-control" inputMode="numeric" maxLength={5} value={valor} onChange={(e) => setCnae({ ...cnae, [c]: e.target.value })} placeholder="Cuatro cifras" data-prueba="nom-cnae" disabled={!puede} />
              </label>
              {a && valor === a.codigo
                ? <span className="lab-chip" data-si><Check size={15} aria-hidden="true" />Puesta desde el {fechaLarga(a.desde)}</span>
                : <Boton type="submit" disabled={!puede || ocupado || !valor.trim()} data-prueba="nom-guardar-cnae">Guardar</Boton>}
            </form>
          )
        })}
      </Caja>

      <Caja titulo="El sueldo y la retención de cada uno" apoyo="El sueldo es el bruto de un mes entero, sin pagas. La retención que se propone es la mayor entre la última de Cegid y la que haya pedido la persona.">
        {datos.personas.length === 0 && <p className="lab-nom-nota">Nadie con contrato en este mes.</p>}
        {datos.personas.map((p) => {
          const editando = ed?.quien === clave(p)
          const pendiente = sueldoPendiente(p) || retencionPendiente(p)
          const duda = dudaDeSueldo(p)
          const varios = datos.personas.filter((x) => x.employee_id === p.employee_id).length > 1
          const propuesta = p.retencion.confirmada ?? retencionPropuesta(p.retencion)
          return (
            <div key={clave(p)} className="lab-nom-conf" data-duda={(pendiente && (duda || p.falta_base)) || undefined} data-prueba="nom-persona">
              <span className="lab-nom-quien"><Avatar nombre={p.nombre} /><span><b>{p.nombre}</b><small>{[p.condicion?.puesto, varios ? `contrato ${p.contrato}, del ${fechaLarga(p.desde)} al ${fechaLarga(p.hasta)}` : null].filter(Boolean).join(' · ')}</small></span></span>
              {editando ? (
                <>
                  <div className="lab-nom-campos">
                    {p.conceptos.map((c) => (
                      <label key={`${c.id}|${c.desde}`}>{c.nombre}{p.conceptos.filter((x) => x.codigo === c.codigo).length > 1 ? ` (del ${fechaLarga(c.desde)} al ${fechaLarga(c.hasta)})` : ''}, en euros{c.periodicidad === 'paga' ? ' por paga' : ''}
                        <input className="s-control" inputMode="decimal" value={ed.importes[`${c.id}|${c.desde}`] ?? ''} onChange={(e) => setEd({ ...ed, error: '', importes: { ...ed.importes, [`${c.id}|${c.desde}`]: e.target.value } })} data-prueba="nom-sueldo" />
                      </label>
                    ))}
                    {p.falta_base && <label>Sueldo base al mes, en euros<input className="s-control" inputMode="decimal" value={ed.base} onChange={(e) => setEd({ ...ed, error: '', base: e.target.value })} data-prueba="nom-sueldo-base" /></label>}
                  </div>
                  <div className="lab-nom-campos">
                    <label>Retención, en %<input className="s-control" inputMode="decimal" value={ed.retencion} onChange={(e) => setEd({ ...ed, error: '', retencion: e.target.value })} data-prueba="nom-retencion" /></label>
                  </div>
                  <div className="lab-nom-botones">
                    <Boton variante="principal" disabled={ocupado} onClick={() => void guardar(p)} data-prueba="nom-guardar">Guardar</Boton>
                    <Boton variante="enlace" onClick={() => setEd(null)}>Cancelar</Boton>
                  </div>
                  {ed.error && <p className="lab-nom-impide" role="alert">{ed.error}</p>}
                </>
              ) : (
                <>
                  <div className="lab-nom-dato">Sueldo al mes<b>{p.conceptos.length ? eurosExactos(sueldoAlMes(p)) : 'No está'}</b>
                    <small>{p.falta_base ? 'Falta su sueldo base.' : duda ? 'Tiene dos sueldos base a la vez: pon a 0 el que sobra.' : p.conceptos.map((c) => `${c.nombre} ${eurosExactos(c.importe)}${c.periodicidad === 'paga' ? ' por paga' : ''}`).join(' · ')}{p.conceptos.some((c) => c.copiado) ? ' · De su nómina de Cegid.' : ''}</small>
                  </div>
                  <div className="lab-nom-dato">Retención<b>{propuesta === null ? 'No está' : `${coma(propuesta)} %`}</b><small>{deDondeLaRetencion(p.retencion)}</small></div>
                  <div className="lab-nom-botones">
                    {!pendiente && <span className="lab-chip" data-si><Check size={15} aria-hidden="true" />Confirmado</span>}
                    {puede && sinDudas(p) && <Boton disabled={ocupado} data-prueba="nom-esta-bien" onClick={() => void confirmar([loQueSeManda(p, {})], `Confirmado: ${p.nombre}.`)}>Está bien</Boton>}
                    {puede && <Boton variante="enlace" data-prueba="nom-cambiar" onClick={() => cambiar(p)}>Cambiar</Boton>}
                  </div>
                </>
              )}
            </div>
          )
        })}
        <p className="lab-nom-nota">Queda apuntado quién lo confirmó y cuándo. Cambiarlo aquí no cambia nada en Cegid.</p>
      </Caja>
    </PantallaLaboral>
  )
}
