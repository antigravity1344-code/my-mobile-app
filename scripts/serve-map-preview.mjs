import http from 'node:http';
import { deflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

// Synthetic QA imagery only: no external requests, location logs or persistence.
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
function chunk(type,data) {
  const name=Buffer.from(type,'ascii'), length=Buffer.alloc(4), crc=Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name,data])));
  return Buffer.concat([length,name,data,crc]);
}
export function fixtureTile(z,x,y) {
  const size=256, pixels=Buffer.alloc((size*3+1)*size);
  for(let row=0;row<size;row++) for(let col=0;col<size;col++) {
    const i=row*(size*3+1)+1+col*3;
    const line=row%64<2||col%64<2;
    const tone=(Math.floor(col/32)+Math.floor(row/32)+x+y)%2===0?210:232;
    pixels[i]=line?95:tone;
    pixels[i+1]=line?110:tone-10+(z%4)*2;
    pixels[i+2]=line?120:tone-22;
  }
  const header=Buffer.alloc(13);
  header.writeUInt32BE(size,0); header.writeUInt32BE(size,4); header[8]=8; header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
export function createFixtureServer({ tileRoot } = {}) {
  return http.createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET'){res.writeHead(405);res.end();return;}
    if(req.url==='/health'){res.writeHead(200,{'Content-Type':'text/plain'});res.end(tileRoot?'tehran-local-map-pilot':'synthetic-map-fixture');return;}
    const match=/^\/api\/booking-map\/(tiles|real-tiles)\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(req.url??'');
    if(!match){res.writeHead(404);res.end();return;}
    const [z,x,y]=match.slice(2).map(Number);
    // Deliberately omit high-detail zooms to test fallback.
    if(z<10||z>(tileRoot?17:16)||x>=2**z||y>=2**z||match[1] !== (tileRoot?'real-tiles':'tiles')){res.writeHead(404);res.end();return;}
    let png;
    if (tileRoot) {
      try { png=await readFile(join(resolve(tileRoot),String(z),String(x),String(y)+'.png')); }
      catch { res.writeHead(404);res.end();return; }
    } else { png=fixtureTile(z,x,y); }
    res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length});res.end(png);
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const tileRoot=process.env.PAKSHO_PREVIEW_REAL_TILE_DIR || undefined;
  createFixtureServer({tileRoot}).listen(8091,'127.0.0.1',()=>console.log(tileRoot?'Tehran local map pilot ready (loopback only)':'Synthetic map fixture ready (loopback only)'));
}
