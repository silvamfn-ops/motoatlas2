import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  ArrowUpLeft,
  ArrowUpRight,
  RotateCcw,
  Flag,
} from 'lucide-react';
import { FaixaVia, isManobraRotunda } from '../services/routingService';

interface ManeuverArrowProps {
  tipoManobra?: string;
  modificador?: string;
  saidaRotunda?: number;
  anguloSaidaRotunda?: number;
  className?: string;
  strokeWidth?: number;
  corDestaqueRotunda?: string;
  invertido?: boolean;
}

export const ManeuverArrow: React.FC<ManeuverArrowProps> = ({
  tipoManobra,
  modificador,
  saidaRotunda,
  anguloSaidaRotunda,
  className = 'w-7 h-7 text-sky-300',
  strokeWidth = 2.5,
  corDestaqueRotunda = '#fbbf24',
  invertido = false,
}) => {
  if (tipoManobra === 'arrive') {
    return <Flag className={className} strokeWidth={strokeWidth} />;
  }

  if (isManobraRotunda(tipoManobra, modificador)) {
    const exitNum = typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : 2;
    let rotationDeg = 0;
    if (typeof anguloSaidaRotunda === 'number' && Number.isFinite(anguloSaidaRotunda)) {
      rotationDeg = anguloSaidaRotunda;
    } else if (exitNum === 1) {
      rotationDeg = 82;
    } else if (exitNum === 2) {
      rotationDeg = 0;
    } else if (exitNum === 3) {
      rotationDeg = -82;
    } else if (exitNum >= 4) {
      rotationDeg = -148;
    }

    const isBold = strokeWidth >= 3.2;
    const r = 17;
    const cx = 32;
    const cy = 32;

    // Arco de circulação na rotunda (sentido anti-horário em Portugal: entra a 180° / fundo, sai a `rotationDeg`)
    // Ângulo SVG: 0° = topo (12h), +90° = direita (3h), 180° = fundo (6h), -90° = esquerda (9h)
    const startRad = Math.PI / 2; // fundo (x=32, y=49)
    const exitClockRad = ((rotationDeg - 90) * Math.PI) / 180;
    const endX = cx + r * Math.cos(exitClockRad);
    const endY = cy + r * Math.sin(exitClockRad);

    // Sentido anti-horário: de fundo (90° SVG) até ao ângulo da saída
    let sweepDelta = (90 - (rotationDeg - 90) + 360) % 360;
    if (sweepDelta < 35) sweepDelta = 35;
    const largeArcFlag = sweepDelta > 180 ? 1 : 0;
    const arcPath = `M ${cx} ${cy + r} A ${r} ${r} 0 ${largeArcFlag} 0 ${endX.toFixed(2)} ${endY.toFixed(2)}`;

    const ghostStubAngles = [82, 0, -82].filter((a) => Math.abs(a - rotationDeg) > 28);

    return (
      <div className="relative flex items-center justify-center w-full h-full">
        <svg
          viewBox="0 0 64 64"
          className={`${className} overflow-visible`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Ramais secundários (saídas não tomadas) para dar leitura imediata de rotunda real */}
          {ghostStubAngles.map((ang) => (
            <g key={ang} transform={`rotate(${ang} 32 32)`}>
              <line
                x1="32"
                y1="15"
                x2="32"
                y2="8"
                stroke="currentColor"
                strokeWidth={isBold ? 4 : 3}
                strokeOpacity="0.32"
                strokeLinecap="round"
              />
            </g>
          ))}

          {/* Anel base da rotunda */}
          <circle
            cx="32"
            cy="32"
            r={r}
            stroke="currentColor"
            strokeWidth={isBold ? 5.5 : 4.2}
            strokeOpacity="0.34"
          />

          {/* Via de aproximação inferior (entrada) */}
          <path
            d="M32 62 V49"
            stroke={corDestaqueRotunda}
            strokeWidth={isBold ? 6.8 : 5.2}
            strokeLinecap="round"
          />

          {/* Trajetória iluminada dentro da rotunda até à saída */}
          <path
            d={arcPath}
            stroke={corDestaqueRotunda}
            strokeWidth={isBold ? 6.8 : 5.2}
            strokeLinecap="round"
          />

          {/* Braço e seta direcional na posição exata da saída */}
          <g transform={`rotate(${rotationDeg} 32 32)`}>
            <path
              d="M32 15 V3.5"
              stroke={corDestaqueRotunda}
              strokeWidth={isBold ? 7.2 : 5.5}
              strokeLinecap="round"
            />
            <path
              d="M24 10.5 L32 2.5 L40 10.5"
              stroke={corDestaqueRotunda}
              strokeWidth={isBold ? 7 : 5.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>

        {/* Número da saída bem legível no centro da rotunda */}
        <span
          className={`absolute inset-0 flex items-center justify-center font-black pointer-events-none leading-none ${
            isBold ? 'text-xl sm:text-2xl' : 'text-xs'
          } ${
            invertido
              ? 'text-zinc-950'
              : 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
          }`}
        >
          {typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : '•'}
        </span>
      </div>
    );
  }

  if (modificador?.includes('uturn')) {
    return <RotateCcw className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('slight left')) {
    return <ArrowUpLeft className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('slight right')) {
    return <ArrowUpRight className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('left')) {
    return <CornerUpLeft className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('right')) {
    return <CornerUpRight className={className} strokeWidth={strokeWidth} />;
  }
  return <ArrowUp className={className} strokeWidth={strokeWidth} />;
};

interface LaneGuidanceBarProps {
  faixas?: FaixaVia[];
  grande?: boolean;
  corAtivaHex?: string;
  invertido?: boolean;
}

export const LaneGuidanceBar: React.FC<LaneGuidanceBarProps> = ({
  faixas,
  grande = false,
  corAtivaHex,
  invertido = false,
}) => {
  if (!faixas || faixas.length <= 1) return null;

  const renderIconeFaixa = (dir: FaixaVia['direcao'], ativa: boolean) => {
    const cls = `${grande ? 'w-9 h-9' : 'w-6 h-6'} ${
      ativa
        ? 'stroke-[4]'
        : invertido
        ? 'text-zinc-400 stroke-[2.2]'
        : 'text-zinc-600 stroke-[2.2]'
    }`;
    const style = ativa
      ? { color: invertido ? '#09090b' : corAtivaHex || '#fde047' }
      : undefined;

    switch (dir) {
      case 'left':
        return <CornerUpLeft className={cls} style={style} />;
      case 'slight left':
        return <ArrowUpLeft className={cls} style={style} />;
      case 'right':
        return <CornerUpRight className={cls} style={style} />;
      case 'slight right':
        return <ArrowUpRight className={cls} style={style} />;
      case 'uturn':
        return <RotateCcw className={cls} style={style} />;
      default:
        return <ArrowUp className={cls} style={style} />;
    }
  };

  return (
    <div
      className={`inline-flex items-stretch border-2 rounded-2xl overflow-hidden ${
        invertido
          ? 'divide-x-2 divide-dashed divide-zinc-500 bg-[#dfe4db] border-zinc-900 shadow-sm'
          : 'divide-x-2 divide-dashed divide-zinc-700 bg-zinc-950 border-zinc-700'
      }`}
      title="Via a seguir (Lane Guidance)"
    >
      {faixas.map((f, idx) => (
        <div
          key={idx}
          className={`flex flex-col items-center justify-center ${
            grande ? 'px-4 py-2' : 'px-3 py-1.5'
          } ${
            f.ativa
              ? invertido
                ? 'bg-amber-300/85'
                : 'bg-white/15'
              : ''
          }`}
        >
          {renderIconeFaixa(f.direcao, f.ativa)}
        </div>
      ))}
    </div>
  );
};
