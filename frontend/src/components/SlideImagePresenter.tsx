import { useEffect, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiX } from "react-icons/fi";

/**
 * Modo apresentação em tela cheia com as imagens dos slides do PPTX.
 * Usado na página do projeto e na página pública do link compartilhado.
 */
export function SlideImagePresenter({
  images,
  enabled,
  initialIndex,
  onClose,
}: {
  images: string[];
  enabled: Record<number, boolean>;
  initialIndex: number;
  onClose: () => void;
}) {
  const activeSlides = images
    .map((src, i) => ({ src, origIndex: i }))
    .filter(({ origIndex }) => enabled[origIndex] !== false);

  const [curr, setCurr] = useState(() => {
    const idx = activeSlides.findIndex(({ origIndex }) => origIndex === initialIndex);
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => { if (document.fullscreenElement) void document.exitFullscreen?.(); };
  }, []);

  // Pré-carrega os slides vizinhos para a troca ser instantânea.
  useEffect(() => {
    [curr - 1, curr + 1].forEach((i) => {
      const neighbor = activeSlides[i];
      if (neighbor) {
        const img = new Image();
        img.src = neighbor.src;
      }
    });
  }, [curr, activeSlides]);

  const total = activeSlides.length;

  // Teclado na janela inteira: o autoFocus do React não foca <div>, então um onKeyDown
  // no diálogo nunca receberia as setas.
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        setCurr(c => Math.min(c + 1, total - 1));
      } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault();
        setCurr(c => Math.max(c - 1, 0));
      } else if (e.key === "Home") {
        setCurr(0);
      } else if (e.key === "End") {
        setCurr(total - 1);
      } else if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [total, onClose]);

  const slide = activeSlides[curr];
  if (!slide) return null;

  const canPrev = curr > 0;
  const canNext = curr < total - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modo apresentação"
      // Acima do seletor de idioma flutuante (#gt-wrapper, z-index 9999).
      className="fixed inset-0 z-[10000] flex flex-col bg-black text-white outline-none"
    >
      <div className="flex items-center justify-between px-6 py-2.5 bg-white/5">
        <span className="text-[0.8rem] font-bold uppercase tracking-widest text-white/60">
          {curr + 1} / {activeSlides.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          aria-label="Fechar modo apresentação"
        >
          <FiX className="h-4 w-4" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center p-3 sm:p-5">
        <img
          key={slide.src}
          src={slide.src}
          alt={`Slide ${slide.origIndex + 1}`}
          onClick={() => canNext && setCurr(c => c + 1)}
          className="aspect-video h-auto max-h-full w-auto max-w-full cursor-pointer select-none object-contain shadow-[0_10px_40px_rgba(0,0,0,0.6)]"
          draggable={false}
        />
      </div>

      <div className="flex items-center justify-center gap-6 px-6 py-3 bg-white/5">
        <button
          type="button"
          onClick={() => setCurr(c => c - 1)}
          disabled={!canPrev}
          aria-label="Slide anterior"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors disabled:opacity-30"
        >
          <FiArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex gap-1.5">
          {activeSlides.map((s, i) => (
            <button
              key={s.origIndex}
              type="button"
              aria-label={`Ir para o slide ${i + 1}`}
              onClick={() => setCurr(i)}
              className={`h-2 rounded-full transition-all ${
                i === curr ? "w-6 bg-white" : "w-2 bg-white/30"
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCurr(c => c + 1)}
          disabled={!canNext}
          aria-label="Próximo slide"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors disabled:opacity-30"
        >
          <FiArrowRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
