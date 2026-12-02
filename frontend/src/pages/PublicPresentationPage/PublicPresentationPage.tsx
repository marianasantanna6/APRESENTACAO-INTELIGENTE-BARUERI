import { useEffect, useState } from "react";
import { FiAlertTriangle, FiDownload, FiLoader, FiMaximize } from "react-icons/fi";
import { Link, useParams } from "react-router-dom";
import { BarueriLogo } from "../../components/BarueriLogo";
import { SlideImagePresenter } from "../../components/SlideImagePresenter";
import { formatShortDate } from "../../lib/formatters";
import { ROUTE_PATHS } from "../../router/paths";

type PublicPresentation = {
  title: string;
  short_description: string | null;
  team: string | null;
  version: string;
  last_update: string;
  slide_images: string[];
  pdf_url: string | null;
};

/** Página aberta pelo link público de um projeto aprovado. Não exige login. */
export default function PublicPresentationPage() {
  const { token = "" } = useParams();
  const [data, setData] = useState<PublicPresentation | null>(null);
  const [failed, setFailed] = useState(false);
  const [presenterIndex, setPresenterIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/shares/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const body: PublicPresentation = await res.json();
        if (!cancelled) setData(body);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (data) document.title = `${data.title} | Prefeitura de Barueri`;
  }, [data]);

  const enabled = Object.fromEntries((data?.slide_images ?? []).map((_, i) => [i, true]));

  return (
    <div data-page-theme="generated" className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#efefef_100%)] text-[#1e1e1e]">
      <header data-surface="header" className="border-b px-4 py-4 sm:px-6 lg:px-8">
        <Link to={ROUTE_PATHS.home} aria-label="Página inicial">
          <BarueriLogo variant="light" brasaoSize={38} />
        </Link>
      </header>

      <main id="main-content" className="mx-auto max-w-[1100px] px-4 pb-24 pt-10 sm:px-6">
        {!data && !failed && (
          <div className="flex justify-center py-24">
            <FiLoader className="h-8 w-8 animate-spin text-[#1675b8]" />
          </div>
        )}

        {failed && (
          <div className="mx-auto max-w-[520px] rounded-[20px] border border-[#fecaca] bg-[#fff7f7] px-6 py-8 text-center">
            <FiAlertTriangle className="mx-auto mb-3 h-8 w-8 text-[#b91c1c]" />
            <h1 className="text-[1.2rem] font-bold text-[#991b1b]">Link indisponível</h1>
            <p className="mt-2 text-[0.9rem] text-[#7f1d1d]">
              Este link foi desativado ou a apresentação não está mais publicada.
            </p>
          </div>
        )}

        {data && (
          <>
            <section className="rounded-[24px] border border-[#e2e8f0] bg-white px-6 py-7 shadow-[0_10px_30px_rgba(20,33,51,0.06)] sm:px-8">
              <p className="text-[0.78rem] font-bold uppercase tracking-widest text-[#1675b8]">
                {data.team ? `${data.team} · ` : ""}Prefeitura de Barueri
              </p>
              <h1 className="mt-2 text-[1.7rem] font-bold leading-tight sm:text-[2.1rem]">{data.title}</h1>
              {data.short_description && (
                <p className="mt-3 max-w-[760px] text-[0.98rem] leading-7 text-[#475569]">
                  {data.short_description}
                </p>
              )}
              <p className="mt-3 text-[0.8rem] text-[#94a3b8]">
                Versão {data.version} · atualizado em {formatShortDate(data.last_update)}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {data.slide_images.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPresenterIndex(0)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1675b8] px-5 py-2.5 text-[0.9rem] font-bold text-white transition hover:bg-[#125f96]"
                  >
                    <FiMaximize className="h-4 w-4" />
                    Apresentar
                  </button>
                )}
                {data.pdf_url && (
                  <a
                    href={data.pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e8f0] bg-white px-5 py-2.5 text-[0.9rem] font-semibold text-[#475569] transition hover:bg-[#f8fafc]"
                  >
                    <FiDownload className="h-4 w-4" />
                    Baixar PDF
                  </a>
                )}
              </div>
            </section>

            {data.slide_images.length > 0 && (
              <section aria-label="Slides" className="mt-10 grid gap-6">
                {data.slide_images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setPresenterIndex(i)}
                    aria-label={`Abrir o slide ${i + 1} em tela cheia`}
                    className="overflow-hidden rounded-[18px] border border-[#e2e8f0] bg-white shadow-[0_10px_30px_rgba(20,33,51,0.08)] transition hover:-translate-y-0.5"
                  >
                    <img
                      src={src}
                      alt={`Slide ${i + 1}`}
                      loading={i < 2 ? "eager" : "lazy"}
                      className="aspect-video w-full object-contain"
                    />
                  </button>
                ))}
              </section>
            )}
          </>
        )}
      </main>

      {data && presenterIndex !== null && (
        <SlideImagePresenter
          images={data.slide_images}
          enabled={enabled}
          initialIndex={presenterIndex}
          onClose={() => setPresenterIndex(null)}
        />
      )}
    </div>
  );
}
