import { ViagemGravada, PontoTelemetria } from '../App';

const DB_NAME = 'MotoAtlasTelemetriaDB';
const DB_VERSION = 1;
const STORE_PONTOS = 'pontos_viagem';

function abrirBaseDadosTelemetria(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PONTOS)) {
        db.createObjectStore(STORE_PONTOS, { keyPath: 'viagemId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function guardarPontosViagemIDB(
  viagemId: string,
  pontos: PontoTelemetria[]
): Promise<void> {
  const db = await abrirBaseDadosTelemetria();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PONTOS, 'readwrite');
    tx.objectStore(STORE_PONTOS).put({ viagemId, pontos });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function carregarPontosViagemIDB(
  viagemId: string
): Promise<PontoTelemetria[]> {
  const db = await abrirBaseDadosTelemetria();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PONTOS, 'readonly');
    const req = tx.objectStore(STORE_PONTOS).get(viagemId);
    req.onsuccess = () => resolve(req.result?.pontos || []);
    req.onerror = () => reject(req.error);
  });
}

export async function eliminarPontosViagemIDB(viagemId: string): Promise<void> {
  const db = await abrirBaseDadosTelemetria();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PONTOS, 'readwrite');
    tx.objectStore(STORE_PONTOS).delete(viagemId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Migra automaticamente viagens antigas que ainda tenham os pontos guardados
 * dentro do localStorage e devolve apenas os metadados leves para o estado.
 */
export async function migrarEExtrairMetadadosViagens(
  viagensBrutas: ViagemGravada[]
): Promise<ViagemGravada[]> {
  const metadados: ViagemGravada[] = [];

  for (const v of viagensBrutas) {
    if (v.pontos && v.pontos.length > 0) {
      await guardarPontosViagemIDB(v.id, v.pontos);
    }
    metadados.push({
      ...v,
      pontos: [],
    });
  }

  return metadados;
}
