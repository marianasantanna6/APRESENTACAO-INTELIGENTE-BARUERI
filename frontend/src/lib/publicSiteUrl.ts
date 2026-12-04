/**
 * Endereço público do site, usado nos links e QR codes de compartilhamento.
 *
 * Em produção é o próprio domínio do site. Quando o sistema roda na máquina local e é exposto
 * por um túnel (demonstração), quem abre em localhost precisa que o link aponte para o túnel,
 * senão o QR code não abre em outro celular. Ordem de preferência:
 *   1. VITE_PUBLIC_URL (definido no build/.env do frontend);
 *   2. /endereco-publico.json, escrito pelo script do túnel enquanto ele está no ar;
 *   3. o endereço da página atual.
 */

function normalize(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

async function readTunnelUrl(base: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${base}/endereco-publico.json`, { cache: "no-store", signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: unknown };
    return normalize(data?.url);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getPublicOrigin(): Promise<string> {
  const fromEnv = normalize(import.meta.env.VITE_PUBLIC_URL);
  if (fromEnv) return fromEnv;
  const here = window.location.origin;
  const tunnel = await readTunnelUrl("");
  if (!tunnel || tunnel === here) return here;
  // O arquivo pode ter ficado de um túnel já fechado: só usa o endereço se ele responder.
  const alive = await readTunnelUrl(tunnel);
  return alive === tunnel ? tunnel : here;
}
