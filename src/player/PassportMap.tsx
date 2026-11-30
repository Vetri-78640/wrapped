'use client';

import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { geoEqualEarth, geoPath, geoCentroid } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countries from 'i18n-iso-countries';
import world from 'world-atlas/countries-110m.json';

const W = 800, H = 420;

/** World map with each country you listened to lit, sized by share of plays. */
export default function PassportMap({ shares, ink, lit, glow }: {
  shares: { code: string; share: number }[]; ink: string; lit: string; glow: string;
}) {
  const { paths, pins } = useMemo(() => {
    const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
    const geo = feature(topo, topo.objects.countries);
    const projection = geoEqualEarth().fitSize([W, H], geo);
    const path = geoPath(projection);
    const byId = new Map(shares.map((s) => [countries.alpha2ToNumeric(s.code), s.share]));
    const max = Math.max(...shares.map((s) => s.share), 0.01);
    const paths = geo.features.map((f, i) => ({ key: `${f.id ?? 'x'}-${i}`, d: path(f) ?? '', share: f.id ? byId.get(String(f.id)) ?? 0 : 0 }));
    const pins = geo.features
      .filter((f) => f.id && byId.has(String(f.id)))
      .map((f) => {
        const [x, y] = projection(geoCentroid(f)) ?? [0, 0];
        return { id: String(f.id), x, y, r: 4 + 14 * Math.sqrt((byId.get(String(f.id)) ?? 0) / max) };
      })
      .sort((a, b) => b.r - a.r);
    return { paths, pins };
  }, [shares]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Countries your music came from">
      {paths.map((p) => (
        <path key={p.key} d={p.d} fill={p.share ? lit : ink} fillOpacity={p.share ? 0.35 + 0.65 * Math.min(1, p.share * 4) : 1}
          stroke="rgba(0,0,0,0.25)" strokeWidth={0.5} />
      ))}
      {pins.map((p, i) => (
        <motion.circle key={p.id} cx={p.x} cy={p.y} fill={glow} stroke="#120a1c" strokeWidth={2}
          initial={{ r: 0 }} animate={{ r: p.r }}
          transition={{ delay: 0.5 + i * 0.08, type: 'spring', stiffness: 260, damping: 14 }} />
      ))}
    </svg>
  );
}
