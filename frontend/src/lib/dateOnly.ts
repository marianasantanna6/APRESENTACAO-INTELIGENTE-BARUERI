/**
 * Datas sem horário (ex.: data de implementação do projeto).
 *
 * O backend devolve esses campos como "2021-01-04T00:00:00.000Z". Passar isso direto para
 * `new Date()` cria meia-noite em UTC, que no Brasil (UTC-3) ainda é o dia anterior; e o
 * <input type="date"> só aceita "AAAA-MM-DD". Estas funções usam só a parte da data.
 */

/** "2021-01-04T00:00:00.000Z" → "2021-01-04"; vazio/nulo → "". */
export function toDateInputValue(value?: string | null): string {
  const date = (value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

/** Formata a data no fuso local, sem deslocar o dia. Sem data válida → null. */
export function formatDateOnly(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "long", year: "numeric" },
): string | null {
  const date = toDateInputValue(value);
  if (!date) return null;
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("pt-BR", options);
}
