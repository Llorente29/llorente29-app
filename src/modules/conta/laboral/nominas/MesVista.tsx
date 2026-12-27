// src/modules/conta/laboral/nominas/MesVista.tsx
//
// NOM2d · ASP6a · «Calcular todas»: una cifra (el líquido) con la cuenta que la suma a la vista, lo que le cuesta a la empresa, quién no se
// ha calculado y por qué, una fila por nómina y en qué paso está el mes. Con las piezas de Sumied (EncabezadoPagina, Tarjeta, TablaLista).

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { CONTA, rutaConta } from '@/config/navegacion'
import { Link } from 'react-router-dom'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { Boton, BotonEnlace, Chip, Tarjeta } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltrosLista, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { useIsMobile } from '@/shell/useIsMobile'
import { Cuenta, DePrueba, Dicho, Pagina, type Aviso } from './comun'
import {
  PASOS, calculadas, claveMes, contraElAnterior, fuera, nombreMes, sumaMeses, tituloMes,
  type DelRecibo, type Fila, type Mes, type VistaMes,
} from './nominas'

export interface PropsMes {
  empresa: string
  mes: Mes
  maximo: Mes
  vista: VistaMes
  del: ReadonlyMap<string, DelRecibo>
  porConfirmar: number | null
  aviso: Aviso | null
  ocupado: boolean
  impide: string[] | null
  irMes: (m: Mes) => void
  verRecibo: (id: string) => void
  verConfirmar: () => void
  calcular: (personas?: string[]) => void
  pasar: (a: string) => void
}

const SIGUIENTE = {
  borrador: { a: 'revisado', texto: 'Darlo por revisado' },
  revisado: { a: 'aprobado', texto: 'Aprobarlo' },
  aprobado: { a: 'cerrado', texto: 'Cerrarlo' },
  cerrado: null,
} as const
const AYUDA_ESTADO = {
  borrador: 'Se puede recalcular las veces que haga falta. Aprobado, ya no se toca.',
  revisado: 'Para recalcular o cambiar algo, hay que volverlo a borrador.',
  aprobado: 'Ya no se recalcula ni se borra.',
  cerrado: 'Queda guardado así.',
} as const

const necesitaConfirmar = (f: Fila) => (f.motivos ?? []).some((m) => /confirm|actividad|salario|sueldo|retención/i.test(m))
const nominas = (n: number) => `${n} ${n === 1 ? 'nómina' : 'nóminas'}`

export default function MesVista(p: PropsMes) {
  const { vista: v, mes, del } = p
  const movil = useIsMobile()
  const [buscar, setBuscar] = useState('')
  const hechas = calculadas(v)
  const resto = fuera(v)
  const filas = hechas.filter((f) => f.nombre.toLocaleLowerCase('es-ES').includes(buscar.trim().toLocaleLowerCase('es-ES')))
  const pie = filas.reduce((s, f) => ({
    devengado: s.devengado + (f.devengado ?? 0), ss_trabajador: s.ss_trabajador + (f.ss_trabajador ?? 0), irpf: s.irpf + (f.irpf ?? 0), otros: s.otros + (f.otros ?? 0), liquido: s.liquido + (f.liquido ?? 0),
  }), { devengado: 0, ss_trabajador: 0, irpf: 0, otros: 0, liquido: 0 })
  const estado = v.estado ?? 'borrador'
  const borrador = estado === 'borrador'
  const puedeCalcular = v.puede_modificar && borrador && v.recibos > 0
  const t = v.totales

  // La cuenta a la vista: lo que dice la frase es lo que suma la tabla.
  const frase = v.recibos === 0
    ? `${tituloMes(mes)}: nadie de alta. ${p.empresa} no tiene a nadie con contrato este mes.`
    : hechas.length
      ? `${tituloMes(mes)}: ${nominas(hechas.length)} calculada${hechas.length === 1 ? '' : 's'}${resto.length ? ` y ${resto.length} por resolver` : ''}. Líquido ${eurosExactos(t.liquido)} = bruto ${eurosExactos(t.devengado)} − Seguridad Social ${eurosExactos(t.ss_trabajador)} − IRPF ${eurosExactos(t.irpf)}${t.otros ? ` − otros ${eurosExactos(t.otros)}` : ''}.`
      : `${tituloMes(mes)}: sin calcular. ${p.empresa} tiene ${v.personas} ${v.personas === 1 ? 'persona' : 'personas'} de alta este mes.`

  const principal = puedeCalcular
    ? <Boton variante="principal" data-prueba="nom-calcular" disabled={p.ocupado} onClick={() => p.calcular()}>{p.ocupado ? 'Calculando…' : v.filas.some((f) => f.recibo_id) ? 'Volver a calcular' : 'Calcular el mes'}</Boton>
    : undefined
  const secundarios = (
    <>
      {!!p.porConfirmar && <Boton data-prueba="nom-ir-confirmar" onClick={p.verConfirmar}>{p.porConfirmar === 1 ? 'Confirmar 1 dato' : `Confirmar ${p.porConfirmar} datos`}</Boton>}
      {p.porConfirmar === 0 && v.recibos > 0 && <Boton data-prueba="nom-ir-confirmar" onClick={p.verConfirmar}>Sueldos y retenciones</Boton>}
      <BotonEnlace a={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'nominas-pdf' })}><span data-prueba="nom-pdf">Nóminas en PDF</span></BotonEnlace>
    </>
  )

  const columnas: ColumnaLista<Fila>[] = [
    { id: 'persona', titulo: 'Persona', prioridad: 1, minimo: 200, celda: (f) => <strong>{f.nombre}</strong> },
    { id: 'bruto', titulo: 'Bruto', cifra: true, prioridad: 1, minimo: 96, celda: (f) => eurosExactos(f.devengado ?? 0) },
    { id: 'ss', titulo: 'Seguridad Social', cifra: true, prioridad: 2, minimo: 110, celda: (f) => eurosExactos(f.ss_trabajador ?? 0) },
    { id: 'irpf', titulo: 'IRPF', cifra: true, prioridad: 2, minimo: 90, celda: (f) => eurosExactos(f.irpf ?? 0) },
    { id: 'otros', titulo: 'Otros', cifra: true, prioridad: 3, minimo: 90, celda: (f) => eurosExactos(f.otros ?? 0) },
    { id: 'liquido', titulo: 'Líquido', cifra: true, prioridad: 1, minimo: 100, celda: (f) => <strong>{eurosExactos(f.liquido ?? 0)}</strong> },
    { id: 'cambio', titulo: `Contra ${nombreMes(sumaMeses(mes, -1))}`, prioridad: 4, minimo: 220, celda: (f) => <span className="lab-nom-apoyo">{contraElAnterior(v, del, f.employee_id)}</span> },
  ]

  return (
    <Pagina titulo="Nóminas" frase={frase} principal={principal} secundarios={secundarios} prueba="laboral-nominas">
      <div className="lab-nom-mes" role="group" aria-label="Mes">
        <Boton onClick={() => p.irMes(sumaMeses(mes, -1))} disabled={claveMes(mes) <= '2023-12'} aria-label="Mes anterior" data-prueba="nom-mes-antes"><ChevronLeft size={16} aria-hidden="true" /></Boton>
        <b data-prueba="nom-mes">{tituloMes(mes)}</b>
        <Boton onClick={() => p.irMes(sumaMeses(mes, 1))} disabled={claveMes(mes) >= claveMes(p.maximo)} aria-label="Mes siguiente" data-prueba="nom-mes-despues"><ChevronRight size={16} aria-hidden="true" /></Boton>
      </div>
      <DePrueba oficial={v.oficial} />
      <Dicho aviso={p.aviso} />

      {hechas.length > 0 && (
        <div className="lab-nom-dos">
          <Tarjeta titulo="Lo que cobran" apoyo="El líquido es el bruto menos lo que se descuenta.">
            <p className="lab-nom-cifra" data-prueba="nom-liquido">{eurosExactos(t.liquido)}</p>
            <Cuenta etiqueta="Del bruto al líquido" filas={[
              { texto: 'Bruto', importe: t.devengado },
              { texto: 'Su Seguridad Social', importe: t.ss_trabajador, resta: true },
              { texto: 'IRPF', importe: t.irpf, resta: true },
              ...(t.otros ? [{ texto: 'Otros descuentos', importe: t.otros, resta: true }] : []),
              { texto: 'Líquido', importe: t.liquido, total: true },
            ]} />
          </Tarjeta>
          <div data-prueba="nom-coste" className="lab-nom-lado">
            <Tarjeta titulo="Lo que le cuesta a la empresa" apoyo="El bruto más su Seguridad Social.">
              <Cuenta etiqueta="Coste para la empresa" filas={[
                { texto: 'Bruto', importe: t.devengado },
                { texto: 'Seguridad Social de la empresa', importe: t.ss_empresa },
                ...(t.pago_delegado !== 0 ? [{ texto: 'Pago delegado', importe: t.pago_delegado, resta: true }] : []),
                { texto: 'Coste', importe: t.coste, total: true },
              ]} />
              {v.provisionales > 0 && <p className="lab-nom-apoyo">Sale provisional: Sumied todavía no calcula la retención por su cuenta y usa la que se ha confirmado.</p>}
            </Tarjeta>
          </div>
        </div>
      )}

      {resto.length > 0 && (
        <Tarjeta titulo={resto.length === 1 ? 'Una nómina sin calcular' : `${resto.length} nóminas sin calcular`} apoyo={hechas.length > 0 ? 'Su dinero no está en las cifras de arriba.' : undefined}>
          <ul className="lab-nom-sin" data-prueba="nom-sin-calcular">
            {resto.map((f) => (
              <li key={`${f.employee_id}:${f.contrato_id}`} data-confirmar={necesitaConfirmar(f) || undefined}>
                <div>
                  <strong>{f.nombre}</strong>
                  <p>{f.motivos?.length ? f.motivos.join(' ') : 'Falta calcularla.'}{f.cambios.length ? ` ${f.cambios.join(' ')}` : ''}</p>
                </div>
                <div className="lab-nom-botones">
                  {necesitaConfirmar(f) && <Boton onClick={p.verConfirmar}>Ir a confirmarlo</Boton>}
                  {puedeCalcular && <Boton variante="enlace" disabled={p.ocupado} onClick={() => p.calcular([f.employee_id])}>Calcular</Boton>}
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      {hechas.length > 0 && (
        <>
          <FiltrosLista>
            <FiltroBuscar etiqueta="Buscar a una persona" placeholder="Buscar a una persona" valor={buscar} alCambiar={setBuscar} />
          </FiltrosLista>
          <TablaLista etiqueta="Nóminas del mes" columnas={columnas} filas={filas} clave={(f) => f.recibo_id!} nombre={(f) => f.nombre}
            alAbrir={(f) => p.verRecibo(f.recibo_id!)} movil={movil}
            tarjeta={(f) => (
              <span className="lab-nom-tarjeta"><strong>{f.nombre}</strong>
                <span>Líquido {eurosExactos(f.liquido ?? 0)} · bruto {eurosExactos(f.devengado ?? 0)}</span>
                <span className="lab-nom-apoyo">{contraElAnterior(v, del, f.employee_id)}</span>
              </span>
            )}
            pie={
              <span data-prueba="nom-pie">
                {filas.length === hechas.length ? `Suman ${nominas(hechas.length)}` : `Suman las que ves: ${filas.length} de ${hechas.length}`}
                {' · Bruto '}{eurosExactos(pie.devengado)}{' · Seguridad Social '}{eurosExactos(pie.ss_trabajador)}{' · IRPF '}{eurosExactos(pie.irpf)}
                {pie.otros ? <>{' · Otros '}{eurosExactos(pie.otros)}</> : null}{' · Líquido '}<b>{eurosExactos(pie.liquido)}</b>
              </span>
            }
            vacio="Nadie con ese nombre entre las nóminas calculadas." />
        </>
      )}

      {v.sin_empresa > 0 && (
        <p className="s-aviso-lista" data-prueba="nom-sin-empresa">
          En el despacho hay {v.sin_empresa === 1 ? '1 persona' : `${v.sin_empresa} personas`} sin empresa puesta. No {v.sin_empresa === 1 ? 'sale' : 'salen'} en las nóminas de nadie. <Link to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'empresas' })}>Ponerles empresa</Link>
        </p>
      )}

      {v.estado && (
        <Tarjeta titulo="Estado del mes" apoyo={AYUDA_ESTADO[estado]}
          accion={<Chip tono={estado === 'borrador' ? 'neutro' : 'seguro'}>{estado.charAt(0).toUpperCase() + estado.slice(1)}</Chip>}>
          <ol className="lab-nom-pasos">
            {PASOS.map((x, i) => <li key={x.id} data-si={i <= PASOS.findIndex((y) => y.id === estado) || undefined}><b>{x.nombre}</b>{x.texto}</li>)}
          </ol>
          {v.puede_modificar && (
            <div className="lab-nom-botones">
              {SIGUIENTE[estado] && <Boton variante="principal" data-prueba="nom-estado" disabled={p.ocupado} onClick={() => p.pasar(SIGUIENTE[estado]!.a)}>{SIGUIENTE[estado]!.texto}</Boton>}
              {estado === 'revisado' && <Boton variante="enlace" disabled={p.ocupado} onClick={() => p.pasar('borrador')}>Volver a borrador</Boton>}
            </div>
          )}
          {p.impide && (
            <div className="s-aviso-lista" data-tono="duda" role="alert" data-prueba="nom-impide"><b>Todavía no se puede</b><ul>{p.impide.map((x) => <li key={x}>{x}</li>)}</ul></div>
          )}
        </Tarjeta>
      )}
    </Pagina>
  )
}
