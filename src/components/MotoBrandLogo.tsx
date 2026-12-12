import React, { useState, useEffect } from 'react';
import { MARCAS_MOTA } from '../data/marcasMota';

interface MotoBrandLogoProps {
  marcaId: string;
  size?: 'sm' | 'lg';
}

export const MotoBrandLogo: React.FC<MotoBrandLogoProps> = ({ marcaId, size = 'lg' }) => {
  const marca = MARCAS_MOTA.find((m) => m.id === marcaId) || MARCAS_MOTA[0];
  const [imgErro, setImgErro] = useState(false);

  useEffect(() => {
    setImgErro(false);
  }, [marcaId]);

  const dim =
    size === 'lg'
      ? 'w-32 h-32 sm:w-40 sm:h-40 rounded-[28px]'
      : 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl';

  if (imgErro) {
    return (
      <div
        className={`${dim} bg-slate-900 border-2 flex items-center justify-center shadow-xl shrink-0 px-1 text-center ${
          size === 'lg' ? 'animate-logo-pulse' : ''
        }`}
        style={{ borderColor: marca.corPrimaria }}
      >
        <span
          className={size === 'lg' ? 'text-lg font-black tracking-wide' : 'text-[9px] font-black'}
          style={{ color: marca.corPrimaria }}
        >
          {marca.nome.toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <img
      src={marca.logoPath}
      alt={marca.nome}
      onError={() => setImgErro(true)}
      className={`${dim} object-contain shrink-0 ${
        size === 'lg'
          ? 'shadow-2xl shadow-sky-500/20 animate-logo-pulse'
          : 'shadow-md border border-slate-700 bg-slate-900 p-0.5'
      }`}
    />
  );
};
