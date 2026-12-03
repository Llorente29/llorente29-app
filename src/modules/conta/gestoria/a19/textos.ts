// src/modules/conta/gestoria/a19/textos.ts
//
// A19 · Los textos de ayuda de la pantalla «El mes», en un solo fichero: los usa la pantalla (el panel «¿Cómo funciona?» y
// la explicación de cada cifra y de cada estado) y los usará la guía de usuario. Sin jerga: aquí no aparecen las palabras
// de GoCardless que no usa un administrativo.

/** El panel «¿Cómo funciona?»: de 3 a 5 líneas. */
export const COMO_FUNCIONA = {
  titulo: '¿Cómo funciona?',
  lineas: [
    'Esta es la lista de lo que hay que cobrar este mes a cada cliente, cómo lo paga y si ya ha pagado.',
    'Sale sola de las cuotas que GoCardless tiene programadas, de los cobros del banco y de lo que se devolvió en meses anteriores y aún no se ha pagado. Nadie tiene que teclear nada.',
    'Cada fila cambia sola cuando GoCardless cobra o devuelve: no hace falta tocar nada.',
    'Si una cuota se devuelve, el cliente queda en «Devueltos»: hay que reclamárselo. Cuando pague, por la vía que sea, sale de esa lista.',
    '«Sin cargo» son clientes activos en Bitrix24 a los que nadie ha cobrado este mes: mira si pagan por transferencia o si falta darles de alta en GoCardless.',
  ],
} as const

/** Lo que explica cada cifra de arriba, al pasar el ratón o al tocarla. */
export const AYUDA_CIFRA = {
  tenia: 'Todo lo que había que cobrar este mes: las cuotas de GoCardless de este mes y lo cobrado por el banco o con tarjeta. No incluye lo devuelto de meses anteriores.',
  cobrado: 'Lo que ya ha entrado este mes, por GoCardless, por el banco o con tarjeta. Es lo que se factura.',
  devuelto: 'Lo que GoCardless intentó cobrar este mes y el banco del cliente devolvió, o que no se llegó a cobrar. Debajo, lo que se devolvió en meses anteriores y sigue sin pagar.',
  enCurso: 'Lo que aún no se sabe si se ha cobrado: cuotas que GoCardless tiene programadas o que ya ha pedido al banco del cliente.',
  sinCargo: 'Clientes activos en Bitrix24 con esta empresa a los que nadie ha cobrado este mes. No se pone importe: su cuota no se puede saber con seguridad.',
} as const

/** Lo que explica cada estado, al pasar el ratón o al tocarlo. */
export const AYUDA_ESTADO: Readonly<Record<string, string>> = {
  previsto: 'GoCardless lo cobrará el día que se indica. Aún no ha pasado nada.',
  mandado: 'GoCardless ya lo ha pedido al banco del cliente. En unos días se sabe si ha pagado.',
  cobrado: 'Cobrado. Ya se puede facturar.',
  devuelto: 'El banco del cliente lo devolvió o no se llegó a cobrar. Hay que reclamarlo.',
  reclamado: 'Ya se le ha reclamado al cliente. Falta que pague.',
  pagado: 'Lo que se había devuelto ya está pagado.',
  incobrable: 'Se ha dado por perdido.',
  anulado: 'Ya no se espera: la ficha se unió a otra o la cuota se quitó en GoCardless. No cuenta en las cifras.',
  sinCargo: 'Activo en Bitrix24 y sin ninguna cuota este mes: nadie le ha cobrado.',
}

/** Las palabras de la pantalla que se repiten. */
export const PALABRAS = {
  titulo: (mes: string) => `Cobros de ${mes}`,
  pregunta: '¿Qué se cobra este mes, cómo y quién ha pagado?',
  buscar: 'Buscar cliente o código',
  filtros: { todos: 'Todos', cobrados: 'Cobrados', devueltos: 'Devueltos', sinCargo: 'Sin cargo' },
  columnas: { codigo: 'Código', cliente: 'Cliente', tenia: 'Tenía que', cobrado: 'Cobrado', devuelto: 'Devuelto', estado: 'Estado' },
  abrirFicha: 'Abrir ficha',
  vacio: 'Ningún cliente encaja con lo que buscas.',
  cerrar: 'Cerrar',
} as const

/** Por qué se devolvió, en palabras de la calle (de la causa que da GoCardless). */
export const MOTIVO_CORTO: Readonly<Record<string, string>> = {
  insufficient_funds: 'sin saldo',
  refer_to_payer: 'el banco no lo paga',
  refund_requested: 'el cliente lo reclamó a su banco',
  account_blocked_for_any_financial_transaction: 'cuenta bloqueada',
  bank_account_closed: 'cuenta cerrada',
  bank_account_transferred: 'cuenta cambiada',
  mandate_cancelled: 'canceló la domiciliación',
  payment_cancelled: 'no se llegó a cobrar',
  return_on_odd_settlement_cycle: 'el banco lo devolvió',
  direct_debit_not_allowed: 'su cuenta no admite recibos',
}
