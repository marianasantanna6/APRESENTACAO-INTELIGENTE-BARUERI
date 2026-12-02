# Relatório de testes — Apresentação Inteligente Barueri

Data: 01/12/2026. Ambiente: execução local (frontend `localhost:5173`, backend `localhost:3000`, IA `localhost:8000`) com o banco e o Storage do Supabase da equipe e as 15 contas de teste da equipe. Base: o *Roteiro de Testes BackEnd* (Piettro Xavier de Souza), ampliado com testes da IA, da interface e do ciclo completo dos projetos.

## Resultado geral

O sistema está funcional de ponta a ponta. Dos testes executados, todos os de autenticação, permissões, validação, recuperação de senha, fluxo de aprovação, notificações e interface passaram. Os testes de visibilidade, regras e histórico que falharam na primeira execução levaram a quatro correções no código e passaram na reexecução. Restam **3 pontos para decisão da equipe** (não são defeitos de código) e **3 gerações pendentes**, bloqueadas pela cota diária gratuita do Gemini.

| Grupo | Aprovados | Observação |
| --- | --- | --- |
| Autenticação | 15/15 | Login por e-mail, CPF (com ou sem pontuação) e maiúsculas; mensagens que não revelam cadastro; token de 48 h; rotas sem token ou com token inválido → 401 |
| Permissões (negativas) | 18/18 | Criar setor, time e usuário, nomear gestores e aprovadores, virar head-manager, aprovar/inativar fora do papel → 403 |
| Validação | 5/5 | Projeto sem nome, sem fonte, ODS não numérica, prêmio sem nome, id inválido → 400 com mensagem |
| Projetos (regras) | 8/8 + 4/4 | Criar em nome de outro, em time alheio ou sendo aprovador → 403; nova versão com rascunho aberto → 403; editar projeto fora de rascunho → 403 |
| Recuperação de senha | 3/3 | Resposta genérica; token inválido → 401; senha curta → 400 |
| Serviço de IA | 5/5 | `/health`; campo desconhecido e ODS 18 → 422; download inexistente ou com *path traversal* recusado |
| Fluxo de aprovação | 3/3 | Aprovar (status 2), rejeitar (3), inativar (3) |
| Histórico e notificações | 7/7 | criou, editou, aprovou, rejeitou, inativou; aviso de aprovação e de rejeição ao autor |
| Interface | 21/21 | Ver tabela abaixo |
| Escopo de consulta | 6/8 | 2 pontos para decisão (abaixo) |
| Download | 2/3 | 1 ponto para decisão (abaixo) |
| Geração e Storage | 32/39 | 3 gerações bloqueadas pela cota; versão 1 do projeto 1 sem imagens (gerada antes da correção do Storage) |

## Testes de interface

| Teste | Resultado |
| --- | --- |
| Login: campos vazios, senha curta, senha errada | Mensagens corretas |
| Acesso por perfil: comum, aprovador, aprovador e gestor, gestor de setor | Menus e redirecionamentos corretos |
| Tela Times: fila mostra só times em que a pessoa aprova; aprovação pela tela | Correto (projeto Barueri A aprovado pela Camila) |
| Apresentação gerada: botões do autor com projeto aprovado | Baixar PPTX, Exportar PDF, Nova versão, Modo Apresentador; sem Aprovar/Rejeitar |
| Modo apresentador | Abre em tela cheia com as imagens do PPTX, 7 slides (6 + referências), seta avança, Esc fecha |
| Downloads | PPTX (211 KB) e PDF (639 KB) com o nome do projeto |
| Notificações | "Projeto aprovado" com data e hora no sino do autor |
| Administração | Gestores veem os funcionários dos times que gerenciam |
| Idioma (Google Tradutor), recuperar e redefinir senha | Funcionam |
| Celular (375 px): 4 páginas públicas e 7 logadas | Sem rolagem horizontal |
| Tema escuro e alto contraste | Aplicados na hora; sem salvar, voltam ao padrão |

## Defeitos encontrados e corrigidos

| # | Defeito | Correção |
| --- | --- | --- |
| 1 | Login sem corpo derrubava a rota (500) | Responde 401 "Email ou CPF inválidos" |
| 2 | A IA apontava para um projeto Supabase que não existe mais; memória de pesquisas (RAG) nunca funcionava | Tabela `research_memories` criada no banco da equipe, com RLS; IA reconfigurada |
| 3 | Uma queda de conexão no envio ao Storage deixava a apresentação sem imagens e sem PDF | Até 3 tentativas por arquivo |
| 4 | O backend esperava só 240 s pela IA; uma geração levou exatamente isso | Limite de 6 minutos |
| 5 | Gravação do projeto falhava após a geração (Prisma P2028: espera de 2 s por conexão) | Transações com até 15 s de espera |
| 6 | Modelo reserva `gemini-3-flash-preview` descontinuado (404) | Reservas trocadas; principal passou a `gemini-3.7-flash`, o mais rápido no teste (33 s contra 269 s) |
| 7 | Tempo limite do Gemini fixo em 30 s no código, ignorando o `.env` | Lido do `.env` (padrão 90 s) |
| 8 | Limite por minuto do Gemini tratado como cota esgotada; a espera anunciada no log não acontecia | Espera o `retryDelay` e tenta de novo; só a cota diária desiste |
| 9 | Autor que é gestor ou aprovador em outro time não abria o próprio projeto nem via o histórico dele | Busca e histórico incluem sempre os projetos da própria pessoa |
| 10 | Quem é gestor e aprovador não via na fila os rascunhos dos times em que aprova | Busca inclui os times de aprovação; a tela Times mostra só esses |
| 11 | Projeto sem fonte passava pelo backend e a IA recusava com 502 confuso | Backend exige de 1 a 20 fontes (400 com mensagem) |
| 12 | Log de atividades com registros de demonstração; tela Times aprovava "localmente" mesmo com erro | Removidos; a tela só muda com confirmação do backend |

## Pontos para decisão da equipe

1. **Lista de usuários aberta:** `GET /management` devolve nome, e-mail e status dos 16 usuários a qualquer pessoa logada.
2. **Download do PPTX sem restrição:** qualquer pessoa logada baixa o PPTX de qualquer projeto pela API (o bucket também é público).
3. **Escopo do gestor de setor:** pela regra nova (30/11), ele vê e gerencia só os vínculos com o setor, não os dos times do setor — diverge do roteiro de testes.

## Limitações e pendências

- **Cota do Gemini (plano gratuito): 20 requisições por dia para cada modelo.** Cada geração usa várias. Em 01/12 a cota dos quatro modelos acabou; volta no dia seguinte. Para gerar ao vivo na apresentação, usar uma chave com faturamento ativo.
- **Conexão instável** com Supabase e Gemini durante os testes (quedas e tempo esgotado), mitigada pelas correções 3 e 5.
- **Pendentes (dependem da cota):** gerar *Transporte Escolar sem Papel*, *Programa Famílias Fortes* e *ACT* (este pela tela Criar); gerar as versões 2 de *Conexão Gratuita* (a versão 1 ficou sem imagens e foi usada no teste de inativação) e de *Transporte Escolar*; refazer o teste de inativação.
- **Qualidade de código:** o ESLint do backend aponta 527 problemas (quase todos de formatação Prettier e tipos `any`); o frontend mantém 259 erros de tipo antigos e o ESLint não está analisando os arquivos; não há testes automatizados.

## Projetos de demonstração (situação em 01/12/2026)

| Projeto | Time | Situação |
| --- | --- | --- |
| Regularização do Conjunto Habitacional Barueri A | Regularização Fundiária | Aprovado |
| Morar Bem: reformas gratuitas em moradias | Desenvolvimento Habitacional | Aguardando aprovação |
| Conexão Gratuita: Wi-Fi Público Internet Social (v1) | Cidade Inteligente | Inativo (teste); aguarda versão 2 |

Os projetos de teste usados (rejeição) foram apagados do banco e do Storage.
