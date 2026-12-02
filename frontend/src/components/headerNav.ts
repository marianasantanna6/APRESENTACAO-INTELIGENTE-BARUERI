/**
 * Estilos compartilhados da navbar logada. Todas as telas (criar, resultado, Meus Times,
 * aprovações, console) usam estas classes para os botões centrais terem o mesmo tamanho,
 * espaçamento e estado ativo. Use junto com data-header-link="pill" (o index.css aplica as
 * cores do tema) e aria-current="page" no item ativo (o NavLink já faz isso sozinho).
 */
export const headerNavPillClass =
  "flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[50px] border border-transparent px-3.5 text-[1.05rem] font-semibold whitespace-nowrap !text-white transition-all hover:-translate-y-0.5 hover:border-[#1675b8] hover:bg-[rgba(22,117,184,0.5)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.12)] focus:outline-none focus:ring-4 focus:ring-white/25";

export const headerNavActivePillClass =
  "border-[#1675b8] bg-[rgba(22,117,184,0.5)] shadow-[0_4px_12px_rgba(0,0,0,0.12)]";

export const headerNavDividerClass = "h-6 w-0.5 shrink-0 bg-white/30";

/** Ícone dentro de um botão da navbar: tamanho fixo, nunca encolhe. */
export const headerIconClass = "h-5 w-5 shrink-0 text-white";
