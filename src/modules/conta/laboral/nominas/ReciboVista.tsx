// src/modules/conta/laboral/nominas/ReciboVista.tsx
//
// NOM2d · El recibo de una persona: el líquido, lo que gana, lo que se le descuenta, lo que paga la empresa y las bases. Cada
// importe se pulsa y dice de dónde sale.

import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { eurosExactos, fechaLarga } from '@/modules/conta/lib/formato'
import { Boton } from '@/modules/conta/diseno'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Caja, PantallaLaboral, Plegado, TodaviaNo, type Pestana } from '@/modules/conta/laboral/piezas/Piezas'
import { Barra, DePrueba, Dicho, type Aviso } from './comun'
import { leerRecibo, type Recibo } from './nominasService'
import { TONO, calculadas, cifraGrande, contraElAnterior, nombreMes, partesDelBruto, sumaMeses, tituloMes, type DelRecibo, type Mes, type VistaMes } from './nominas'

const CONTINGENCIA: Record<string, string> = {
  comunes: 'Contingencias comunes', desempleo: 'Desempleo', formacion: 'Formación profesional', mei: 'Equidad entre generaciones (MEI)', accidentes: 'Accidentes de trabajo',
  accidentes_it: 'Accidentes de trabajo (baja)', accidentes_ims: 'Accidentes de trabajo (invalidez y muerte)', fogasa: 'Garantía salarial (FOGASA)', horas_extra: 'Horas extra',
}
const contingencia = (c: string) => CONTINGENCIA[c] ?? (c.charAt(0).toUpperCase() + c.slice(1)).replace(/_/g, ' ')

interface Renglon { clave: string; texto: string; importe: number; de: string }

function Renglones({ renglones, abierto, abrir }: { renglones: Renglon[]; abierto: string; abrir: (c: string) => void }) {
  if (!renglones.length) return <p className="lab-nom-nota">Nada este mes.</p>
  return (
    <ul className="lab-nom-renglones">
      {renglones.map((r) => (
        <li key={r.clave}>
          <button type="button" aria-expanded={abierto === r.clave} onClick={() => abrir(abierto === r.clave ? '' : r.clave)}>
            <span>{r.texto}</span><b>{eurosExactos(r.importe)}</b>
          </button>
          {abierto === r.clave && <p>{r.de}</p>}
        </li>
      ))}
    </ul>
  )
}

function renglonesDe(r: Recibo) {
  const gana: Renglon[] = r.lineas.filter((l) => l.clase !== 'deduccion').map((l) => ({ clave: `g${l.orden}`, texto: l.nombre, importe: Number(l.importe), de: l.explicacion }))
  const cuotas = (quien: 'trabajador' | 'empresa') => r.cuotas.filter((c) => c.paga === quien).map((c) => ({ clave: `${quien[0]}${c.orden}`, texto: contingencia(c.contingencia), importe: Number(c.importe), de: c.explicacion }))
  const resta: Renglon[] = [
    ...cuotas('trabajador'),
    { clave: 'irpf', texto: 'IRPF', importe: Number(r.irpf), de: r.detalle?.retencion?.map((x) => x.cuenta).join(' · ') || `Sobre ${eurosExactos(Number(r.base_irpf))}.` },
    ...r.lineas.filter((l) => l.clase === 'deduccion').map((l) => ({ clave: `d${l.orden}`, texto: l.nombre, importe: Number(l.importe), de: l.explicacion })),
    ...(Number(r.especie) ? [{ clave: 'especie', texto: 'Lo cobrado en especie', importe: Number(r.especie), de: 'Cuenta en el bruto y no se paga en dinero.' }] : []),
  ]
  const bases: Renglon[] = [
    { clave: 'bc', texto: 'Contingencias comunes', importe: Number(r.base_comunes), de: 'Lo que cotiza para la jubilación y las bajas, ya con su mínimo y su máximo.' },
    { clave: 'ba', texto: 'Accidentes, desempleo y formación', importe: Number(r.base_accidentes), de: 'La de comunes más las horas extra, con su mínimo y su máximo.' },
    { clave: 'bi', texto: 'IRPF', importe: Number(r.base_irpf), de: 'Lo que tributa.' },
  ]
  return { gana, resta, empresa: cuotas('empresa'), bases }
}

export default function ReciboVista({ pestanas, empresa, mes, id, vista, del, ocupado, aviso, volver, ver, recalcular }: {
  pestanas: Pestana[]; empresa: string; mes: Mes; id: string; vista: VistaMes; del: ReadonlyMap<string, DelRecibo>; ocupado: boolean; aviso: Aviso | null
  volver: () => void; ver: (id: string) => void; recalcular: (persona: string) => void
}) {
  const [abierto, setAbierto] = useState('')
  // La fecha del cálculo va en la clave: al recalcular se vuelve a leer.
  const leido = useLeer(() => leerRecibo(id), `${id}:${vista.calculado_at ?? ''}`)
  const hechas = calculadas(vista)
  const i = hechas.findIndex((f) => f.recibo_id === id)
  const fila = hechas[i]
  const atras = <button type="button" className="lab-nom-atras" onClick={volver} data-prueba="nom-volver"><ChevronLeft size={18} aria-hidden="true" />Todas las de {nombreMes(mes)}</button>
  const marco = (titulo: React.ReactNode, apoyo: string, dentro: React.ReactNode, bajo?: React.ReactNode) => (
    <PantallaLaboral pestanas={pestanas} actual="nominas" titulo={titulo} apoyo={apoyo} sobreTitulo={atras} bajoTitulo={bajo} prueba="laboral-recibo">{dentro}</PantallaLaboral>
  )
  if (leido.error) return marco('El recibo', 'No se ha podido leer.', <Caja><p role="alert">{leido.error}</p><div><Boton onClick={leido.recargar}>Volver a intentar</Boton></div></Caja>)
  if (!fila) return marco('El recibo', tituloMes(mes), <Caja><p>Esa nómina no está calculada en este mes.</p></Caja>)
  if (!leido.datos) return marco(fila.nombre, tituloMes(mes), <Caja><p role="status">Cargando…</p></Caja>)

  const r = leido.datos
  const liquido = Number(r.liquido)
  const [entero, centimos] = cifraGrande(liquido)
  const partes = partesDelBruto({ liquido, ss_trabajador: Number(r.ss_trabajador), irpf: Number(r.irpf), otros: Number(r.especie) + Number(r.descuentos) })
  const { gana, resta, empresa: paga, bases } = renglonesDe(r)
  const cond = r.entrada.condiciones?.at(-1)
  const k = r.entrada.contrato
  const otros = hechas.filter((f) => f.employee_id === fila.employee_id)
  const datos: [string, string | undefined | null][] = [
    ['Empresa', empresa], ['Trabajador', fila.nombre], ['Su NIF', r.entrada.ficha?.nif], ['Afiliación', r.entrada.ficha?.naf], ['Cuenta de cotización', cond?.cuenta_cotizacion],
    ['Contrato', k?.clave ? `${k.numero ?? ''} · clave ${k.clave}` : k?.numero], ['Alta', k?.fecha_alta ? fechaLarga(k.fecha_alta) : null], ['Grupo', cond?.grupo_cotizacion],
    ['Categoría', cond?.categoria ?? cond?.puesto], ['Convenio', cond?.convenio_codigo], ['Días', String(r.dias)],
  ]
  const vecina = (n: number) => hechas[(i + n + hechas.length) % hechas.length]

  return marco(
    <><b>{fila.nombre}</b> cobra {eurosExactos(liquido)}</>,
    `${tituloMes(mes)} · ${r.dias} días`,
    <>
      <DePrueba oficial={vista.oficial} />
      <Dicho aviso={aviso} />
      <Caja etiqueta="Resumen">
        <div className="lab-nom-dos">
          <div style={{ minWidth: 0 }}>
            <p className="lab-nom-rotulo">Líquido</p>
            <p className="lab-nom-grande" data-prueba="nom-liquido">{entero}<small>,{centimos} €</small></p>
            <p className="lab-nom-linea"><span>Sale del bruto, que es de</span><b>{eurosExactos(Number(r.devengado))}</b></p>
            <Barra partes={partes} />
            <ul className="lab-nom-leyenda">
              {partes.map((x) => <li key={x.id}><i data-tono={TONO[x.id]} aria-hidden="true" />{x.texto} <b>{eurosExactos(x.importe)}</b></li>)}
            </ul>
          </div>
          <div className="lab-nom-coste">
            <p>{r.provisional && <span className="lab-chip">Provisional</span>} <span className="lab-chip">{vista.estado ?? 'borrador'}</span></p>
            <div><b>Contra {nombreMes(sumaMeses(mes, -1))}</b><br />{contraElAnterior(vista, del, fila.employee_id)}</div>
            {fila.cambios.length > 0 && vista.puede_modificar && <Boton disabled={ocupado} onClick={() => recalcular(fila.employee_id)}>Recalcular</Boton>}
            {r.avisos.length > 0 && <ul className="lab-nom-avisos">{r.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          </div>
        </div>
      </Caja>
      {otros.length > 1 && (
        <Caja titulo="Este mes tiene dos contratos" apoyo={`Un recibo por cada uno: ${otros.map((f) => eurosExactos(f.liquido ?? 0)).join(' + ')} = ${eurosExactos(otros.reduce((s, f) => s + (f.liquido ?? 0), 0))}.`}>
          <div className="lab-nom-botones">{otros.map((f) => <Boton key={f.recibo_id} aria-pressed={f.recibo_id === id} onClick={() => ver(f.recibo_id!)}>Contrato {f.contrato} · {eurosExactos(f.liquido ?? 0)}</Boton>)}</div>
        </Caja>
      )}
      <p className="lab-nom-nota">Pulsa cualquier importe y te dice de dónde sale.</p>
      <div className="lab-nom-rejilla">
        <Caja titulo={`Lo que gana · ${eurosExactos(Number(r.devengado))}`}><Renglones renglones={gana} abierto={abierto} abrir={setAbierto} /></Caja>
        <Caja titulo={`Lo que se le descuenta · ${eurosExactos(Number(r.devengado) - liquido)}`}><Renglones renglones={resta} abierto={abierto} abrir={setAbierto} /></Caja>
        <Caja titulo={`Lo que paga la empresa además · ${eurosExactos(Number(r.ss_empresa))}`}>
          <Renglones renglones={paga} abierto={abierto} abrir={setAbierto} />
          <p className="lab-nom-linea" data-fuerte><span>Coste: bruto y Seguridad Social{Number(r.pago_delegado) ? ', menos el pago delegado' : ''}</span><b>{eurosExactos(Number(r.coste))}</b></p>
        </Caja>
        <Caja titulo="Las bases"><Renglones renglones={bases} abierto={abierto} abrir={setAbierto} /></Caja>
      </div>
      <Plegado titulo="Datos que lleva el recibo" resumen="Empresa, cuenta de cotización, afiliación, grupo, contrato y días.">
        <dl className="lab-nom-datos">{datos.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d || '—'}</dd></div>)}</dl>
      </Plegado>
      <div className="lab-nom-rejilla">
        <TodaviaNo titulo="Frente a la de Cegid" que="Bruto, líquido, Seguridad Social, IRPF y coste, lado a lado." cuando="la comparación con Cegid" />
        <TodaviaNo titulo="Su recibo en PDF" que="El modelo oficial, marcado como «Prueba» mientras las nóminas las haga Cegid." cuando="el recibo oficial" />
        <TodaviaNo titulo="Vacaciones, finiquito y pago" que="Las disfrutadas y liquidadas, el salario de tramitación y la marca de «pagada»." cuando="los finiquitos y los pagos al banco" />
        <TodaviaNo titulo="Bajas, ERTE, deducciones de la empresa y tramos de la Seguridad Social" que="Las bases de esos días y lo que la empresa se descuenta." cuando="las bajas y ausencias" />
      </div>
    </>,
    hechas.length > 1 ? (
      <div className="lab-nom-botones">
        {hechas.length > 2 && <Boton onClick={() => ver(vecina(-1).recibo_id!)}>Anterior: {vecina(-1).nombre}</Boton>}
        <Boton onClick={() => ver(vecina(1).recibo_id!)}>Siguiente: {vecina(1).nombre}</Boton>
      </div>
    ) : undefined,
  )
}
