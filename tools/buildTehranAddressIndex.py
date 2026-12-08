"""Generate a private, offline address index from the licensed Tehran OSM extract.
Only public street and neighbourhood names; no account or customer data.
"""
import argparse
import io
import json
import pathlib
import zipfile
import shapefile

BOUNDS = (51.231, 35.576, 51.588, 35.861)
ROAD_TYPES = {'motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','pedestrian'}
PLACE_TYPES = {'suburb','neighbourhood','quarter','hamlet'}
def inside(x,y):
    w,s,e,n=BOUNDS
    return w<=x<=e and s<=y<=n

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('archive',type=pathlib.Path)
    parser.add_argument('out',type=pathlib.Path)
    args=parser.parse_args()
    if args.out.exists():
        raise SystemExit('Refusing to overwrite an existing address index')
    names=[]; name_ids={}; roads=[]; places=[]
    def name_id(name):
        if name not in name_ids:
            name_ids[name]=len(names); names.append(name)
        return name_ids[name]
    with zipfile.ZipFile(args.archive) as z:
        for layer in ('roads','places'):
            prefix='Tehran-shp/shape/'+layer
            with shapefile.Reader(shp=io.BytesIO(z.read(prefix+'.shp')),shx=io.BytesIO(z.read(prefix+'.shx')),dbf=io.BytesIO(z.read(prefix+'.dbf')),encoding='utf-8') as reader:
                for item in reader.iterShapeRecords():
                    rec=item.record.as_dict()
                    name=str(rec.get('name') or '').strip()
                    kind=str(rec.get('type') or '')
                    if not name or len(name)>160: continue
                    shp=item.shape
                    if layer=='roads' and kind in ROAD_TYPES:
                        parts=list(shp.parts)+[len(shp.points)]
                        for a,b in zip(parts,parts[1:]):
                            for (x,y),(xx,yy) in zip(shp.points[a:b-1],shp.points[a+1:b]):
                                if inside(x,y) and inside(xx,yy):
                                    roads.append([name_id(name),round(x,7),round(y,7),round(xx,7),round(yy,7)])
                    elif layer=='places' and kind in PLACE_TYPES and shp.points:
                        x,y=shp.points[0]
                        if inside(x,y):
                            places.append([name_id(name),round(x,7),round(y,7)])
    if not roads: raise SystemExit('No named road data found')
    with args.out.open('x',encoding='utf-8') as out:
        json.dump({'version':1,'bounds':BOUNDS,'names':names,'roads':roads,'places':places},out,ensure_ascii=False,separators=(',',':'))
    print('ROAD_SEGMENTS',len(roads),'PLACE_POINTS',len(places),'BYTES',args.out.stat().st_size)
if __name__=='__main__': main()
