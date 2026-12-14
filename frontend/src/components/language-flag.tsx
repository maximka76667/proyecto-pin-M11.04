import { useId } from 'react';
import Svg, { ClipPath, Defs, G, Line, Rect } from 'react-native-svg';

import { FlagColors as F } from '@/constants/theme';
import type { AppLanguage } from '@/lib/i18n';

type Props = {
  code: AppLanguage;
  // Ancho de la bandera en px; el alto mantiene la proporción clásica 3:2
  size?: number;
};

// Banderas rectangulares (3:2) en SVG (sin emojis, para verse nítidas e idénticas en Windows,
// iOS y Android, incluyendo la Ikurriña y la Senyera valenciana)
export function LanguageFlag({ code, size = 24 }: Props) {
  const clipId = `flag-${code}-${useId().replace(/:/g, '')}`;
  const height = Math.round((size * 2) / 3);

  return (
    <Svg width={size} height={height} viewBox="0 0 30 20" aria-hidden>
      <Defs>
        <ClipPath id={clipId}>
          <Rect x={0.5} y={0.5} width={29} height={19} rx={2.5} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipId})`}>
        {code === 'es' ? (
          <>
            <Rect x={0} y={0} width={30} height={5} fill={F.red} />
            <Rect x={0} y={5} width={30} height={10} fill={F.yellow} />
            <Rect x={0} y={15} width={30} height={5} fill={F.red} />
          </>
        ) : code === 'en' ? (
          <>
            <Rect x={0} y={0} width={30} height={20} fill={F.navy} />
            <Line x1={0} y1={0} x2={30} y2={20} stroke={F.white} strokeWidth={4.6} />
            <Line x1={30} y1={0} x2={0} y2={20} stroke={F.white} strokeWidth={4.6} />
            <Line x1={0} y1={0} x2={30} y2={20} stroke={F.red} strokeWidth={2} />
            <Line x1={30} y1={0} x2={0} y2={20} stroke={F.red} strokeWidth={2} />
            <Rect x={12} y={0} width={6} height={20} fill={F.white} />
            <Rect x={0} y={7} width={30} height={6} fill={F.white} />
            <Rect x={13.2} y={0} width={3.6} height={20} fill={F.red} />
            <Rect x={0} y={8.2} width={30} height={3.6} fill={F.red} />
          </>
        ) : code === 'eu' ? (
          <>
            <Rect x={0} y={0} width={30} height={20} fill={F.red} />
            <Line x1={0} y1={0} x2={30} y2={20} stroke={F.green} strokeWidth={4.2} />
            <Line x1={30} y1={0} x2={0} y2={20} stroke={F.green} strokeWidth={4.2} />
            <Rect x={12.6} y={0} width={4.8} height={20} fill={F.white} />
            <Rect x={0} y={7.6} width={30} height={4.8} fill={F.white} />
          </>
        ) : code === 'va' ? (
          <>
            <Rect x={0} y={0} width={30} height={20} fill={F.yellow} />
            <Rect x={8.5} y={2.22} width={21.5} height={2.22} fill={F.red} />
            <Rect x={8.5} y={6.67} width={21.5} height={2.22} fill={F.red} />
            <Rect x={8.5} y={11.11} width={21.5} height={2.22} fill={F.red} />
            <Rect x={8.5} y={15.56} width={21.5} height={2.22} fill={F.red} />
            <Rect x={0} y={0} width={8.5} height={20} fill={F.blue} />
            <Rect x={2.6} y={7} width={3.3} height={6} rx={1} fill={F.yellow} />
          </>
        ) : code === 'pl' ? (
          <>
            <Rect x={0} y={0} width={30} height={10} fill={F.white} />
            <Rect x={0} y={10} width={30} height={10} fill={F.crimson} />
          </>
        ) : (
          <>
            <Rect x={0} y={0} width={30} height={6.67} fill={F.white} />
            <Rect x={0} y={6.67} width={30} height={6.67} fill={F.blue} />
            <Rect x={0} y={13.33} width={30} height={6.67} fill={F.red} />
          </>
        )}
      </G>
      <Rect
        x={0.6}
        y={0.6}
        width={28.8}
        height={18.8}
        rx={2.5}
        fill="none"
        stroke={F.ring}
        strokeWidth={1.1}
      />
    </Svg>
  );
}
