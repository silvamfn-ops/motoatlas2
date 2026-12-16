import React from 'react';
import { MARCAS_MOTA } from '../data/marcasMota';

interface MotoBrandLogoProps {
  marcaId: string;
  size?: 'sm' | 'lg';
}

export const MotoBrandLogo: React.FC<MotoBrandLogoProps> = ({ marcaId, size = 'lg' }) => {
  const marca = MARCAS_MOTA.find((m) => m.id === marcaId) || MARCAS_MOTA[0];
  const dim = size === 'lg' ? 104 : 44;

  const renderSimbolo = () => {
    switch (marca.id) {
      case 'honda':
        return (
          <g>
            {/* Asa estilizada dourada */}
            <path
              d="M22 66 L36 30 L50 56 L62 26 L78 66 Z"
              fill={marca.corPrimaria}
              stroke={marca.corSecundaria}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect x="20" y="70" width="60" height="6" rx="3" fill={marca.corSecundaria} />
          </g>
        );
      case 'yamaha':
        return (
          <g>
            <circle cx="50" cy="50" r="34" fill="none" stroke={marca.corSecundaria} strokeWidth="4" />
            {/* 3 Diapasões cruzados */}
            <line x1="50" y1="18" x2="50" y2="82" stroke={marca.corSecundaria} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="22" y1="34" x2="78" y2="66" stroke={marca.corSecundaria} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="78" y1="34" x2="22" y2="66" stroke={marca.corSecundaria} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="50" cy="50" r="7" fill={marca.corPrimaria} />
          </g>
        );
      case 'bmw':
        return (
          <g>
            <circle cx="50" cy="50" r="36" fill="#0f172a" stroke="#e2e8f0" strokeWidth="4" />
            <path d="M50 50 L50 22 A28 28 0 0 1 78 50 Z" fill="#0066b1" />
            <path d="M50 50 L22 50 A28 28 0 0 1 50 22 Z" fill="#ffffff" />
            <path d="M50 50 L50 78 A28 28 0 0 1 22 50 Z" fill="#0066b1" />
            <path d="M50 50 L78 50 A28 28 0 0 1 50 78 Z" fill="#ffffff" />
            <circle cx="50" cy="50" r="28" fill="none" stroke="#94a3b8" strokeWidth="2" />
          </g>
        );
      case 'ducati':
        return (
          <g>
            <path
              d="M24 22 L76 22 L72 62 C68 78 50 86 50 86 C50 86 32 78 28 62 Z"
              fill={marca.corPrimaria}
              stroke="#ffffff"
              strokeWidth="3.5"
            />
            <path d="M26 52 Q50 40 74 52" fill="none" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          </g>
        );
      case 'ktm':
        return (
          <g>
            <rect x="16" y="30" width="68" height="40" rx="10" fill={marca.corPrimaria} />
            <text
              x="50"
              y="57"
              textAnchor="middle"
              fill="#ffffff"
              fontWeight="900"
              fontSize="22"
              fontFamily="sans-serif"
              letterSpacing="1"
            >
              KTM
            </text>
          </g>
        );
      case 'triumph':
        return (
          <g>
            <polygon
              points="50,16 82,34 82,66 50,84 18,66 18,34"
              fill="#0f172a"
              stroke={marca.corSecundaria}
              strokeWidth="3.5"
            />
            <path d="M24 50 L76 50" stroke={marca.corSecundaria} strokeWidth="5" strokeLinecap="round" />
            <circle cx="50" cy="50" r="10" fill={marca.corPrimaria} />
          </g>
        );
      case 'kawasaki':
        return (
          <g>
            <polygon points="24,22 44,22 44,78 24,78" fill={marca.corPrimaria} />
            <polygon points="46,50 76,22 76,40 58,50 76,60 76,78" fill={marca.corPrimaria} />
          </g>
        );
      case 'suzuki':
        return (
          <g>
            <path
              d="M66 26 L36 26 L26 42 L64 58 L54 74 L26 74"
              fill="none"
              stroke={marca.corPrimaria}
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      case 'aprilia':
        return (
          <g>
            <polygon
              points="50,20 80,76 62,76 50,52 38,76 20,76"
              fill={marca.corPrimaria}
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </g>
        );
      case 'harley':
        return (
          <g>
            <polygon
              points="22,26 78,26 74,66 50,82 26,66"
              fill="#0f172a"
              stroke={marca.corPrimaria}
              strokeWidth="4"
            />
            <rect x="14" y="42" width="72" height="16" rx="3" fill={marca.corPrimaria} />
          </g>
        );
      case 'royalenfield':
        return (
          <g>
            <circle cx="50" cy="50" r="34" fill="#1e1b18" stroke={marca.corPrimaria} strokeWidth="4" />
            <polygon points="28,62 34,36 50,48 66,36 72,62" fill={marca.corPrimaria} />
          </g>
        );
      case 'motoatlas':
      default:
        return (
          <g>
            {/* Estrada sinuosa + Seta de Navegação */}
            <path
              d="M24 78 C24 58, 76 52, 76 24"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="6"
              strokeLinecap="round"
              opacity="0.45"
            />
            <polygon
              points="50,16 74,76 50,62 26,76"
              fill={marca.corPrimaria}
              stroke="#ffffff"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </g>
        );
    }
  };

  return (
    <div
      className="inline-flex items-center justify-center rounded-2xl bg-slate-900 border-2 shadow-xl shrink-0"
      style={{
        width: dim,
        height: dim,
        borderColor: marca.corPrimaria,
        boxShadow: `0 0 24px ${marca.corPrimaria}33`,
      }}
    >
      <svg width={dim * 0.82} height={dim * 0.82} viewBox="0 0 100 100">
        {renderSimbolo()}
      </svg>
    </div>
  );
};
