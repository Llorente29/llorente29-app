// FQM3 · El PDF con el logo de la empresa no pesa megas: va comprimido. Logo inventado (T11).
import { jsPDF } from 'jspdf'
import { expect, it } from 'vitest'
import { facturaQboPdf } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { deflateSync } from 'node:zlib'
function png(w:number,h:number){ const raw=Buffer.alloc((w*4+1)*h); for(let y=0;y<h;y++){raw[y*(w*4+1)]=0; for(let x=0;x<w;x++){const o=y*(w*4+1)+1+x*4; raw[o]=(x*255/w)|0; raw[o+1]=(y*255/h)|0; raw[o+2]=(x^y)&255; raw[o+3]=255}}
 const crcT=new Uint32Array(256).map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0}); const crc=(b:Buffer)=>{let c=~0;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return (~c)>>>0}
 const ch=(t:string,d:Buffer)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),ch('IHDR',ih),ch('IDAT',deflateSync(raw)),ch('IEND',Buffer.alloc(0))]).toString('base64')}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const base=(logo:any)=>({emisor:{nombre:'X',nif:'B0',direccion:['a'],contacto:null,logo},numero:'1',fecha:'2026-12-04',periodo:null,cliente:{nombre:'C',nif:null,direccion:[],codigo:1},filas:[{tipo:'linea',nombre:'a',mes:null,explicacion:null,cantidad:1,precioCent:100,importeCent:100}],pago:{forma:'x',detalle:null},porTipo:[{tipo:21,baseCent:100,ivaCent:21}],baseCent:100,ivaCent:21,retencion:null,totalCent:121,pagado:null,pie:{registro:null,datos:null}} as any)
it('FQM3 · una factura con un logo grande pesa menos de 300 KB', () => {
  const logo = { base64: png(1500, 500), formato: 'PNG' as const }
  const pdf = facturaQboPdf(jsPDF, base(logo))
  expect(pdf.length).toBeLessThan(300_000)
})
