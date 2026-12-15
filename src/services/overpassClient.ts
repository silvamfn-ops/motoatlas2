const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

let indiceServidorAtual = 0;

export async function executarQueryOverpass<T = unknown>(
  query: string,
  timeoutMs = 7000
): Promise<T | null> {
  const totalServidores = OVERPASS_ENDPOINTS.length;

  for (let tentativa = 0; tentativa < totalServidores; tentativa++) {
    const idx = (indiceServidorAtual + tentativa) % totalServidores;
    const endpoint = OVERPASS_ENDPOINTS[idx];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (resp.status === 429 || resp.status >= 500) {
        indiceServidorAtual = (idx + 1) % totalServidores;
        continue;
      }

      if (!resp.ok) return null;

      indiceServidorAtual = idx;
      return (await resp.json()) as T;
    } catch {
      clearTimeout(timer);
      indiceServidorAtual = (idx + 1) % totalServidores;
    }
  }

  return null;
}
