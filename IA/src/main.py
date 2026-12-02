import json
import re
import sys
import time
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse
from uuid import UUID

from langchain_core.exceptions import OutputParserException
from langchain_google_genai.chat_models import GoogleGenerativeAIError

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from chains.research_chain import build_research_chain
from config.settings import (
    DEFAULT_GEMINI_MODEL,
    GEMINI_FALLBACK_MODELS,
    GEMINI_MAX_ATTEMPTS,
    GEMINI_MAX_RETRY_DELAY_SECONDS,
    GEMINI_OVERLOAD_RETRIES,
    OUTPUT_DIR,
)
from services.claim_service import build_claim_evidence
from services.presentation_service import validate_presentation
from services.pptx_generator import criar_apresentacao, validate_pptx_file
from services.slide_render_service import render_presentation_images
from services.research_context import merge_research_context
from services.sources.registry import collect_current_sources
from services.supabase_service import search_research_memories, store_research
from models.research_data import ClaimEvidence, PresentationResult, ResearchData, ResearchSource
from utils.intent import detect_intent
from utils.keywords import extract_keywords
from utils.retries import call_with_retry, retry_after_seconds


class ResearchGenerationError(RuntimeError):
    """Erro de pesquisa que inclui estados dos conectores e afirmações rejeitadas."""

    def __init__(
        self,
        message: str,
        source_status: list[dict[str, Any]],
        claims: list[ClaimEvidence] | None = None,
    ) -> None:
        self.source_status = source_status
        self.claims = claims or []
        super().__init__(message)


# Respostas do modelo que violam o contrato/limites recebem até 2 pedidos de correção.
MAX_GENERATION_ATTEMPTS_PER_MODEL = 3


class ResearchModelRateLimitError(RuntimeError):
    """O provedor recusou a geração por limite de requisições/quota."""


class ResearchModelUnavailableError(RuntimeError):
    """O provedor está sobrecarregado ou lento (503/504/tempo esgotado) em todos os modelos."""


# O backend espera a IA por até 360 s. Para sempre responder antes disso (com a apresentação
# ou com um erro claro), as chamadas ao modelo param de ser repetidas após MODEL_PHASE_SECONDS,
# contados do início da geração, e a conversão em imagens usa só o tempo que sobrar.
MODEL_PHASE_SECONDS = 210.0
OVERALL_BUDGET_SECONDS = 330.0
_MIN_SECONDS_FOR_NEW_CALL = 25.0


def _output_path(title: str, presentation_id: str | None = None) -> Path:
    slug = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", slug).strip("_").lower() or "apresentacao"
    if presentation_id:
        safe_id = str(UUID(presentation_id))
        return OUTPUT_DIR / f"{safe_id}.pptx"
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    return OUTPUT_DIR / f"{slug}_{timestamp}.pptx"


def _selected_ods(request_context: dict | None) -> list[int]:
    """ODS marcadas pelo usuário no projeto (1–17), sem repetição e em ordem."""
    project = (request_context or {}).get("projeto") or {}
    values = project.get("ods") or []
    return sorted({int(v) for v in values if isinstance(v, int) and 1 <= v <= 17})


PROJECT_LINK_ORIGIN = "link_informado_no_projeto"


def _link_title(url: str) -> str:
    """Título legível a partir do endereço (sem acessar a página)."""
    parsed = urlparse(url)
    host = (parsed.hostname or url).removeprefix("www.")
    segments = [s for s in parsed.path.split("/") if s]
    if not segments:
        return host
    slug = re.sub(r"\.[a-z0-9]{2,5}$", "", unquote(segments[-1]), flags=re.IGNORECASE)
    # Notícias costumam começar com a data ("23082023-...") ou um número de id.
    slug = re.sub(r"^\d+[-_]+", "", slug)
    words = re.sub(r"[-_]+", " ", slug).strip()
    if not words:
        return host
    if len(words) <= 4:
        return words.upper()
    return words[0].upper() + words[1:]


def _project_link_sources(request_context: dict | None) -> list[ResearchSource]:
    """Links oficiais (e de prêmios) cadastrados no projeto, um por fonte, para as Referências."""
    project = (request_context or {}).get("projeto") or {}
    urls = [u for u in project.get("source") or [] if isinstance(u, str)]
    urls += [
        a.get("link") for a in project.get("awards") or []
        if isinstance(a, dict) and isinstance(a.get("link"), str)
    ]
    seen: set[str] = set()
    sources: list[ResearchSource] = []
    for raw in urls:
        url = raw.strip()
        if urlparse(url).scheme not in {"http", "https"}:
            continue
        key = url.rstrip("/").lower()
        if key in seen:
            continue
        seen.add(key)
        host = (urlparse(url).hostname or "").removeprefix("www.")
        sources.append(
            ResearchSource(
                id=f"link_projeto_{len(sources) + 1:02d}",
                title=_link_title(url),
                url=url,
                extract=(
                    "Link oficial informado no cadastro do projeto. O conteúdo da página "
                    "não foi lido; não use esta fonte para comprovar números específicos."
                ),
                source_name=host or None,
                identifier=f"link_projeto_{len(sources) + 1:02d}",
                metadata={"origem": PROJECT_LINK_ORIGIN, "verificado_externamente": False},
            )
        )
    return sources


def _include_project_links(apresentacao: dict, fontes: list[ResearchSource]) -> None:
    """Garante que todo link cadastrado no projeto apareça nas Referências, citado ou não."""
    listed = {f.get("id") for f in apresentacao.get("fontes") or []}
    for source in fontes:
        if source.metadata.get("origem") == PROJECT_LINK_ORIGIN and source.id not in listed:
            apresentacao.setdefault("fontes", []).append(source.to_dict())


def _exception_chain(exc: Exception):
    current = exc
    visited = set()
    while current is not None and id(current) not in visited:
        visited.add(id(current))
        yield current
        current = current.__cause__ or current.__context__


def _gemini_status(exc: Exception) -> int | None:
    for item in _exception_chain(exc):
        code = getattr(item, "code", None) or getattr(item, "status_code", None)
        if isinstance(code, int):
            return code
        response = getattr(item, "response", None)
        code = getattr(response, "status_code", None) or getattr(response, "status", None)
        if isinstance(code, int):
            return code
    return None


_RETRY_DELAY_RE = re.compile(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s")
# Esperas maiores que isto não cabem no tempo da geração: o modelo é tratado como indisponível.
_MAX_QUOTA_WAIT_SECONDS = 65.0


def _gemini_hit_quota(exc: Exception) -> bool:
    '''Indica um 429 do Gemini (limite por minuto ou cota diária).'''
    for item in _exception_chain(exc):
        message = str(item).casefold()
        if any(
            marker in message
            for marker in ("resource_exhausted", "quota exceeded", "quotaexceeded", "exceeded your current quota")
        ):
            return True
        if "rate limit" in type(item).__name__.casefold():
            return True
    return _gemini_status(exc) == 429


def _gemini_quota_retry_delay(exc: Exception) -> float | None:
    '''Segundos sugeridos pelo Google ("retryDelay") para tentar de novo, quando informados.'''
    for item in _exception_chain(exc):
        match = _RETRY_DELAY_RE.search(str(item))
        if match:
            return float(match.group(1))
    return None


def _gemini_quota_exhausted(exc: Exception) -> bool:
    '''Cota realmente esgotada (diária ou sem previsão curta de liberação).

    O plano gratuito responde 429 também quando passa do limite por minuto; nesse caso
    o próprio erro traz um "retryDelay" curto e vale esperar e tentar de novo.
    '''
    if not _gemini_hit_quota(exc):
        return False
    if any("perday" in str(item).casefold() for item in _exception_chain(exc)):
        return True
    delay = _gemini_quota_retry_delay(exc)
    return delay is None or delay > _MAX_QUOTA_WAIT_SECONDS


def _transient_gemini_error(exc: Exception) -> bool:
    if _gemini_hit_quota(exc):
        # Limite por minuto: call_with_retry espera o retryDelay e tenta de novo.
        return not _gemini_quota_exhausted(exc)
    status = _gemini_status(exc)
    if status is not None:
        return status in {408, 500, 502, 503, 504}
    if isinstance(exc, (TimeoutError, ConnectionError)):
        return True
    return any(
        type(item).__name__ in {
            "TimeoutException", "ConnectError", "ConnectTimeout", "ReadTimeout",
            "WriteTimeout", "RemoteProtocolError",
        }
        for item in _exception_chain(exc)
    )


def _retry_policy(ainda_da_tempo):
    '''Decide, para uma chamada, se um erro do Gemini merece nova tentativa.

    - limite por minuto (429 com retryDelay curto): repete, como antes;
    - sobrecarga ou lentidão (5xx, tempo esgotado): repete no máximo GEMINI_OVERLOAD_RETRIES
      vezes, porque no plano gratuito cada pedido recusado também gasta a cota diária;
    - nada se repete quando não há mais tempo para outra chamada.
    '''
    sobrecargas = {"n": 0}

    def pode_repetir(exc: Exception) -> bool:
        if not _transient_gemini_error(exc) or not ainda_da_tempo():
            return False
        if _gemini_hit_quota(exc):
            return True
        sobrecargas["n"] += 1
        return sobrecargas["n"] <= GEMINI_OVERLOAD_RETRIES

    return pode_repetir


def _gemini_retry_after(exc: Exception) -> float | None:
    for item in _exception_chain(exc):
        response = getattr(item, "response", None)
        headers = getattr(response, "headers", None)
        if headers:
            seconds = retry_after_seconds(headers.get("Retry-After"))
            if seconds is not None:
                return seconds
    delay = _gemini_quota_retry_delay(exc)
    # Pequena folga sobre o tempo pedido pelo Google.
    return delay + 1.0 if delay is not None else None


def _repair_feedback(error: ValueError) -> str:
    return (
        f"Erro de validação: {error}\n"
        "Corrija o objeto JSON completo para cumprir o contrato e todos os limites visuais por layout. "
        "Fontes e citações são opcionais; nunca invente IDs ou apresente conteúdo não verificado como dado oficial."
    )


def generate_research(
    tema: str,
    ia_prompt: str | None = None,
    presentation_id: str | None = None,
    *,
    request_context: dict | None = None,
    project_source: str | None = None,
    slides_json: dict[str, Any] | None = None,
) -> PresentationResult | None:
    """Searches current and vector-retrieved sources, builds slides, and returns structured data with its PPTX."""
    tema = tema.strip() if isinstance(tema, str) else ""
    if not tema:
        raise ValueError("O tema de pesquisa não pode ficar vazio.")
    if len(tema) > 300:
        raise ValueError("O tema de pesquisa pode ter no máximo 300 caracteres.")

    inicio = time.monotonic()
    prazo_modelos = inicio + MODEL_PHASE_SECONDS

    def _ainda_da_tempo() -> bool:
        return prazo_modelos - time.monotonic() > _MIN_SECONDS_FOR_NEW_CALL

    rag_status = "unavailable"
    memories = []
    try:
        memories = search_research_memories(tema, match_count=3)
        rag_status = "no_results" if not memories else "retrieved"
    except Exception as exc:
        print(f"[RAG INDISPONÍVEL] A recuperação vetorial falhou ({type(exc).__name__}); a pesquisa seguirá com as fontes atuais.")

    current_sources, source_status = collect_current_sources(tema)
    live_context = ResearchData(
        title=current_sources[0].title if current_sources else tema,
        resumo_wiki="\n\n".join(
            f"[{source.id}] {source.title}: {source.extract}"
            for source in current_sources
        ),
        keywords=extract_keywords(tema),
        fontes=current_sources,
        query=tema,
        source_status=source_status,
    )
    contexto, retrieved_source_count = merge_research_context(tema, live_context, memories)
    if project_source:
        if contexto is None:
            contexto = ResearchData(
                title=tema,
                resumo_wiki="",
                query=tema,
                source_status=source_status,
            )
        project_reference = ResearchSource(
            id="dados_projeto_01",
            title="Dados do projeto fornecidos pelo backend (não verificados externamente)",
            url="",
            extract=project_source,
            source_name="DTO do projeto",
            identifier="dados_projeto_01",
            metadata={"origem": "payload_backend", "verificado_externamente": False},
        )
        contexto.fontes.append(project_reference)
        # Antes os links ficavam só dentro do texto de dados_projeto_01 (sem URL própria),
        # então o slide de Referências nunca os mostrava.
        contexto.fontes.extend(_project_link_sources(request_context))
        contexto.resumo_wiki = "\n\n".join(
            part for part in (contexto.resumo_wiki, project_source) if part
        )
    if contexto is None:
        contexto = ResearchData(
            title=tema,
            resumo_wiki="",
            keywords=extract_keywords(tema),
            detectar_intencao=detect_intent(tema),
            query=tema,
            source_status=source_status,
        )
    contexto.request_context = request_context or {}

    if live_context.fontes:
        live_context.detectar_intencao = detect_intent(tema)
        try:
            saved = store_research(
                tema,
                live_context,
                source_url=live_context.fontes[0].url if live_context.fontes else None,
            )
            print(f"[BANCO] Coleta salva (id: {saved.id}, embedding: {saved.embedding_status}).")
        except Exception as exc:
            print(f"[AVISO] A coleta não foi salva no Supabase ({type(exc).__name__}).")

    if retrieved_source_count:
        rag_status = "used"
    elif memories and rag_status == "retrieved":
        rag_status = "no_new_sources"
    print(f"[RAG] status={rag_status}; novas fontes recuperadas={retrieved_source_count}.")

    modelos = list(dict.fromkeys([DEFAULT_GEMINI_MODEL, *GEMINI_FALLBACK_MODELS]))
    ultimo_erro = None
    contexto_ia = contexto.to_chain_input()

    for modelo in modelos:
        if not _ainda_da_tempo():
            print(f"[AVISO] Tempo para chamar o modelo esgotado; {modelo} não será tentado.")
            break
        try:
            chain = build_research_chain(modelo)
        except (FileNotFoundError, RuntimeError, ValueError) as exc:
            ultimo_erro = exc
            print(f"[ERRO] Não foi possível preparar a geração da apresentação: {exc}")
            return None

        entradas = {
            **contexto_ia,
            "ia_prompt": ia_prompt or "",
            "slides_json": (
                json.dumps(
                    {
                        key: slides_json[key]
                        for key in ("titulo", "subtitulo", "slides", "fontes", "limitacoes")
                        if key in slides_json
                    },
                    ensure_ascii=False,
                    indent=2,
                )
                if slides_json
                else "Nenhuma apresentação anterior foi fornecida."
            ),
            "resposta_anterior": "",
            "feedback_validacao": "",
        }
        apresentacao = None
        claims = []
        for tentativa in range(MAX_GENERATION_ATTEMPTS_PER_MODEL):
            pode_corrigir = tentativa < MAX_GENERATION_ATTEMPTS_PER_MODEL - 1
            try:
                resposta = call_with_retry(
                    lambda: chain.invoke(entradas),
                    # Repete erros temporários só enquanto houver tempo para outra chamada e,
                    # em sobrecarga, no máximo GEMINI_OVERLOAD_RETRIES vezes (cada pedido gasta cota).
                    retryable_exception=_retry_policy(_ainda_da_tempo),
                    retryable_result=lambda _: False,
                    retry_after_exception=_gemini_retry_after,
                    attempts=GEMINI_MAX_ATTEMPTS,
                    initial_delay=1.0,
                    max_delay=GEMINI_MAX_RETRY_DELAY_SECONDS,
                )
            except OutputParserException as exc:
                ultimo_erro = exc
                if pode_corrigir:
                    entradas["feedback_validacao"] = f"A resposta não é um JSON válido: {exc}"
                    print(f"[AVISO] O modelo {modelo} retornou JSON inválido; tentando corrigir a resposta.")
                    continue
                print(f"[AVISO] O modelo {modelo} continuou retornando JSON inválido: {exc}")
                break
            except Exception as exc:
                if not isinstance(exc, GoogleGenerativeAIError) and _gemini_status(exc) is None:
                    raise
                ultimo_erro = exc
                status_code = _gemini_status(exc)
                print(f"[AVISO] O modelo {modelo} falhou ao gerar a resposta ({type(exc).__name__}).")
                status = _gemini_status(exc)
                if status in {401, 403}:
                    # Credencial inválida ou sem permissão: nenhum outro modelo funcionaria.
                    print("[ERRO] Falha de autenticação no provedor; não serão feitas novas chamadas de modelo.")
                if status_code == 429:
                    if _gemini_quota_exhausted(exc):
                        print(f"[ERRO] Cota do modelo {modelo} foi esgotada; não serão feitas novas chamadas nesse provedor.")
                    else:
                        retry_after = _gemini_retry_after(exc)
                        delay = min(retry_after if retry_after is not None else 5.0, _MAX_QUOTA_WAIT_SECONDS)
                        print(f"[RATE LIMIT] Modelo {modelo} limitou requisições; aguardando {delay:.1f}s antes de tentar o próximo modelo.")
                        # Antes o log dizia "aguardando", mas a espera não acontecia.
                        time.sleep(delay)
                    break
                if status == 404:
                    print(f"[AVISO] O modelo {modelo} não existe ou foi descontinuado; tentando o próximo.")
                    break
                if not _transient_gemini_error(exc):
                    print("[ERRO] Falha permanente do provedor/modelo; não serão feitas novas chamadas de modelo.")
                    return None
                # 429, 5xx, tempo esgotado ou modelo indisponível: tenta o próximo modelo da lista.
                break

            try:
                candidate = validate_presentation(resposta, contexto.fontes, tema)
                claims = build_claim_evidence(candidate, contexto.fontes)
                apresentacao = candidate
            except ValueError as exc:
                ultimo_erro = exc
                if pode_corrigir:
                    entradas["resposta_anterior"] = json.dumps(resposta, ensure_ascii=False)
                    entradas["feedback_validacao"] = _repair_feedback(exc)
                    print(f"[AVISO] O modelo {modelo} retornou conteúdo inválido; tentando corrigir: {exc}")
                    continue
                print(f"[AVISO] O modelo {modelo} continuou retornando conteúdo inválido: {exc}")
                break
            break

        if apresentacao is None:
            continue
        print(f"[MODELO] Apresentação gerada por {modelo} em {time.monotonic() - inicio:.0f}s.")

        if rag_status == "unavailable":
            if contexto.fontes:
                apresentacao["limitacoes"].append(
                    "A recuperação RAG não ficou disponível; a apresentação usou somente as fontes atuais da pesquisa."
                )
            else:
                apresentacao["limitacoes"].append(
                    "A recuperação RAG não ficou disponível e nenhuma fonte externa foi encontrada."
                )
        elif rag_status in {"no_results", "no_new_sources"}:
            apresentacao["limitacoes"].append(
                "A busca RAG não encontrou fontes anteriores adicionais com relevância e referências verificáveis."
            )

        failed_sources = [
            str(status["fonte"])
            for status in source_status
            if status.get("status") == "failed" and status.get("fonte")
        ]
        if failed_sources:
            apresentacao["limitacoes"].append(
                "Não foi possível consultar estas fontes durante a pesquisa: "
                f"{', '.join(failed_sources)}."
            )

        # As ODS vêm da escolha do usuário no projeto, nunca do modelo.
        selected_ods = _selected_ods(request_context)
        if selected_ods:
            apresentacao["ods"] = selected_ods
        _include_project_links(apresentacao, contexto.fontes)

        try:
            caminho = criar_apresentacao(
                apresentacao,
                _output_path(apresentacao["titulo"], presentation_id),
            )
            # Capa + conteúdo + encerramento (+ referências): o arquivo precisa conter todos os
            # slides validados e nenhum elemento pode ultrapassar a área do slide.
            validate_pptx_file(caminho, minimum_slides=len(apresentacao["slides"]))
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"[ERRO] A apresentação foi validada, mas não pôde ser renderizada ou salva: {exc}")
            return None

        # Imagens dos slides para o modo apresentador da interface (mesmo conteúdo do PPTX).
        rendered = render_presentation_images(
            caminho, caminho.with_suffix(""),
            budget_seconds=OVERALL_BUDGET_SECONDS - (time.monotonic() - inicio),
        )
        if not rendered.ok:
            apresentacao["limitacoes"].append(
                f"A pré-visualização em imagens não foi gerada: {rendered.error}."
            )
        if not caminho.is_file() or caminho.stat().st_size <= 0:
            print(f"[ERRO] O arquivo PPTX gerado não foi encontrado no disco: {caminho}")
            return None

        for limitacao in apresentacao["limitacoes"]:
            print(f"[LIMITAÇÃO] {limitacao}")
        return PresentationResult(
            presentation=apresentacao,
            pptx_path=caminho,
            rag_status=rag_status,
            retrieved_count=len(memories),
            sources=contexto.fontes,
            claims=claims,
            source_status=source_status,
            slide_images=rendered.images if rendered.ok else [],
            pdf_path=rendered.pdf_path if rendered.ok else None,
        )

    if ultimo_erro is not None and _gemini_status(ultimo_erro) == 429:
        raise ResearchModelRateLimitError(
            "O provedor de IA atingiu o limite de requisições. Tente novamente mais tarde "
            "ou configure outro modelo/provedor."
        ) from ultimo_erro
    if ultimo_erro is not None and _transient_gemini_error(ultimo_erro):
        print(f"[ERRO] Provedor de IA sobrecarregado ou lento: {ultimo_erro}")
        raise ResearchModelUnavailableError(
            "O Gemini está sobrecarregado ou lento no momento e não respondeu a tempo. "
            "Isso costuma passar em alguns minutos: tente gerar de novo."
        ) from ultimo_erro
    print(f"[ERRO] Não foi possível gerar uma apresentação válida: {ultimo_erro}")
    return None


def run_research(tema: str) -> Path | None:
    """Compatibilidade com o ponto de entrada CLI: retorna apenas o caminho do PPTX."""
    result = generate_research(tema)
    return result.pptx_path if result else None
