
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadGatewayException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Agent } from 'undici';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from '../common/normalizer';
import { CreateProjectsDto } from './dto/inputs-projects.dto';

type AiPresentationFiles = {
  buffer: Buffer;
  slidesJson: Record<string, unknown>;
  slideImages: Buffer[];
  pdf: Buffer | null;
};

type StoredFile = { path: string; publicUrl: string };

const AI_BASE_URL = 'http://localhost:8000';

/**
 * Tempo máximo da geração pela IA (pesquisa + Gemini + PPTX + conversão em imagens).
 * Em 01/12/2026 uma geração levou ~240 s, o limite antigo; 6 minutos dá folga.
 */
const AI_RESEARCH_TIMEOUT_MS = 360_000;

/**
 * O fetch do Node desiste sozinho após 300 s sem resposta (headersTimeout do undici),
 * antes do limite acima, e o erro aparecia como "não foi possível conectar". Este agente
 * deixa o limite só no AbortSignal da chamada.
 */
const AI_DISPATCHER = new Agent({
  headersTimeout: AI_RESEARCH_TIMEOUT_MS + 5_000,
  bodyTimeout: AI_RESEARCH_TIMEOUT_MS + 5_000,
});

/** Tentativas de envio de cada arquivo ao Supabase Storage (falhas de rede são passageiras). */
const STORAGE_UPLOAD_ATTEMPTS = 3;

/**
 * Bucket dos arquivos das apresentações (PPTX, JSON, imagens e PDF).
 * SUPABASE_BUCKET_NAME é o nome antigo da variável (renomeada no commit 011a8c6)
 * e continua aceito para .env antigos.
 */
function slidesBucketName(): string | undefined {
  return (
    process.env.SUPABASE_SLIDES_BUCKET || process.env.SUPABASE_BUCKET_NAME
  );
}

/** Nomes das variáveis do Supabase que estão faltando no ambiente. */
function missingSupabaseConfig(): string {
  const missing = [
    !process.env.SUPABASE_URL && 'SUPABASE_URL',
    !process.env.SUPABASE_SECRET_KEY && 'SUPABASE_SECRET_KEY',
    !slidesBucketName() && 'SUPABASE_SLIDES_BUCKET',
  ].filter(Boolean);
  return `Configuração do Supabase incompleta: defina ${missing.join(', ')} no .env do backend`;
}
const PPTX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** Pastas do bucket de apresentações (um arquivo/pasta por apresentação, com o mesmo id). */
const STORAGE_FOLDERS = {
  pptx: 'pptx',
  json: 'json',
  pdf: 'pdf',
  images: 'webp',
} as const;

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async requestAi(
    dto: CreateProjectsDto,
  ): Promise<AiPresentationFiles> {
    // Passo 1: POST /research → recebe JSON com download_url e presentation
    let researchRes: Response;
    try {
      researchRes = await fetch(`${AI_BASE_URL}/research`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
        // Inclui a conversão do PPTX em imagens (LibreOffice) feita pelo serviço de IA.
        signal: AbortSignal.timeout(AI_RESEARCH_TIMEOUT_MS),
        dispatcher: AI_DISPATCHER,
      } as RequestInit);
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      const cause = (error as { cause?: { code?: string } })?.cause?.code;
      this.logger.error(
        `Falha ao chamar a IA em ${AI_BASE_URL}/research: ${name} ${cause ?? ''} ${String(error)}`,
      );
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new BadGatewayException(
          `O serviço de IA não respondeu em ${AI_RESEARCH_TIMEOUT_MS / 60_000} minutos. Tente gerar de novo.`,
        );
      }
      throw new BadGatewayException(
        'Não foi possível conectar ao serviço de IA. Confira se ele está rodando na porta 8000.',
      );
    }

    if (!researchRes.ok) {
      const details = await researchRes.text().catch(() => '');
      throw new BadGatewayException(
        `O serviço de IA retornou HTTP ${researchRes.status}${
          details ? `: ${details.slice(0, 500)}` : ''
        }`,
      );
    }

    let researchData: {
      download_url?: string;
      presentation_id?: string;
      presentation?: Record<string, unknown>;
      slide_images?: string[];
      pdf_url?: string | null;
    };
    try {
      researchData = await researchRes.json();
    } catch {
      throw new BadGatewayException(
        'O serviço de IA retornou uma resposta inválida',
      );
    }

    if (!researchData.download_url) {
      throw new BadGatewayException(
        'O serviço de IA não retornou o caminho do arquivo PPTX',
      );
    }

    // Passo 2: GET /presentations/{id} → recebe o binário PPTX
    const pptxUrl = `${AI_BASE_URL}${researchData.download_url}`;
    let pptxRes: Response;
    try {
      pptxRes = await fetch(pptxUrl, {
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new BadGatewayException(
        'Não foi possível baixar o arquivo PPTX da IA',
      );
    }

    if (!pptxRes.ok) {
      throw new BadGatewayException(
        `Falha ao baixar PPTX da IA: HTTP ${pptxRes.status}`,
      );
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(await pptxRes.arrayBuffer());
    } catch {
      throw new BadGatewayException(
        'Não foi possível receber o arquivo PPTX da IA',
      );
    }

    if (buffer.length === 0) {
      throw new BadGatewayException(
        'O serviço de IA retornou um arquivo vazio',
      );
    }

    // Um arquivo PPTX é um pacote ZIP.
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new BadGatewayException(
        'A resposta da IA não parece ser um arquivo PPTX válido',
      );
    }

    // Passo 3 (opcional): imagens dos slides e PDF gerados a partir do mesmo PPTX.
    // Se algo falhar, a apresentação segue sem pré-visualização em imagens.
    const slideImages = await this.fetchAiFiles(
      researchData.slide_images ?? [],
    );
    const [pdf] = researchData.pdf_url
      ? await this.fetchAiFiles([researchData.pdf_url])
      : [];

    return {
      buffer,
      slidesJson: researchData.presentation ?? {},
      slideImages,
      pdf: pdf ?? null,
    };
  }

  /** Baixa arquivos do serviço de IA; devolve lista vazia se qualquer um falhar. */
  private async fetchAiFiles(paths: string[]): Promise<Buffer[]> {
    const files: Buffer[] = [];
    for (const path of paths) {
      try {
        const response = await fetch(`${AI_BASE_URL}${path}`, {
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
          this.logger.warn(
            `Pré-visualização ignorada: a IA respondeu HTTP ${response.status} em ${path}`,
          );
          return [];
        }
        const file = Buffer.from(await response.arrayBuffer());
        if (file.length === 0) return [];
        files.push(file);
      } catch (error) {
        this.logger.warn(
          `Pré-visualização ignorada: falha ao baixar ${path} da IA (${String(error)})`,
        );
        return [];
      }
    }
    return files;
  }

  private async validateCreateRequest(
    dto: CreateProjectsDto,
    userId: string,
  ): Promise<void> {
    const authenticatedUserId = BigInt(userId);
    const responsibleUserId = BigInt(dto.user);

    const user = await this.prisma.users.findUnique({
      where: { id: authenticatedUserId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const responsibleUser =
      await this.prisma.users.findUnique({
        where: { id: responsibleUserId },
      });

    if (!responsibleUser) {
      throw new NotFoundException(
        'Usuário responsável não encontrado',
      );
    }

    if (responsibleUserId !== authenticatedUserId) {
      throw new ForbiddenException(
        'O usuário responsável deve ser o usuário autenticado',
      );
    }

    if (dto.family === 0) {
      const teamId = BigInt(dto.team);

      const team = await this.prisma.teams.findUnique({
        where: { id: teamId },
      });

      if (!team) {
        throw new NotFoundException('Time não encontrado');
      }

      const userRole =
        await this.prisma.users_teams.findFirst({
          where: {
            user: authenticatedUserId,
            team: teamId,
          },
        });

      if (!userRole) {
        throw new ForbiddenException(
          'Usuário não está vinculado a este time',
        );
      }

      if (userRole.team_approver) {
        throw new ForbiddenException(
          'Usuário aprovador não pode criar projetos neste time',
        );
      }

      return;
    }

    const family = BigInt(dto.family);

    const lastProject =
      await this.prisma.projects.findFirst({
        where: { family },
        orderBy: { version: 'desc' },
      });

    if (!lastProject) {
      throw new NotFoundException(
        'Projeto original não encontrado',
      );
    }

    if (lastProject.status === 1) {
      throw new ForbiddenException(
        'Projetos em rascunho não podem ser atualizados',
      );
    }

    const userRole =
      await this.prisma.users_teams.findFirst({
        where: {
          user: authenticatedUserId,
          team: lastProject.team,
        },
      });

    if (!userRole) {
      throw new ForbiddenException(
        'Usuário não está vinculado ao time do projeto',
      );
    }

    if (userRole.team_approver) {
      throw new ForbiddenException(
        'Usuário aprovador não pode criar projetos neste time',
      );
    }
  }

  async downloadPptx(id: string, userId: string): Promise<{ buffer: Buffer; filename: string }> {
    // Antes qualquer usuário logado baixava o PPTX de qualquer projeto pelo id.
    if (!(await this.canView(id, userId))) {
      throw new ForbiddenException('Você não tem acesso a este projeto');
    }
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(id) },
      select: { pptx_url: true, name: true },
    });
    if (!project) throw new NotFoundException('Projeto não encontrado');
    if (!project.pptx_url) throw new NotFoundException('Este projeto não possui PPTX gerado');

    const buffer = await this.downloadFromSlidesBucket(project.pptx_url, 'PPTX');
    const safeName = (project.name ?? 'apresentacao').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60);
    return { buffer, filename: `${safeName}.pptx` };
  }
  private async uploadToSupabase(
    fileBuffer: Buffer,
    path: string,
    contentType: string,
  ): Promise<StoredFile> {
    const supabaseUrl =
      process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const supabaseKey = process.env.SUPABASE_SECRET_KEY;
    const bucketName = slidesBucketName();

    if (!supabaseUrl || !supabaseKey || !bucketName) {
      throw new InternalServerErrorException(missingSupabaseConfig());
    }

    const encodedPath = path
      .split('/')
      .map(encodeURIComponent)
      .join('/');

    const encodedBucket = encodeURIComponent(bucketName);
    // Quedas de conexão com o Storage são passageiras: tenta de novo antes de desistir.
    // "x-upsert: true" evita conflito caso uma tentativa anterior tenha gravado o arquivo.
    let response: Response | null = null;
    for (let attempt = 1; attempt <= STORAGE_UPLOAD_ATTEMPTS; attempt++) {
      try {
        response = await fetch(
          `${supabaseUrl}/storage/v1/object/${encodedBucket}/${encodedPath}`,
          {
            method: 'POST',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
              'Content-Type': contentType,
              'x-upsert': 'true',
            },
            body: new Uint8Array(fileBuffer),
            signal: AbortSignal.timeout(60_000),
          },
        );
      } catch {
        response = null;
      }
      if (response && response.status < 500) break;
      if (attempt < STORAGE_UPLOAD_ATTEMPTS) {
        this.logger.warn(
          `Envio de ${path} ao Storage falhou (tentativa ${attempt}); tentando de novo.`,
        );
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
    if (!response) {
      throw new BadGatewayException(
        'Não foi possível enviar o arquivo ao Supabase Storage',
      );
    }

    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new BadGatewayException(
        `Falha no upload para o Supabase: HTTP ${response.status}${
          details ? `: ${details.slice(0, 500)}` : ''
        }`,
      );
    }

    return {
      path,
      publicUrl: `${supabaseUrl}/storage/v1/object/public/${encodedBucket}/${encodedPath}`,
    };
  }

  /**
   * Envia o PPTX e, quando existirem, as imagens dos slides e o PDF:
   * pptx/{id}.pptx, webp/{id}/slide_NN.webp e pdf/{id}.pdf.
   */
  private async uploadPresentationFiles(files: AiPresentationFiles): Promise<{
    id: string;
    pptx: StoredFile;
    images: StoredFile[];
    pdf: StoredFile | null;
  }> {
    const id = randomUUID();
    const pptx = await this.uploadToSupabase(
      files.buffer,
      `${STORAGE_FOLDERS.pptx}/${id}.pptx`,
      PPTX_CONTENT_TYPE,
    );
    const extra: StoredFile[] = [];
    try {
      const images: StoredFile[] = [];
      for (const [index, image] of files.slideImages.entries()) {
        const number = String(index + 1).padStart(2, '0');
        const stored = await this.uploadToSupabase(
          image,
          `${STORAGE_FOLDERS.images}/${id}/slide_${number}.webp`,
          'image/webp',
        );
        extra.push(stored);
        images.push(stored);
      }
      let pdf: StoredFile | null = null;
      if (files.pdf) {
        pdf = await this.uploadToSupabase(
          files.pdf,
          `${STORAGE_FOLDERS.pdf}/${id}.pdf`,
          'application/pdf',
        );
        extra.push(pdf);
      }
      return { id, pptx, images, pdf };
    } catch (error) {
      // A pré-visualização é complementar: remove o que subiu e segue só com o PPTX.
      this.logger.warn(
        `Imagens/PDF da apresentação não foram enviados ao Supabase: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await Promise.all(
        extra.map((file) =>
          this.deletePptxFromSupabase(file.path).catch(() => undefined),
        ),
      );
      return { id, pptx, images: [], pdf: null };
    }
  }

  private async deletePptxFromSupabase(
    path: string,
  ): Promise<void> {
    const supabaseUrl =
      process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const supabaseKey = process.env.SUPABASE_SECRET_KEY;
    const bucketName = slidesBucketName();

    if (!supabaseUrl || !supabaseKey || !bucketName) {
      throw new Error(missingSupabaseConfig());
    }

    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    const encodedBucket = encodeURIComponent(bucketName);
    const response = await fetch(
      `${supabaseUrl}/storage/v1/object/${encodedBucket}/${encodedPath}`,
      {
        method: 'DELETE',
        headers: { apikey: supabaseKey },
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!response.ok) {
      throw new BadGatewayException('Não foi possível remover o arquivo do Supabase Storage');
    }
  }

  private async downloadFromSlidesBucket(
    publicUrl: string,
    fileType: string,
  ): Promise<Buffer> {
    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
    const supabaseKey = process.env.SUPABASE_SECRET_KEY;
    const bucketName = slidesBucketName();
    if (!supabaseUrl || !supabaseKey || !bucketName) {
      throw new InternalServerErrorException('Configuração do Supabase incompleta');
    }

    const encodedBucket = encodeURIComponent(bucketName);
    const publicPrefix = `/storage/v1/object/public/${encodedBucket}/`;
    const url = new URL(publicUrl);
    if (!url.pathname.startsWith(publicPrefix)) {
      throw new InternalServerErrorException(`A URL de ${fileType} não pertence ao bucket configurado`);
    }

    const path = url.pathname.slice(publicPrefix.length);
    const response = await fetch(
      `${supabaseUrl}/storage/v1/object/${encodedBucket}/${path}`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!response.ok) {
      throw new BadGatewayException(`Não foi possível baixar ${fileType}: HTTP ${response.status}`);
    }

    return Buffer.from(await response.arrayBuffer());
  }

  /** Imagens dos slides e PDF gravados no JSON da apresentação (para a página pública). */
  async getSlideImages(jsonUrl: string): Promise<{ images: string[]; pdfUrl: string | null }> {
    const json = (await this.downloadSlidesJson(jsonUrl)) as {
      imagens_slides?: unknown;
      pdf_url?: unknown;
    };
    const images = Array.isArray(json.imagens_slides)
      ? json.imagens_slides.filter((src): src is string => typeof src === 'string')
      : [];
    return { images, pdfUrl: typeof json.pdf_url === 'string' ? json.pdf_url : null };
  }

  private async downloadSlidesJson(publicUrl: string): Promise<object> {
    const buffer = await this.downloadFromSlidesBucket(publicUrl, 'JSON');
    try {
      const parsed: unknown = JSON.parse(buffer.toString('utf8'));
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Invalid JSON shape');
      }
      return parsed;
    } catch {
      throw new BadGatewayException('O JSON de slides armazenado no Supabase é inválido');
    }
  }

  private async getSourceName(
    url: string,
  ): Promise<string> {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        throw new Error();
      }

      const html = await response.text();

      const siteNameMatch = html.match(
        /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
      );

      if (siteNameMatch?.[1]) {
        return siteNameMatch[1].trim();
      }

      const titleMatch = html.match(
        /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
      );

      if (titleMatch?.[1]) {
        return titleMatch[1].trim();
      }

      const htmlTitleMatch = html.match(
        /<title[^>]*>([^<]+)<\/title>/i,
      );

      if (htmlTitleMatch?.[1]) {
        return htmlTitleMatch[1].trim();
      }
    } catch {
      // Usa o hostname como alternativa.
    }

    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  private async mapSources(sources: string[]) {
    return Promise.all(
      sources.map(async (url) => ({
        url,
        name: await this.getSourceName(url),
      })),
    );
  }

  async create(
    dto: CreateProjectsDto,
    userId: string,
  ) {
    // Valida antes de chamar serviços externos.
    await this.validateCreateRequest(dto, userId);

    // Temporariamente, ia_prompt não é enviado à IA.
    // O campo será enviado quando a API Python estiver atualizada.
    const aiFiles = await this.requestAi(dto);

    // Envia os arquivos para o bucket público.
    const stored = await this.uploadPresentationFiles(aiFiles);
    const storedSlides = stored.pptx;
    const slidesJson = {
      ...aiFiles.slidesJson,
      imagens_slides: stored.images.map((image) => image.publicUrl),
      pdf_url: stored.pdf?.publicUrl ?? null,
    };
    const uploadedFiles = [
      storedSlides,
      ...stored.images,
      ...(stored.pdf ? [stored.pdf] : []),
    ];

    try {
      const storedJson = await this.uploadToSupabase(
        Buffer.from(JSON.stringify(slidesJson, null, 2), 'utf-8'),
        `${STORAGE_FOLDERS.json}/${stored.id}.json`,
        'application/json; charset=utf-8',
      );
      uploadedFiles.push(storedJson);
      return await this.prisma.$transaction(async (tx) => {
        const authenticatedUserId = BigInt(userId);
        const responsibleUserId = BigInt(dto.user);

        const user = await tx.users.findUnique({
          where: { id: authenticatedUserId },
        });

        if (!user) {
          throw new NotFoundException(
            'Usuário não encontrado',
          );
        }

        const responsibleUser =
          await tx.users.findUnique({
            where: { id: responsibleUserId },
          });

        if (!responsibleUser) {
          throw new NotFoundException(
            'Usuário responsável não encontrado',
          );
        }

        if (responsibleUserId !== authenticatedUserId) {
          throw new ForbiddenException(
            'O usuário responsável deve ser o usuário autenticado',
          );
        }

        let family: bigint;
        let version: bigint;

        // NOVO PROJETO
        if (dto.family === 0) {
          const teamId = BigInt(dto.team);

          const team = await tx.teams.findUnique({
            where: { id: teamId },
          });

          if (!team) {
            throw new NotFoundException(
              'Time não encontrado',
            );
          }

          const userRole =
            await tx.users_teams.findFirst({
              where: {
                user: authenticatedUserId,
                team: teamId,
              },
            });

          if (!userRole) {
            throw new ForbiddenException(
              'Usuário não está vinculado a este time',
            );
          }

          if (userRole.team_approver) {
            throw new ForbiddenException(
              'Usuário aprovador não pode criar projetos neste time',
            );
          }

          version = 1n;

          const moment = new Date();

          const project = await tx.projects.create({
            data: {
              name: dto.name,
              user: responsibleUserId,
              team: teamId,
              version,
              family: 0n,
              pptx_url: storedSlides.publicUrl,
              json_url: storedJson.publicUrl,
              pdf_url: stored.pdf?.publicUrl ?? '',
              webp_url: stored.images[0]?.publicUrl ?? '',
              short_description: dto.short_description,
              full_description: dto.full_description,
              source: dto.source,
              main_department: dto.main_department,
              related_departments: dto.related_departments,
              areas: dto.areas,
              ods: dto.ods,
              theme: dto.theme,
              audience: dto.audience,
              technologies: dto.technologies,
              implementation_date:
                dto.implementation_date !== undefined
                  ? new Date(dto.implementation_date)
                  : null,
              keywords: dto.keywords,
              status: 1,
              last_update: moment,
              ...(dto.awards !== undefined
                ? {
                    awards: {
                      create: dto.awards.map((award) => ({
                        name: award.name ?? '',
                        institution: award.institution,
                        year: award.year,
                        description: award.description,
                        link: award.link,
                      })),
                    },
                  }
                : {}),
              ...(dto.indicators !== undefined
                ? {
                    indicators: {
                      create: dto.indicators.map(
                        (indicator) => ({
                          label: indicator.label,
                          value: indicator.value,
                          measure: indicator.measure,
                          source: indicator.source,
                          year: indicator.year,
                        }),
                      ),
                    },
                  }
                : {}),
            },
          });

          // O próprio ID do projeto identifica sua família.
          family = project.id;

          const updatedProject =
            await tx.projects.update({
              where: { id: project.id },
              data: { family },
            });

          await tx.projects_logs.create({
            data: {
              user: authenticatedUserId,
              action: 'criou',
              project: updatedProject.id,
              moment,
            },
          });

          return {
            id: updatedProject.id.toString(),
            pptx_url: updatedProject.pptx_url,
            json_url: updatedProject.json_url,
            pdf_url: updatedProject.pdf_url,
            webp_url: updatedProject.webp_url,
            slides_url: updatedProject.pptx_url,
          };
        }

        // NOVA VERSÃO
        family = BigInt(dto.family);

        const lastProject =
          await tx.projects.findFirst({
            where: { family },
            orderBy: { version: 'desc' },
          });

        if (!lastProject) {
          throw new NotFoundException(
            'Projeto original não encontrado',
          );
        }

        if (lastProject.status === 1) {
          throw new ForbiddenException(
            'Projetos em rascunho não podem ser atualizados',
          );
        }

        const userRole =
          await tx.users_teams.findFirst({
            where: {
              user: authenticatedUserId,
              team: lastProject.team,
            },
          });

        if (!userRole) {
          throw new ForbiddenException(
            'Usuário não está vinculado ao time do projeto',
          );
        }

        if (userRole.team_approver) {
          throw new ForbiddenException(
            'Usuário aprovador não pode criar projetos neste time',
          );
        }

        version = lastProject.version + 1n;

        const moment = new Date();

        const newProject = await tx.projects.create({
          data: {
            name: dto.name,
            user: responsibleUserId,
            team: lastProject.team,
            version,
            family,
            pptx_url: storedSlides.publicUrl,
            json_url: storedJson.publicUrl,
            pdf_url: stored.pdf?.publicUrl ?? '',
            webp_url: stored.images[0]?.publicUrl ?? '',
            short_description: dto.short_description,
            full_description: dto.full_description,
            source: dto.source,
            main_department: dto.main_department,
            related_departments: dto.related_departments,
            areas: dto.areas,
            ods: dto.ods,
            theme: dto.theme,
            audience: dto.audience,
            technologies: dto.technologies,
            implementation_date:
              dto.implementation_date !== undefined
                ? new Date(dto.implementation_date)
                : null,
            keywords: dto.keywords,
            status: 1,
            last_update: moment,
            ...(dto.awards !== undefined
              ? {
                  awards: {
                    create: dto.awards.map((award) => ({
                      name: award.name ?? '',
                      institution: award.institution,
                      year: award.year,
                      description: award.description,
                      link: award.link,
                    })),
                  },
                }
              : {}),
            ...(dto.indicators !== undefined
              ? {
                  indicators: {
                    create: dto.indicators.map(
                      (indicator) => ({
                        label: indicator.label,
                        value: indicator.value,
                        measure: indicator.measure,
                        source: indicator.source,
                        year: indicator.year,
                      }),
                    ),
                  },
                }
              : {}),
          },
        });

        await tx.projects_logs.create({
          data: {
            user: authenticatedUserId,
            action: 'criou',
            project: newProject.id,
            moment,
          },
        });

        return {
          id: newProject.id.toString(),
          pptx_url: newProject.pptx_url,
          json_url: newProject.json_url,
          pdf_url: newProject.pdf_url,
          webp_url: newProject.webp_url,
          slides_url: newProject.pptx_url,
        };
      });
    } catch (error) {
      // A persistência falhou depois do upload:
      // tenta remover o arquivo do Storage.
      await Promise.all(
        uploadedFiles.map((file) =>
          this.deletePptxFromSupabase(file.path).catch(() => undefined),
        ),
      );

      throw error;
    }
  }

  async update(
    id: string,
    dto: CreateProjectsDto,
    userId: string,
  ) {
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(id) },
    });

    if (!project) {
      throw new NotFoundException(
        'Projeto não encontrado',
      );
    }

    if (project.user !== BigInt(userId)) {
      throw new ForbiddenException(
        'Usuário não pode editar este projeto',
      );
    }

    const userRole =
      await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(userId),
          team: project.team,
        },
      });

    if (!userRole) {
      throw new ForbiddenException(
        'Usuário não está vinculado a este time',
      );
    }

    if (userRole.team_approver) {
      throw new ForbiddenException(
        'Usuário aprovador não pode editar projetos neste time',
      );
    }

    if (project.status !== 1) {
      throw new ForbiddenException(
        'Apenas projetos em rascunho podem ser editados',
      );
    }

    if (BigInt(dto.user) !== BigInt(userId)) {
      throw new ForbiddenException(
        'O usuário responsável deve ser o usuário autenticado',
      );
    }

    await this.prisma.$transaction(async (tx) => {
        const moment = new Date();

        const projectData: any = {
          name: dto.name,
          short_description: dto.short_description,
          full_description: dto.full_description,
          source: dto.source,
          main_department: dto.main_department,
          related_departments: dto.related_departments,
          areas: dto.areas,
          ods: dto.ods,
          theme: dto.theme,
          audience: dto.audience,
          technologies: dto.technologies,
          implementation_date:
            dto.implementation_date !== undefined
              ? new Date(dto.implementation_date)
              : null,
          keywords: dto.keywords,
          last_update: moment,
        };

        // ia_prompt não é persistido no banco.
        await tx.projects.update({
          where: { id: project.id },
          data: projectData,
        });

        if (dto.awards !== undefined) {
          const currentAwards = await tx.awards.findMany({
            where: { project_award: project.id },
            orderBy: { id: 'asc' },
            select: { id: true },
          });

          for (const [index, award] of dto.awards.entries()) {
            const data = {
              name: award.name ?? '',
              institution: award.institution,
              year: award.year,
              description: award.description,
              link: award.link,
            };

            if (currentAwards[index]) {
              await tx.awards.update({
                where: { id: currentAwards[index].id },
                data,
              });
            } else {
              await tx.awards.create({
                data: { project_award: project.id, ...data },
              });
            }
          }

        }

        if (dto.indicators !== undefined) {
          const currentIndicators = await tx.indicators.findMany({
            where: { project_indicator: project.id },
            orderBy: { id: 'asc' },
            select: { id: true },
          });

          for (const [index, indicator] of dto.indicators.entries()) {
            const data = {
              label: indicator.label,
              value: indicator.value,
              measure: indicator.measure,
              source: indicator.source,
              year: indicator.year,
            };

            if (currentIndicators[index]) {
              await tx.indicators.update({
                where: { id: currentIndicators[index].id },
                data,
              });
            } else {
              await tx.indicators.create({
                data: { project_indicator: project.id, ...data },
              });
            }
          }

        }

        await tx.projects_logs.create({
          data: {
            user: BigInt(userId),
            action: 'editou',
            project: project.id,
            moment,
          },
        });

      });

    return { ok: true };
  }

  async approve(id: string, userId: string) {
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(id) },
    });

    if (!project) {
      throw new NotFoundException(
        'Projeto não encontrado',
      );
    }

    const approver =
      await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(userId),
          team: project.team,
          team_approver: true,
        },
      });

    if (!approver) {
      throw new ForbiddenException(
        'Usuário não tem permissão para aprovar projetos deste time',
      );
    }

    // Ninguém aprova o próprio projeto, mesmo que vire aprovador do time depois de criá-lo.
    if (project.user === BigInt(userId)) {
      throw new ForbiddenException(
        'Você não pode aprovar um projeto criado por você',
      );
    }

    if (project.status !== 1) {
      throw new ForbiddenException(
        'Apenas projetos em rascunho podem ser aprovados',
      );
    }

    await this.prisma.$transaction(async (tx) => {
        const moment = new Date();

        await tx.projects.update({
          where: { id: project.id },
          data: {
            status: 2,
            last_update: moment,
          },
        });

        await tx.projects_logs.create({
          data: {
            user: BigInt(userId),
            action: 'aprovou',
            project: project.id,
            moment,
          },
        });

      });

    return { ok: true };
  }

  async deactivate(id: string, userId: string) {
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(id) },
    });

    if (!project) {
      throw new NotFoundException(
        'Projeto não encontrado',
      );
    }

    const approver =
      await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(userId),
          team: project.team,
          team_approver: true,
        },
      });

    if (!approver) {
      throw new ForbiddenException(
        'Usuário não tem permissão para inativar projetos deste time',
      );
    }

    if (project.status !== 2) {
      throw new ForbiddenException(
        'Apenas projetos ativos podem ser inativados',
      );
    }

    await this.prisma.$transaction(async (tx) => {
        const moment = new Date();

        await tx.projects.update({
          where: { id: project.id },
          data: {
            status: 3,
            last_update: moment,
          },
        });

        await tx.projects_logs.create({
          data: {
            user: BigInt(userId),
            action: 'inativou',
            project: project.id,
            moment,
          },
        });

      });

    return { ok: true };
  }

  async reject(id: string, userId: string) {
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(id) },
    });

    if (!project) {
      throw new NotFoundException(
        'Projeto não encontrado',
      );
    }

    const approver =
      await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(userId),
          team: project.team,
          team_approver: true,
        },
      });

    if (!approver) {
      throw new ForbiddenException(
        'Usuário não tem permissão para rejeitar projetos deste time',
      );
    }

    if (project.user === BigInt(userId)) {
      throw new ForbiddenException(
        'Você não pode rejeitar um projeto criado por você',
      );
    }

    if (project.status !== 1) {
      throw new ForbiddenException(
        'Apenas projetos em rascunho podem ser rejeitados',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const moment = new Date();

      await tx.projects.update({
        where: { id: project.id },
        data: {
          status: 3,
          last_update: moment,
        },
      });

      await tx.projects_logs.create({
        data: {
          user: BigInt(userId),
          action: 'rejeitou',
          project: project.id,
          moment,
        },
      });

    });

    return { ok: true };
  }

  async searchAwards(
    filters: {
      name?: string;
      institution?: string;
    },
    userId: string,
  ) {
    const projects = await this.find({}, userId);
    const normalizedName = normalizeText(filters.name ?? '');
    const normalizedInstitution = normalizeText(
      filters.institution ?? '',
    );
    const projectIds = projects.map((project) => BigInt(project.id));

    if (projectIds.length === 0) {
      return [];
    }

    const awards = await this.prisma.awards.findMany({
      where: { project_award: { in: projectIds } },
    });

    return awards
      .filter((award) => {
        const matchesName =
          !normalizedName ||
          normalizeText(award.name).includes(normalizedName);
        const matchesInstitution =
          !normalizedInstitution ||
          normalizeText(award.institution).includes(normalizedInstitution);

        return matchesName && matchesInstitution;
      })
      .map((award) => ({
        id: award.id.toString(),
        // A FK aceita nulo (ON DELETE SET NULL); a busca acima só traz prêmios com projeto.
        project_award: award.project_award?.toString() ?? null,
        institution: award.institution,
        year: award.year,
        description: award.description,
        link: award.link,
        name: award.name,
      }));
  }

  /**
   * Monta o filtro de projetos que o usuário pode ver (o mesmo de GET /projects).
   * Usado também para checar acesso a downloads e links de compartilhamento.
   */
  private async buildFindWhere(
    filters: {
      id?: string;
      name?: string;
      user?: string;
      team?: string;
      family?: string;
      main_department?: string;
      related_departments?: string;
      areas?: string;
      ods?: string;
      theme?: string;
      awards?: string;
      keywords?: string;
      status?: string;
      implementation_date?: string;
      mine?: string;
    },
    userId: string,
  ): Promise<any> {
    const authenticatedUserId = BigInt(userId);

    const authenticatedUser =
      await this.prisma.users.findUnique({
        where: { id: authenticatedUserId },
        select: { head_manager: true },
      });

    if (!authenticatedUser) {
      throw new NotFoundException(
        'Usuário não encontrado',
      );
    }

    const where: any = {};

    if (filters.id !== undefined) {
      where.id = BigInt(filters.id);
    }

    if (filters.name !== undefined) {
      where.name = {
        equals: filters.name,
        mode: 'insensitive',
      };
    }

    if (filters.user !== undefined) {
      where.user = BigInt(filters.user);
    }

    if (filters.team !== undefined) {
      where.team = BigInt(filters.team);
    }

    if (filters.family !== undefined) {
      where.family = BigInt(filters.family);
    }

    if (filters.main_department !== undefined) {
      where.main_department = filters.main_department;
    }

    if (filters.related_departments !== undefined) {
      where.related_departments = {
        hasEvery: filters.related_departments.split(','),
      };
    }

    if (filters.areas !== undefined) {
      where.areas = {
        hasEvery: filters.areas.split(','),
      };
    }

    if (filters.ods !== undefined) {
      where.ods = {
        hasEvery: filters.ods.split(',').map(Number),
      };
    }

    if (filters.theme !== undefined) {
      where.theme = filters.theme;
    }

    if (filters.status !== undefined) {
      where.status = Number(filters.status);
    }

    if (filters.implementation_date !== undefined) {
      if (filters.implementation_date === 'null') {
        where.implementation_date = null;
      } else {
        where.implementation_date = new Date(
          filters.implementation_date,
        );
      }
    }

    if (filters.mine === 'true') {
      where.user = authenticatedUserId;
    } else if (!authenticatedUser.head_manager) {
      const [sectorAssignments, teamAssignments] = await Promise.all([
        this.prisma.users_sectors.findMany({
          where: { user: authenticatedUserId },
          select: { sector: true, sector_manager: true },
        }),
        this.prisma.users_teams.findMany({
          where: { user: authenticatedUserId },
          select: { team: true, team_manager: true, team_approver: true },
        }),
      ]);

      const sectorIds = Array.from(
        new Set(
          sectorAssignments.flatMap((role) =>
            role.sector_manager ? [role.sector] : [],
          ),
        ),
      );

      const managedTeamIds = Array.from(
        new Set(
          teamAssignments.flatMap((role) =>
            role.team_manager
              ? [role.team]
              : [],
          ),
        ),
      );

      const approverTeamIds = Array.from(
        new Set(
          teamAssignments.flatMap((role) =>
            role.team_approver
              ? [role.team]
              : [],
          ),
        ),
      );

      const isManager = sectorIds.length > 0 || managedTeamIds.length > 0;
      const isApprover = approverTeamIds.length > 0;

      if (isManager) {
        const teamsFromSectors =
          sectorIds.length > 0
            ? await this.prisma.teams.findMany({
                where: {
                  sector: {
                    in: sectorIds,
                  },
                },
                select: {
                  id: true,
                },
              })
            : [];

        // Inclui os times em que a pessoa aprova: quem é gestor e aprovador ao mesmo
        // tempo não via os rascunhos da própria fila de aprovação.
        const allowedTeamIds = Array.from(
          new Set([
            ...managedTeamIds,
            ...teamsFromSectors.map((team) => team.id),
            ...approverTeamIds,
          ]),
        );

        // Gestores veem os times que gerenciam e também os próprios projetos de outros
        // times (antes o autor não achava a própria apresentação ao abri-la pelo id).
        where.AND = [
          ...(where.AND ?? []),
          {
            OR: [
              { team: { in: allowedTeamIds } },
              { user: authenticatedUserId },
            ],
          },
        ];
      } else if (isApprover) {
        // Approver vê projetos dos times onde é aprovador quando:
        // - filtrando rascunhos (status=1) para a fila de aprovação, ou
        // - buscando por ID específico (para abrir a apresentação completa)
        const isFilteringDrafts = filters.status === '1';
        const isFetchingById = !!filters.id;
        if (isFilteringDrafts && !isFetchingById) {
          // Fila de aprovação: só os times em que a pessoa aprova.
          where.AND = [
            ...(where.AND ?? []),
            {
              team: {
                in: approverTeamIds,
              },
            },
          ];
        } else if (isFetchingById) {
          // Abrir pelo id: projetos dos times que aprova ou os que a própria pessoa criou.
          where.AND = [
            ...(where.AND ?? []),
            {
              OR: [
                { team: { in: approverTeamIds } },
                { user: authenticatedUserId },
              ],
            },
          ];
        } else {
          where.AND = [
            ...(where.AND ?? []),
            {
              user: authenticatedUserId,
            },
          ];
        }
      } else {
        where.AND = [
          ...(where.AND ?? []),
          {
            user: authenticatedUserId,
          },
        ];
      }
    }

    return where;
  }

  /** true se o usuário enxerga o projeto pelas mesmas regras de GET /projects. */
  async canView(projectId: string, userId: string): Promise<boolean> {
    const where = await this.buildFindWhere({ id: projectId }, userId);
    const project = await this.prisma.projects.findFirst({ where, select: { id: true } });
    return project !== null;
  }

  async find(
    filters: {
      id?: string;
      name?: string;
      user?: string;
      team?: string;
      family?: string;
      main_department?: string;
      related_departments?: string;
      areas?: string;
      ods?: string;
      theme?: string;
      awards?: string;
      keywords?: string;
      status?: string;
      implementation_date?: string;
      mine?: string;
    },
    userId: string,
  ) {
    const where = await this.buildFindWhere(filters, userId);

    let projects = await this.prisma.projects.findMany({
      where,
      orderBy: { version: 'asc' },
      include: {
        awards: true,
        indicators: true,
      },
    });

    if (filters.awards !== undefined) {
      const awards = filters.awards
        .split(',')
        .map(normalizeText);

      projects = projects.filter((project) =>
        awards.every((award) =>
          project.awards.some(
            (projectAward) =>
              normalizeText(projectAward.institution) ===
              award,
          ),
        ),
      );
    }

    if (filters.keywords !== undefined) {
      const keywords = filters.keywords
        .split(',')
        .map(normalizeText);

      projects = projects.filter((project) =>
        keywords.every((keyword) =>
          project.keywords.some(
            (projectKeyword) =>
              normalizeText(projectKeyword) === keyword,
          ),
        ),
      );
    }

    return Promise.all(
      projects.map(async (project) => {
        const slidesJson =
          filters.id !== undefined && project.json_url
            ? await this.downloadSlidesJson(project.json_url)
            : null;

        return {
          id: project.id.toString(),
          name: project.name,
          user: project.user.toString(),
          team: project.team.toString(),
          version: project.version.toString(),
          family: project.family.toString(),
          pptx_url: project.pptx_url,
          json_url: project.json_url,
          pdf_url: project.pdf_url,
          webp_url: project.webp_url,
          slides_url: project.pptx_url,
          slides_json: slidesJson,
          short_description: project.short_description,
          full_description: project.full_description,
          source: await this.mapSources(project.source),
          main_department: project.main_department,
          related_departments: project.related_departments,
          areas: project.areas,
          ods: project.ods,
          theme: project.theme,
          audience: project.audience,
          technologies: project.technologies,
          implementation_date: project.implementation_date,
          last_update: project.last_update,
          keywords: project.keywords,
          status: project.status,
          awards: project.awards.map((award) => ({
            institution: award.institution,
            year: award.year,
            description: award.description,
            link: award.link,
          })),
          indicators: project.indicators.map((indicator) => ({
            label: indicator.label,
            value: indicator.value,
            measure: indicator.measure,
            source: indicator.source,
            year: indicator.year,
          })),
        };
      }),
    );
  }
}
