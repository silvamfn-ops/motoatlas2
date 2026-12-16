import React from 'react';
import { FaixaRodagem, isManobraRotunda } from '../services/routingService';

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

/**
 * Converte a saída da rotunda (1.ª, 2.ª, 3.ª, 4.ª...) ou ângulo geométrico real
 * num ângulo em graus no relógio (0° = cima/em frente, 90° = direita, 180° = baixo/inversão, 270° = esquerda).
 * Portugal/Espanha: circulação pela direita (sentido anti-horário na rotunda).
 */
function calcularAnguloSaidaRotunda(saida?: number, anguloReal?: number): number {
  if (typeof anguloReal === 'number' && Number.isFinite(anguloReal)) {
    return ((anguloReal % 360) + 360) % 360;
  }
  if (!saida || saida <= 0) return 0;
  if (saida === 1) return 90; // 1.ª saída -> Direita (3 horas)
  if (saida === 2) return 0; // 2.ª saída -> Em frente (12 horas)
  if (saida === 3) return 270; // 3.ª saída -> Esquerda (9 horas)
  return 180; // 4.ª ou mais -> Inversão / Retorno (6 horas)
}

/**
 * Gera um arco SVG suave ao longo do anel da rotunda (sentido anti-horário: 180° -> 90° -> 0° -> 270° -> 180°)
 * desde a entrada inferior (50, 74) até ao ângulo da saída escolhida.
 */
function gerarArcoRotundaSVG(anguloAlvo: number): string {
  const cx = 50;
  const cy = 50;
  const r = 24;

  // Normalizar o ângulo no sentido anti-horário a partir de 180° (base/entrada):
  // Entrada = 0° percorridos; Direita (90°) = 90° percorridos; Frente (0°) = 180°; Esquerda (270°) = 270°; Retorno (180°) = 335°
  let percorrido = (180 - anguloAlvo + 360) % 360;
  if (percorrido < 35) percorrido = 335; // Volta completa para inversão de marcha

  const radInicio = Math.PI; // (50, 74) - fundo do anel
  const radFim = radInicio - (percorrido * Math.PI) / 180;

  const x1 = cx + r * Math.sin(radInicio);
  const y1 = cy - r * Math.cos(radInicio);
  const x2 = cx + r * Math.sin(radFim);
  const y2 = cy - r * Math.cos(radFim);

  const largeArcFlag = percorrido > 180 ? 1 : 0;
  // sweepFlag = 0 desenha exatamente no sentido anti-horário no sistema de coordenadas SVG
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArcFlag} 0 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

/**
 * Seta vetorial de alto contraste (estilo Garmin / TomTom Rider) para manobras de mota,
 * com diagrama real da rotunda (anel completo + arco percorrido + saída destacada e número da saída no centro).
 */
export const ManeuverArrow: React.FC<ManeuverArrowProps> = ({
  tipoManobra = '',
  modificador = '',
  saidaRotunda,
  anguloSaidaRotunda,
  className = 'w-14 h-14 text-sky-300',
  strokeWidth = 4,
  corDestaqueRotunda,
  invertido = false,
}) => {
  const tipo = tipoManobra.toLowerCase();
  const mod = modificador.toLowerCase();

  // 1. Chegada ao destino (Bandeira axadrezada / Alvo)
  if (tipo === 'arrive') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <circle cx="50" cy="42" r="24" stroke="currentColor" strokeWidth={strokeWidth} />
        <circle cx="50" cy="42" r="9" fill="currentColor" />
        <path
          d="M50 66 L50 88 M32 88 L68 88"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // 2. Rotunda (anel completo + arco do trajeto + braço de saída + número da saída no centro)
  if (isManobraRotunda(tipo, mod)) {
    const angulo = calcularAnguloSaidaRotunda(saidaRotunda, anguloSaidaRotunda);
    const arcoPath = gerarArcoRotundaSVG(angulo);
    const corAnelBase = invertido ? 'rgba(9, 9, 11, 0.25)' : 'rgba(255, 255, 255, 0.24)';

    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        {/* Haste vertical de entrada na rotunda (baixo) */}
        <path
          d="M50 93 L50 74"
          stroke="currentColor"
          strokeWidth={strokeWidth + 0.5}
          strokeLinecap="round"
        />

        {/* Anel completo da rotunda (guia visual de fundo) */}
        <circle
          cx="50"
          cy="50"
          r="24"
          stroke={corAnelBase}
          strokeWidth={strokeWidth + 0.5}
        />

        {/* Arco destacado do percurso dentro da rotunda até à saída */}
        <path
          d={arcoPath}
          stroke={corDestaqueRotunda || 'currentColor'}
          strokeWidth={strokeWidth + 1.2}
          strokeLinecap="round"
        />

        {/* Braço e ponta da seta da saída exata */}
        <g transform={`rotate(${angulo} 50 50)`}>
          <path
            d="M50 26 L50 9"
            stroke={corDestaqueRotunda || 'currentColor'}
            strokeWidth={strokeWidth + 1.2}
            strokeLinecap="round"
          />
          <polyline
            points="38,19 50,7 62,19"
            stroke={corDestaqueRotunda || 'currentColor'}
            strokeWidth={strokeWidth + 1.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Número da saída no interior da rotunda */}
        {typeof saidaRotunda === 'number' && saidaRotunda > 0 && (
          <text
            x="50"
            y="57"
            textAnchor="middle"
            fill={corDestaqueRotunda || 'currentColor'}
            fontWeight="900"
            fontSize="22"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {saidaRotunda}ª
          </text>
        )}
      </svg>
    );
  }

  // 3. Inversão de marcha (U-turn)
  if (mod === 'uturn') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M66 86 L66 38 A18 18 0 0 0 30 38 L30 76"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="16,62 30,78 44,62"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 4. Virar à esquerda (90 graus)
  if (mod === 'left') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M68 88 L68 46 Q68 34 56 34 L22 34"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="36,20 20,34 36,48"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 5. Curva fechada à esquerda
  if (mod === 'sharp left') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M68 88 L68 32 L26 68"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="24,48 24,70 46,68"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 6. Manter-se / Ligeiramente à esquerda
  if (mod === 'slight left') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M62 88 L62 56 L32 22"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="30,42 30,20 52,22"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 7. Virar à direita (90 graus)
  if (mod === 'right') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M32 88 L32 46 Q32 34 44 34 L78 34"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="64,20 80,34 64,48"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 8. Curva fechada à direita
  if (mod === 'sharp right') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M32 88 L32 32 L74 68"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="76,48 76,70 54,68"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 9. Manter-se / Ligeiramente à direita
  if (mod === 'slight right') {
    return (
      <svg viewBox="0 0 100 100" fill="none" className={className}>
        <path
          d="M38 88 L38 56 L68 22"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="70,42 70,20 48,22"
          stroke="currentColor"
          strokeWidth={strokeWidth + 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // 10. Seguir em frente (Padrão)
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className}>
      <path
        d="M50 88 L50 18"
        stroke="currentColor"
        strokeWidth={strokeWidth + 1.5}
        strokeLinecap="round"
      />
      <polyline
        points="30,38 50,16 70,38"
        stroke="currentColor"
        strokeWidth={strokeWidth + 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface LaneGuidanceBarProps {
  faixas?: FaixaRodagem[];
  grande?: boolean;
  corAtivaHex?: string;
  invertido?: boolean;
}

/**
 * Barra de Assistência de Faixas de Rodagem (Lane Guidance) de alto contraste para mota
 */
export const LaneGuidanceBar: React.FC<LaneGuidanceBarProps> = ({
  faixas,
  grande = false,
  corAtivaHex,
  invertido = false,
}) => {
  if (!faixas || faixas.length <= 1) return null;

  const boxSize = grande ? 'w-12 h-14' : 'w-8 h-9';
  const iconSize = grande ? 'w-9 h-9' : 'w-5 h-5';

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border ${
        invertido
          ? 'bg-[#dfe4db] border-zinc-800'
          : 'bg-slate-950/90 border-slate-700'
      }`}
    >
      {faixas.map((faixa, idx) => {
        const dir = faixa.direcoes[0] || 'straight';
        return (
          <div
            key={idx}
            style={
              faixa.ativa && corAtivaHex
                ? { borderColor: corAtivaHex, color: corAtivaHex }
                : undefined
            }
            className={`${boxSize} rounded-xl flex items-center justify-center border-2 transition-all ${
              faixa.ativa
                ? invertido
                  ? 'bg-[#e7ebe4] border-zinc-950 text-zinc-950 scale-105 shadow-md'
                  : 'bg-amber-400/20 border-amber-400 text-amber-300 scale-105 shadow-md'
                : invertido
                ? 'bg-[#d4dcd0] border-zinc-400 text-zinc-500 opacity-50'
                : 'bg-slate-900 border-slate-800 text-slate-600 opacity-45'
            }`}
          >
            <ManeuverArrow
              modificador={dir === 'straight' ? '' : dir}
              strokeWidth={faixa.ativa ? 5 : 3.5}
              className={iconSize}
            />
          </div>
        );
      })}
    </div>
  );
};
