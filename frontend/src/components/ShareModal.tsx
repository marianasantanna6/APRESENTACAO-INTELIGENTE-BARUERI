import { useEffect, useState } from "react";
import {
  FiCheck,
  FiCopy,
  FiDownload,
  FiExternalLink,
  FiEye,
  FiGlobe,
  FiLoader,
  FiX,
} from "react-icons/fi";
import { QRCodeCanvas } from "qrcode.react";
import { authFetch } from "../lib/apiClient";
import { getPublicOrigin } from "../lib/publicSiteUrl";
import { ROUTE_PATHS } from "../router/paths";

type ShareState = {
  share: { token: string; created_at: string; views: number } | null;
  can_manage: boolean;
};

function publicUrl(origin: string, token: string) {
  return `${origin}${ROUTE_PATHS.publicPresentation.replace(":token", token)}`;
}

async function readError(res: Response, fallback: string) {
  try {
    const body = await res.json();
    return typeof body?.message === "string" ? body.message : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Link público de um projeto aprovado: quem recebe vê os slides e baixa o PDF sem login.
 * O link e o QR code apontam para /p/{token}; o token é gerado e validado pelo backend.
 */
export function ShareModal({
  projectId,
  projectTitle,
  onClose,
}: {
  projectId: string;
  projectTitle: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<ShareState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getPublicOrigin().then((value) => !cancelled && setOrigin(value));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    authFetch(`/api/projects/${encodeURIComponent(projectId)}/share`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res, "Não foi possível carregar o link."));
        const data: ShareState = await res.json();
        if (!cancelled) setState(data);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  async function call(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${encodeURIComponent(projectId)}/share`, { method });
      if (!res.ok) {
        throw new Error(
          await readError(res, method === "POST" ? "Não foi possível gerar o link." : "Não foi possível desativar o link."),
        );
      }
      setState(await res.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  function handleDownloadQr() {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-share-qr] canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `QR - ${projectTitle}.png`;
    a.click();
  }

  const url = state?.share && origin ? publicUrl(origin, state.share.token) : null;

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(15,23,42,0.55)] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="w-full max-w-[460px] rounded-[22px] bg-white p-6 shadow-[0_30px_80px_rgba(15,23,42,0.35)]"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="share-title" className="text-[1.1rem] font-bold text-[#1e1e1e]">
              Compartilhar
            </h2>
            <p className="mt-0.5 line-clamp-2 text-[0.84rem] text-[#6b7280]">{projectTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6b7280] transition hover:bg-[#f3f4f6]"
          >
            <FiX className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 flex items-start gap-3 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] px-4 py-3">
          <FiGlobe className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#1d4ed8]" />
          <p className="text-[0.8rem] leading-5 text-[#1e3a8a]">
            Quem tiver o link vê os slides e baixa o PDF, sem precisar de login. O link deixa de
            funcionar se for desativado ou se o projeto deixar de estar aprovado.
          </p>
        </div>

        {(!state || !origin) && !error && (
          <div className="flex justify-center py-8">
            <FiLoader className="h-6 w-6 animate-spin text-[#1675b8]" />
          </div>
        )}

        {state && origin && !state.share && (
          <button
            type="button"
            onClick={() => call("POST")}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1675b8] px-5 py-3 text-[0.9rem] font-bold text-white transition hover:bg-[#125f96] disabled:opacity-60"
          >
            {busy ? <FiLoader className="h-4 w-4 animate-spin" /> : <FiGlobe className="h-4 w-4" />}
            Gerar link público
          </button>
        )}

        {state?.share && url && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={url}
                aria-label="Link público"
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-lg border border-[#e5e7eb] bg-[#f9fafb] px-3 py-2 text-[0.8rem] text-[#374151]"
              />
              <button
                type="button"
                onClick={() => handleCopy(url)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1675b8] px-3 py-2 text-[0.8rem] font-bold text-white transition hover:bg-[#125f96]"
              >
                {copied ? <FiCheck className="h-4 w-4" /> : <FiCopy className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>

            <div className="flex items-center gap-4 rounded-xl border border-[#e5e7eb] p-4">
              <div data-share-qr className="shrink-0 rounded-lg bg-white p-1">
                <QRCodeCanvas value={url} size={132} marginSize={1} />
              </div>
              <div className="min-w-0 space-y-2">
                <p className="flex items-center gap-1.5 text-[0.78rem] text-[#6b7280]">
                  <FiEye className="h-3.5 w-3.5" />
                  {state.share.views} {state.share.views === 1 ? "acesso" : "acessos"}
                </p>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="flex items-center gap-1.5 text-[0.82rem] font-semibold text-[#1675b8] hover:underline"
                >
                  <FiDownload className="h-3.5 w-3.5" />
                  Baixar QR code
                </button>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-[0.82rem] font-semibold text-[#1675b8] hover:underline"
                >
                  <FiExternalLink className="h-3.5 w-3.5" />
                  Abrir página pública
                </a>
              </div>
            </div>

            {state.can_manage && (
              <button
                type="button"
                onClick={() => call("DELETE")}
                disabled={busy}
                className="w-full rounded-full border border-[#fecaca] bg-[#fef2f2] px-4 py-2 text-[0.84rem] font-semibold text-[#dc2626] transition hover:bg-[#fee2e2] disabled:opacity-60"
              >
                Desativar link
              </button>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-[0.82rem] font-semibold text-[#b91c1c]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
