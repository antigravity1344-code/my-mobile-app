'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normalizeOrderLocation } = require('./orderLocation');
const STEP = 0.005;
const ROAD_LIMIT = 100;
const PLACE_LIMIT = 650;
const MAX_BYTES = 24 * 1024 * 1024;
const key = (x,y) => Math.floor(x/STEP)+':'+Math.floor(y/STEP);
const finite = v => typeof v === 'number' && Number.isFinite(v);
let cache;
function buildAddressIndex(raw) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.bounds) || raw.bounds.length !== 4 ||
      !raw.bounds.every(finite) || !Array.isArray(raw.names) || raw.names.length > 100000 ||
      !Array.isArray(raw.roads) || raw.roads.length > 500000 || !Array.isArray(raw.places) ||
      raw.places.length > 50000) throw new Error('Invalid offline address index');
  const [west,south,east,north] = raw.bounds;
  if (west>=east || south>=north || east-west>2 || north-south>2 ||
      west < -180 || east > 180 || south < -85 || north > 85) throw new Error('Invalid coverage');
  const inside = (x,y) => finite(x) && finite(y) && x>=west && x<=east && y>=south && y<=north;
  const name = i => Number.isInteger(i) && typeof raw.names[i]==='string' &&
    raw.names[i].trim() && raw.names[i].length<=160 ? raw.names[i].trim() : null;
  const buckets = new Map(), places = [];
  for (const r of raw.roads) {
    if (!Array.isArray(r)||r.length!==5||!name(r[0])||!inside(r[1],r[2])||!inside(r[3],r[4])) continue;
    const minX=Math.floor(Math.min(r[1],r[3])/STEP), maxX=Math.floor(Math.max(r[1],r[3])/STEP);
    const minY=Math.floor(Math.min(r[2],r[4])/STEP), maxY=Math.floor(Math.max(r[2],r[4])/STEP);
    if ((maxX-minX+1)*(maxY-minY+1)>1000) continue;
    for (let x=minX;x<=maxX;x++) for (let y=minY;y<=maxY;y++) {
      const k=x+':'+y;
      if (!buckets.has(k)) buckets.set(k,[]);
      buckets.get(k).push(r);
    }
  }
  for(const p of raw.places) if(Array.isArray(p)&&p.length===3&&name(p[0])&&inside(p[1],p[2])) places.push(p);
  return { lookup(value) {
    const point=normalizeOrderLocation(value);
    if (!point || !inside(point.longitude,point.latitude)) return null;
    const {longitude:x,latitude:y}=point;
    const mx=111320*Math.cos(y*Math.PI/180),my=110540;
    const distance=(ax,ay,bx,by)=>{
      ax=(ax-x)*mx; bx=(bx-x)*mx; ay=(ay-y)*my; by=(by-y)*my;
      const dx=bx-ax,dy=by-ay;
      const denom=dx*dx+dy*dy;
      const t=denom?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/denom)):0;
      return Math.hypot(ax+t*dx,ay+t*dy);
    };
    let street=null,best=ROAD_LIMIT;
    const cx=Math.floor(x/STEP),cy=Math.floor(y/STEP);
    for(let i=cx-1;i<=cx+1;i++) for(let j=cy-1;j<=cy+1;j++) {
      for(const r of buckets.get(i+':'+j)||[]) {
        const d=distance(r[1],r[2],r[3],r[4]);
        if(d<best){best=d;street=name(r[0]);}
      }
    }
    if(!street) return null;
    let nearbyArea=null,areaDist=PLACE_LIMIT;
    for(const p of places){
      const d=Math.hypot((p[1]-x)*mx,(p[2]-y)*my);
      if(d<areaDist){areaDist=d;nearbyArea=name(p[0]);}
    }
    return { street, nearbyArea, distanceMeters:Math.round(best), approximate:true };
  }};
}
function reverseBookingAddress(value, env=process.env) {
  const file=env.PAKSHO_BOOKING_ADDRESS_INDEX;
  if(env.PAKSHO_BOOKING_MAP_ENABLED!=='1'||typeof file!=='string'||!path.isAbsolute(file))return null;
  if(!cache||cache.file!==file){
    try{
      const real=fs.realpathSync(file), st=fs.statSync(real);
      if(!st.isFile()||st.size>MAX_BYTES)return null;
      cache={file,index:buildAddressIndex(JSON.parse(fs.readFileSync(real,'utf8')))};
    }catch{return null;}
  }
  return cache.index.lookup(value);
}
module.exports={buildAddressIndex,reverseBookingAddress};
