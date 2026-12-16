import { useState } from 'react';
import { Platform, Pressable, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText, TSpan } from 'react-native-svg';

import { Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

function useWidth(initial = 320) {
  const [w, setW] = useState(initial);
  return [w, (e: LayoutChangeEvent) => setW(Math.max(120, Math.round(e.nativeEvent.layout.width)))] as const;
}

export type Slice = { key: string; value: number; color: string };

/** Donut chart of positive values. */
export function Donut({ slices, size = 180, thickness = 26, center, onSlicePress }: { slices: Slice[]; size?: number; thickness?: number; center?: string; onSlicePress?: (key: string) => void }) {
  const theme = useTheme();
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  // A touch on the ring is turned into an angle (clockwise from the top) to find the slice under the finger.
  const press = (e: GestureResponderEvent) => {
    if (!onSlicePress || total <= 0) return;
    const dx = e.nativeEvent.locationX - c;
    const dy = e.nativeEvent.locationY - c;
    const dist = Math.hypot(dx, dy);
    if (dist < r - thickness / 2 - 10 || dist > r + thickness / 2 + 10) return;
    let angle = Math.atan2(dx, -dy);
    if (angle < 0) angle += 2 * Math.PI;
    let acc = 0;
    for (const sl of slices) {
      acc += (sl.value / total) * 2 * Math.PI;
      if (angle <= acc) return onSlicePress(sl.key);
    }
  };
  return (
    <Pressable onPress={press} accessibilityRole={onSlicePress ? 'button' : undefined} style={{ alignItems: 'center', justifyContent: 'center', width: size, height: size, alignSelf: 'center' }}>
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
    </Pressable>
  );
}

/** Rounds a raw step up to 1, 2, 5 or 10 times a power of ten. */
function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** Evenly spaced axis values covering [min, max], always including 0 when it is inside. */
export function axisTicks(min: number, max: number, count = 3): number[] {
  const span = max - min || 1;
  const step = niceStep(span / count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) out.push(Math.round(v / step) * step);
  return out;
}

// SVG text falls back to a serif face on the web; native uses the system font.
const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;
const AXIS_W = 46;
const TIP_H = 22;

function useCompact(decimals: number) {
  const { locale } = useApp();
  const nf = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  return (v: number) => nf.format(v / 10 ** decimals);
}

/** A small dark label above the selected bar or point. */
function Tip({ x, parts, width, fill }: { x: number; parts: { text: string; color: string }[]; width: number; fill: string }) {
  const chars = parts.reduce((n, p) => n + p.text.length, 0) + (parts.length - 1) * 3;
  const w = Math.min(width - 4, chars * 6.6 + 18);
  const left = Math.max(2, Math.min(width - w - 2, x - w / 2));
  return (
    <G pointerEvents="none">
      <Rect x={left} y={0} width={w} height={TIP_H} rx={5} fill={fill} />
      <SvgText fontFamily={FONT} x={left + w / 2} y={15} fontSize={12} fontWeight="600" textAnchor="middle">
        {parts.map((p, i) => (
          <TSpan key={i} fill={p.color}>{i ? '  ·  ' : ''}{p.text}</TSpan>
        ))}
      </SvgText>
    </G>
  );
}

function YAxis({ ticks, y, width, label, grid, text }: { ticks: number[]; y: (v: number) => number; width: number; label: (v: number) => string; grid: string; text: string }) {
  return (
    <G>
      {ticks.map((v) => (
        <G key={v}>
          <Line x1={AXIS_W} x2={width} y1={y(v)} y2={y(v)} stroke={grid} strokeWidth={0.75} />
          <SvgText fontFamily={FONT} x={AXIS_W - 6} y={y(v) + 4} fontSize={11} fill={text} textAnchor="end">{label(v)}</SvgText>
        </G>
      ))}
    </G>
  );
}

export type BarDatum = { key: string; label: string; fullLabel: string; values: number[] };

/**
 * Bars per slot (one series, or two side by side) with a labelled vertical axis.
 * Touch a bar to highlight it and read its date and amount; touch it again to clear.
 * Values are minor units; `decimals` only shapes the axis labels.
 */
export function BarSeries({ data, colors, height = 190, decimals = 2, fmt }: { data: BarDatum[]; colors: string[]; height?: number; decimals?: number; fmt: (v: number) => string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  const [sel, setSel] = useState<string | null>(null);
  const compact = useCompact(decimals);
  const max = Math.max(1, ...data.flatMap((d) => d.values));
  const ticks = axisTicks(0, max);
  const top = ticks[ticks.length - 1] || 1;
  const padT = TIP_H + 8;
  const padB = 22;
  const innerH = height - padT - padB;
  const plotW = w - AXIS_W - 4;
  const slot = plotW / Math.max(1, data.length);
  const n = colors.length;
  const bw = Math.max(2, Math.min(18, (slot * 0.7) / n));
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 38))));
  const selected = data.find((d) => d.key === sel);
  const selX = selected ? AXIS_W + data.indexOf(selected) * slot + slot / 2 : 0;
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <YAxis ticks={ticks} y={y} width={w - 4} label={compact} grid={theme.border} text={theme.textSecondary} />
        {data.map((d, i) => {
          const cx = AXIS_W + i * slot + slot / 2;
          const dim = sel !== null && sel !== d.key;
          return (
            <G key={d.key} opacity={dim ? 0.35 : 1}>
              {d.values.map((v, j) => {
                const h = Math.max(v > 0 ? 1.5 : 0, (v / top) * innerH);
                return <Rect key={j} x={cx - (bw * n) / 2 + j * bw} y={padT + innerH - h} width={Math.max(1, bw - (n > 1 ? 1 : 0))} height={h} rx={Math.min(3, bw / 2)} fill={colors[j]} />;
              })}
              {i % step === 0 ? <SvgText fontFamily={FONT} x={cx} y={height - 6} fontSize={11} fill={theme.textSecondary} textAnchor="middle">{d.label}</SvgText> : null}
            </G>
          );
        })}
        {selected ? <Tip x={selX} width={w} fill={theme.text} parts={selected.values.map((v, j) => ({ text: fmt(v), color: colors[j] }))} /> : null}
      </Svg>
      <View style={{ position: 'absolute', left: AXIS_W, top: padT, width: plotW, height: innerH + padB, flexDirection: 'row' }}>
        {data.map((d) => (
          <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={d.fullLabel} onPress={() => setSel((x) => (x === d.key ? null : d.key))} style={{ flex: 1 }} />
        ))}
      </View>
    </View>
  );
}

export type LinePoint = { key: string; label: string; fullLabel: string; value: number };

/** Line over time with a labelled vertical axis (negative values allowed) and touch-to-read points. */
export function LineChart({ points, height = 190, color, decimals = 2, fmt }: { points: LinePoint[]; height?: number; color: string; decimals?: number; fmt: (v: number) => string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  const [sel, setSel] = useState<string | null>(null);
  const compact = useCompact(decimals);
  if (points.length < 2) return <View onLayout={onLayout} style={{ height }} />;
  const ticks = axisTicks(Math.min(...points.map((p) => p.value), 0), Math.max(...points.map((p) => p.value), 1));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1] || 1;
  const padT = TIP_H + 8;
  const padB = 22;
  const innerH = height - padT - padB;
  const plotW = w - AXIS_W - 12;
  const x = (i: number) => AXIS_W + 6 + (i * plotW) / (points.length - 1);
  const y = (v: number) => padT + innerH - ((v - lo) / (hi - lo || 1)) * innerH;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotW / 44))));
  const selIndex = points.findIndex((p) => p.key === sel);
  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <YAxis ticks={ticks} y={y} width={w - 4} label={compact} grid={theme.border} text={theme.textSecondary} />
        <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {points.length <= 40 ? points.map((p, i) => <Circle key={p.key} cx={x(i)} cy={y(p.value)} r={p.key === sel ? 5 : 2.5} fill={color} />) : null}
        {points.map((p, i) => (i % step === 0 ? <SvgText fontFamily={FONT} key={`l${p.key}`} x={x(i)} y={height - 6} fontSize={11} fill={theme.textSecondary} textAnchor="middle">{p.label}</SvgText> : null))}
        {selIndex >= 0 ? <Tip x={x(selIndex)} width={w} fill={theme.text} parts={[{ text: fmt(points[selIndex].value), color: theme.background }]} /> : null}
      </Svg>
      <View style={{ position: 'absolute', left: AXIS_W + 6 - plotW / (points.length - 1) / 2, top: padT, width: plotW + plotW / (points.length - 1), height: innerH + padB, flexDirection: 'row' }}>
        {points.map((p) => (
          <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={p.fullLabel} onPress={() => setSel((x) => (x === p.key ? null : p.key))} style={{ flex: 1 }} />
        ))}
      </View>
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
