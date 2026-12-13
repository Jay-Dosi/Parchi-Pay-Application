import React from 'react';
import Svg, { Circle, Ellipse, Line, Path, Polyline, Polygon, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';

interface IconProps {
  size?: number;
  color?: string;
}

export function MicIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x={9} y={3} width={6} height={11} rx={3} />
      <Path d="M5 11a7 7 0 0 0 14 0" />
      <Line x1={12} y1={18} x2={12} y2={22} />
      <Line x1={8} y1={22} x2={16} y2={22} />
    </Svg>
  );
}

export function SpeakerIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Polygon points="4,9 9,9 14,5 14,19 9,15 4,15" />
      <Path d="M18 8a5 5 0 0 1 0 8" />
    </Svg>
  );
}

export function LedgerIcon({ size = 20, color = colors.ink }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x={4} y={3} width={16} height={18} rx={2} />
      <Line x1={8} y1={8} x2={16} y2={8} />
      <Line x1={8} y1={12} x2={16} y2={12} />
      <Line x1={8} y1={16} x2={13} y2={16} />
    </Svg>
  );
}

export function TrendIcon({ size = 20, color = colors.ink }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Polyline points="3,17 9,11 13,15 21,7" />
      <Polyline points="16,7 21,7 21,12" />
    </Svg>
  );
}

export function ReportIcon({ size = 20, color = colors.ink }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x={3} y={4} width={18} height={16} rx={2} />
      <Line x1={3} y1={9} x2={21} y2={9} />
      <Line x1={9} y1={9} x2={9} y2={20} />
    </Svg>
  );
}

export function PrintIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5}>
      <Polyline points="6,9 6,3 18,3 18,9" />
      <Rect x={3} y={9} width={18} height={9} />
      <Rect x={6} y={14} width={12} height={7} />
    </Svg>
  );
}

export function ShareIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5}>
      <Circle cx={18} cy={5} r={2.5} />
      <Circle cx={6} cy={12} r={2.5} />
      <Circle cx={18} cy={19} r={2.5} />
      <Line x1={8.3} y1={10.9} x2={15.7} y2={6.1} />
      <Line x1={8.3} y1={13.1} x2={15.7} y2={17.9} />
    </Svg>
  );
}

export function CopyIcon({ size = 16, color = colors.ink }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5}>
      <Rect x={9} y={9} width={11} height={11} rx={2} />
      <Path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Svg>
  );
}

export function QrScanIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5}>
      <Path d="M4 8V4h4M16 4h4v4M4 16v4h4M16 20h4v-4" />
      <Rect x={8} y={8} width={8} height={8} />
    </Svg>
  );
}

export function LockIcon({ size = 24, color = colors.stamp }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5}>
      <Rect x={5} y={11} width={14} height={10} rx={2} />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </Svg>
  );
}

export function LogOutIcon({ size = 18, color = colors.ink }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <Polyline points="16 17 21 12 16 7" />
      <Line x1={21} y1={12} x2={9} y2={12} />
    </Svg>
  );
}

export function EyeIcon({ size = 18, color = colors.ink3 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <Circle cx={12} cy={12} r={3} />
    </Svg>
  );
}

export function EyeOffIcon({ size = 18, color = colors.ink3 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <Path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <Line x1={1} y1={1} x2={23} y2={23} />
    </Svg>
  );
}

export function ChevronIcon({ size = 16, color = colors.ink, up = false }: IconProps & { up?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {up ? <Polyline points="18,15 12,9 6,15" /> : <Polyline points="6,9 12,15 18,9" />}
    </Svg>
  );
}

export function DashedRule({ width = '100%', color = colors.ink }: { width?: number | string; color?: string }) {
  return (
    <Svg width={width} height={2} viewBox="0 0 400 2" preserveAspectRatio="none">
      <Line x1={0} y1={1} x2={400} y2={1} stroke={color} strokeWidth={1.5} strokeDasharray="6,4" />
    </Svg>
  );
}
