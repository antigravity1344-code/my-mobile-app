#!/usr/bin/env python3
"""Offline raster tiles from the verified BBBike Tehran OSM shapefile.

No external tile downloads, no user coordinates, no web service.
Dependencies: Python 3, PyShp, Pillow, Noto Sans Arabic.
Trial extent: overview of the dataset through z16; a bounded central area at z17-19.
"""
import argparse
import collections
import io
import math
import pathlib
import zipfile

import shapefile
from PIL import Image, ImageDraw, ImageFont, features

SIZE = 256
# Dataset coverage (WGS84); not a guarantee of street or building completeness.
OVERVIEW = (51.231, 35.576, 51.588, 35.861)
# Deliberately limited high-zoom pilot around central Tehran, not customer data.
DETAIL = (51.374, 35.677, 51.404, 35.702)
BACKGROUND = '#f3f1ec'
FONTS = '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf'
LAYERS = ('landuse', 'natural', 'buildings', 'waterways', 'roads', 'places')
MAJOR = {'motorway', 'trunk', 'primary', 'secondary'}
MINOR = {'tertiary', 'residential', 'unclassified', 'living_street', 'service'}
GREEN = {'park', 'forest', 'wood', 'grass', 'garden', 'recreation_ground', 'meadow', 'cemetery', 'village_green'}
WATER = {'water', 'riverbank', 'reservoir', 'basin', 'lake', 'pond'}


def project(lon, lat, zoom):
    scale = SIZE * (2 ** zoom)
    phi = math.radians(max(-85.05112878, min(85.05112878, lat)))
    return (lon + 180) / 360 * scale, (1 - math.asinh(math.tan(phi)) / math.pi) / 2 * scale


def tile_bounds(bounds, zoom):
    west, south, east, north = bounds
    x0, y0 = project(west, north, zoom)
    x1, y1 = project(east, south, zoom)
    return math.floor(x0/SIZE), math.floor(y0/SIZE), math.floor(x1/SIZE), math.floor(y1/SIZE)


def rank_road(kind):
    if kind.endswith('_link'):
        kind = kind[:-5]
    return {'motorway': 5, 'trunk': 4, 'primary': 3, 'secondary': 2, 'tertiary': 1}.get(kind, 0)


def style(layer, kind, zoom):
    if layer in ('landuse', 'natural'):
        if kind in GREEN:
            return 0, 'polygon', '#d2e7c7', 1
        if kind in WATER:
            return 1, 'polygon', '#a8d7e8', 1
        if zoom >= 13 and kind in ('residential', 'commercial', 'industrial', 'retail'):
            return 0, 'polygon', '#e7e5df', 1
    elif layer == 'buildings' and zoom >= 16:
        return 2, 'polygon', '#d4c9bf', 1
    elif layer == 'waterways' and zoom >= 13:
        return 3, 'line', '#9dcfe4', 2 if zoom >= 16 else 1
    elif layer == 'roads':
        rank = rank_road(kind)
        if zoom <= 12 and rank < 2:
            return None
        if zoom == 13 and rank < 1:
            return None
        if zoom == 14 and rank < 1 and kind not in MINOR:
            return None
        if rank == 0 and kind not in MINOR and zoom < 16:
            return None
        width = max(1, int((1.1 + rank * 0.5) * 2 ** ((zoom - 15) / 2)))
        width = min(18, width)
        color = '#f3c779' if rank >= 4 else '#ffe1a0' if rank >= 2 else '#ffffff'
        return 4 + rank, 'road', color, width
    elif layer == 'places':
        if zoom <= 12 and kind not in ('city', 'town'):
            return None
        if zoom <= 14 and kind not in ('city', 'town', 'suburb', 'village'):
            return None
        return 20, 'point', '#64748b', 1
    return None


def load_features(archive):
    result = {}
    with zipfile.ZipFile(archive) as z:
        for layer in LAYERS:
            prefix = 'Tehran-shp/shape/' + layer
            with shapefile.Reader(shp=io.BytesIO(z.read(prefix+'.shp')),
                                  shx=io.BytesIO(z.read(prefix+'.shx')),
                                  dbf=io.BytesIO(z.read(prefix+'.dbf')),
                                  encoding='utf-8') as reader:
                records = []
                for item in reader.iterShapeRecords():
                    shp = item.shape
                    if not shp.points:
                        continue
                    rec = item.record.as_dict()
                    # Keep real source names and features only.
                    parts = list(shp.parts) + [len(shp.points)] if shp.parts else [0, len(shp.points)]
                    lines = [shp.points[parts[i]:parts[i+1]] for i in range(len(parts)-1)]
                    records.append((str(rec.get('type') or ''), str(rec.get('name') or '')[:80], lines))
                result[layer] = records
                print(layer, len(records), flush=True)
    return result


def draw_zoom(data, out, zoom, bounds, *, font_path=FONTS, display_name=lambda name: name):
    xmin, ymin, xmax, ymax = tile_bounds(bounds, zoom)
    total = (xmax-xmin+1)*(ymax-ymin+1)
    if total > 12000:
        raise ValueError(f'bounded trial tile limit exceeded at zoom {zoom}: {total}')
    buckets = collections.defaultdict(list)
    for layer, records in data.items():
        for kind, name, segments in records:
            sty = style(layer, kind, zoom)
            if sty is None:
                continue
            order, mode, color, width = sty
            for segment in segments:
                if not segment:
                    continue
                pts = [project(x,y,zoom) for x,y in segment]
                xs, ys = zip(*pts)
                xlo = max(xmin, math.floor((min(xs)-width-2)/SIZE))
                xhi = min(xmax, math.floor((max(xs)+width+2)/SIZE))
                ylo = max(ymin, math.floor((min(ys)-width-2)/SIZE))
                yhi = min(ymax, math.floor((max(ys)+width+2)/SIZE))
                if xlo > xhi or ylo > yhi:
                    continue
                feature = (order, mode, color, width, pts, name)
                for x in range(xlo,xhi+1):
                    for y in range(ylo,yhi+1):
                        buckets[(x,y)].append(feature)
    font = ImageFont.truetype(font_path, 12 if zoom < 16 else 13)
    for x in range(xmin,xmax+1):
        for y in range(ymin,ymax+1):
            img = Image.new('RGB',(SIZE,SIZE),BACKGROUND)
            d = ImageDraw.Draw(img)
            labels = []
            for order,mode,color,width,pts,name in sorted(buckets.get((x,y),()),key=lambda f:f[0]):
                points = [(a-x*SIZE,b-y*SIZE) for a,b in pts]
                if mode == 'polygon' and len(points) >= 3:
                    d.polygon(points, fill=color)
                elif mode in ('road','line') and len(points) >= 2:
                    if mode == 'road' and width >= 2:
                        d.line(points, fill='#b9b5ad', width=width+2, joint='curve')
                    d.line(points,fill=color,width=width,joint='curve')
                    if name and zoom >= 15 and (order >= 5 or zoom >= 17):
                        a,b = points[len(points)//2]
                        if 8 <= a <= 248 and 8 <= b <= 248:
                            labels.append((order,a,b,name))
                elif mode == 'point':
                    a,b = points[0]
                    if name and 5 <= a <= 251 and 5 <= b <= 251:
                        labels.append((30,a,b,name))
            occupied = []
            names = set()
            for rank,a,b,name in sorted(labels,key=lambda q:-q[0]):
                if name in names:
                    continue
                label = display_name(name)
                box = d.textbbox((a,b),label,font=font,anchor='mm',stroke_width=1)
                if box[0]<2 or box[1]<2 or box[2]>254 or box[3]>254:
                    continue
                if any(box[0]<p[2]+3 and box[2]>p[0]-3 and box[1]<p[3]+3 and box[3]>p[1]-3 for p in occupied):
                    continue
                d.text((a,b),label,font=font,fill='#334155',anchor='mm',stroke_width=1,stroke_fill='#ffffff')
                occupied.append(box)
                names.add(name)
            folder=out/str(zoom)/str(x)
            folder.mkdir(parents=True,exist_ok=True)
            img.save(folder/f'{y}.png',compress_level=3)
    print(f'zoom={zoom} rendered={total} tiles with geographic data={len(buckets)}',flush=True)
    return total


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('archive',type=pathlib.Path)
    parser.add_argument('out',type=pathlib.Path)
    parser.add_argument('--max-zoom',type=int,default=19,choices=range(10,20))
    args=parser.parse_args()
    if args.out.exists():
        raise SystemExit('Refusing to overwrite an existing tile directory')
    if not pathlib.Path(FONTS).is_file() or not features.check_feature('raqm'):
        raise SystemExit('Arabic text shaping or font is unavailable')
    args.out.mkdir(parents=True)
    data=load_features(args.archive)
    total=0
    for z in range(10,args.max_zoom+1):
        total += draw_zoom(data,args.out,z,OVERVIEW if z<=16 else DETAIL)
    print('TOTAL_TILES',total,flush=True)


if __name__ == '__main__':
    main()
