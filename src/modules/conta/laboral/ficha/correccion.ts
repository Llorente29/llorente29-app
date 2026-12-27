// src/modules/conta/laboral/ficha/correccion.ts
//
// LSE1c · Lo que dice «Estaba mal puesta», antes y después (regla 8).

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function avisoDeCorreccion(h: { contratos: number; nominas: number }): string {
  return `Se mueven ${cuantos(h.contratos, 'contrato', 'contratos')} y ${cuantos(h.nominas, 'nómina', 'nóminas')}. Si tiene un centro de la empresa anterior, se le quita. Revisa después su cuenta de cotización y sus turnos.`
}

export function hechoDeCorreccion(nombre: string, empresa: string, r: { contratos: number; nominas: number; sinCentro: boolean }): string {
  return `Corregido: ${nombre} está ahora en ${empresa}, con ${cuantos(r.contratos, 'contrato', 'contratos')} y ${cuantos(r.nominas, 'nómina', 'nóminas')}.${r.sinCentro ? ' Se ha quitado su centro: ponle uno de esa empresa.' : ''}`
}
