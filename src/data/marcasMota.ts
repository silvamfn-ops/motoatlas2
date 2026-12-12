export interface MarcaMotaConfig {
  id: string;
  nome: string;
  logoPath: string;
  corPrimaria: string;
  corSecundaria: string;
  lema: string;
}

export const MARCAS_MOTA: MarcaMotaConfig[] = [
  {
    id: 'motoatlas',
    nome: 'MotoAtlas Original',
    logoPath: './logos/motoatlas.png',
    corPrimaria: '#38bdf8',
    corSecundaria: '#f59e0b',
    lema: 'Cockpit Premium • Curvas • Radares PT/ES',
  },
  {
    id: 'honda',
    nome: 'Honda',
    logoPath: './logos/honda.png',
    corPrimaria: '#ef4444',
    corSecundaria: '#ffffff',
    lema: 'The Power of Dreams • Cockpit Edition',
  },
  {
    id: 'yamaha',
    nome: 'Yamaha',
    logoPath: './logos/yamaha.png',
    corPrimaria: '#2563eb',
    corSecundaria: '#38bdf8',
    lema: 'Revs Your Heart • Cockpit Edition',
  },
  {
    id: 'suzuki',
    nome: 'Suzuki',
    logoPath: './logos/suzuki.png',
    corPrimaria: '#0284c7',
    corSecundaria: '#facc15',
    lema: 'Way of Life! • Cockpit Edition',
  },
  {
    id: 'bmw',
    nome: 'BMW Motorrad',
    logoPath: './logos/bmw.png',
    corPrimaria: '#38bdf8',
    corSecundaria: '#ef4444',
    lema: 'Make Life a Ride • Cockpit Edition',
  },
  {
    id: 'kawasaki',
    nome: 'Kawasaki',
    logoPath: './logos/kawasaki.png',
    corPrimaria: '#22c55e',
    corSecundaria: '#a3e635',
    lema: 'Let the Good Times Roll • Cockpit Edition',
  },
  {
    id: 'ducati',
    nome: 'Ducati',
    logoPath: './logos/ducati.png',
    corPrimaria: '#dc2626',
    corSecundaria: '#f8fafc',
    lema: 'Style • Sophistication • Performance',
  },
  {
    id: 'ktm',
    nome: 'KTM',
    logoPath: './logos/ktm.png',
    corPrimaria: '#f97316',
    corSecundaria: '#ffffff',
    lema: 'READY TO RACE • Cockpit Edition',
  },
  {
    id: 'triumph',
    nome: 'Triumph',
    logoPath: './logos/triumph.png',
    corPrimaria: '#e2e8f0',
    corSecundaria: '#f59e0b',
    lema: 'For the Ride • Cockpit Edition',
  },
  {
    id: 'benelli',
    nome: 'Benelli',
    logoPath: './logos/benelli.png',
    corPrimaria: '#16a34a',
    corSecundaria: '#ef4444',
    lema: 'Pure Passion Since 1911',
  },
  {
    id: 'cfmoto',
    nome: 'CFMOTO',
    logoPath: './logos/cfmoto.png',
    corPrimaria: '#06b6d4',
    corSecundaria: '#94a3b8',
    lema: 'Experience More Together',
  },
];
