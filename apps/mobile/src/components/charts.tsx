import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

function useWidth(initial = 320) {
  const [w, setW] = useState(initial);
  return [w, (e: LayoutChangeEvent) => setW(Math.max(120, Math.round(e.nativeEvent.layout.width)))] as const;
}

export type Slice = { key: string; value: number; color: string };

/** Donut chart of positive values. */
export function Donut({ slices, size = 180, thickness = 26, center }: { slices: Slice[]; size?: number; thickness?: number; center?: string }) {
  const theme = useTheme();
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', width: size, height: size, alignSelf: 'center' }}>
      {/* Rotated with a plain style transform (SVG rotation props warn on web); the label is overlaid. */}
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }} accessibilityLabel="Donut chart">
        <Circle cx={c} cy={c} r={r} stroke={theme.backgroundElement} strokeWidth={thickness} fill="none" />
        {total > 0 &&
          slices.map((s) => {
            const len = (s.value / total) * circ;
            const el = (
              <Circle key={s.key} cx={c} cy={c} r={r} stroke={s.color} strokeWidth={thickness} fill="none" strokeDasharray={`${Math.max(0, len - 1.5)} ${circ}`} strokeDashoffset={-offset} />
            );
            offset += len;
            return el;
          })}
      </Svg>
      {center ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
          <Txt variant="headline" adjustsFontSizeToFit numberOfLines={1} style={{ maxWidth: size - thickness * 2 - 8 }}>{center}</Txt>
        </View>
      ) : null}
    </View>
  );
}

export type BarGroup = { label: string; a: number; b: number };

/** Grouped bars (income = a, expense = b) per label. */
export function GroupedBars({ data, height = 170, colorA, colorB }: { data: BarGroup[]; height?: number; colorA: string; colorB: string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const padB = 22;
  const innerH = height - padB;
  const slot = w / Math.max(1, data.length);
  const bw = Math.min(18, slot / 3);
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <Line x1={0} y1={innerH} x2={w} y2={innerH} stroke={theme.border} strokeWidth={1} />
        {data.map((d, i) => {
          const x = i * slot + slot / 2;
          const ha = (d.a / max) * (innerH - 4);
          const hb = (d.b / max) * (innerH - 4);
          return (
            <G key={d.label}>
              <Rect x={x - bw - 1} y={innerH - ha} width={bw} height={ha} rx={3} fill={colorA} />
              <Rect x={x + 1} y={innerH - hb} width={bw} height={hb} rx={3} fill={colorB} />
              <SvgText x={x} y={height - 6} fontSize={11} fill={theme.textSecondary} textAnchor="middle">{d.label}</SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export type Point = { label: string; value: number };

/** Simple area-less line chart (supports negative values). */
export function LineChart({ points, height = 150, color }: { points: Point[]; height?: number; color: string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  if (points.length < 2) return <View onLayout={onLayout} style={{ height }} />;
  const padB = 22;
  const padT = 8;
  const innerH = height - padB - padT;
  const min = Math.min(...points.map((p) => p.value), 0);
  const max = Math.max(...points.map((p) => p.value), 1);
  const span = max - min || 1;
  const x = (i: number) => 8 + (i * (w - 16)) / (points.length - 1);
  const y = (v: number) => padT + innerH - ((v - min) / span) * innerH;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const step = Math.ceil(points.length / 6);
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <Line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke={theme.border} strokeWidth={1} />
        <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <Circle key={p.label} cx={x(i)} cy={y(p.value)} r={3} fill={color} />
        ))}
        {points.map((p, i) =>
          i % step === 0 || i === points.length - 1 ? (
            <SvgText key={`l${p.label}`} x={x(i)} y={height - 6} fontSize={11} fill={theme.textSecondary} textAnchor="middle">{p.label}</SvgText>
          ) : null,
        )}
      </Svg>
    </View>
  );
}

/** Thin bar series (e.g. daily spending). */
export function MiniBars({ values, height = 90, color }: { values: number[]; height?: number; color: string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  const max = Math.max(1, ...values);
  const slot = w / Math.max(1, values.length);
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <Line x1={0} x2={w} y1={height - 1} y2={height - 1} stroke={theme.border} strokeWidth={1} />
        {values.map((v, i) => {
          const h = (v / max) * (height - 6);
          return <Rect key={i} x={i * slot + slot * 0.15} y={height - 1 - h} width={Math.max(1, slot * 0.7)} height={h} rx={1.5} fill={color} />;
        })}
      </Svg>
    </View>
  );
}

export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
      {items.map((i) => (
        <View key={i.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i.color }} />
          <Txt variant="caption" color="textSecondary">{i.label}</Txt>
        </View>
      ))}
    </View>
  );
}
