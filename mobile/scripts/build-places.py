#!/usr/bin/env python3
"""
Bangladesh districts and upazilas with coordinates, for choosing an area for
prayer times offline. Source: nuhil/bangladesh-geocode (open data).

Checks before writing: every point lies inside Bangladesh, every upazila is
within 90 km of its district headquarters, and the big cities sit within a
few km of their known positions.

Usage: python3 -I scripts/build-places.py <dir with districts.json, upazilas.json, divisions.json>
"""
import json, math, os, sys

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'geo', 'bd-places.json')


def rows(name):
    data = json.load(open(os.path.join(SRC, name), encoding='utf-8'))
    return [x for x in data if isinstance(x, dict) and x.get('type') == 'table'][0]['data']


def km(a, b, c, d):
    r = math.radians
    x = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(x))


KNOWN = {'Dhaka': (23.81, 90.41, 15), 'Chattogram': (22.34, 91.83, 5), 'Sylhet': (24.89, 91.87, 5), 'Rajshahi': (24.37, 88.60, 6),
         'Khulna': (22.82, 89.55, 5), 'Barishal': (22.70, 90.37, 5), 'Rangpur': (25.74, 89.25, 5), 'Mymensingh': (24.75, 90.41, 5)}


def main():
    divisions = {d['id']: d for d in rows('divisions.json')}
    districts = rows('districts.json')
    upazilas = rows('upazilas.json')
    by_id = {d['id']: d for d in districts}
    out = []
    for d in districts:
        la, lo = float(d['lat']), float(d['lon'])
        assert 20.5 <= la <= 26.7 and 88.0 <= lo <= 92.7, d
        if d['name'] in KNOWN:
            a, b, tol = KNOWN[d['name']]
            assert km(la, lo, a, b) <= tol, (d['name'], la, lo)
        div = divisions[d['division_id']]
        out.append({'t': 'd', 'en': d['name'], 'bn': d['bn_name'], 'den': div['name'], 'dbn': div['bn_name'], 'lat': round(la, 4), 'lng': round(lo, 4)})
    for u in upazilas:
        la, lo = float(u['lat']), float(u['lon'])
        d = by_id[u['district_id']]
        assert 20.5 <= la <= 26.7 and 88.0 <= lo <= 92.7, u
        assert km(la, lo, float(d['lat']), float(d['lon'])) <= 90, (u['name'], d['name'])
        out.append({'t': 'u', 'en': u['name'], 'bn': u['bn_name'], 'den': d['name'], 'dbn': d['bn_name'], 'lat': round(la, 4), 'lng': round(lo, 4)})
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(districts)} districts + {len(upazilas)} upazilas → {OUT} ({os.path.getsize(OUT) // 1024} KB)')


main()
