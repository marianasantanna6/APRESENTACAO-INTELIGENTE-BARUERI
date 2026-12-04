# Roteiro do dia da banca

A demonstração roda **no seu computador**: backend, IA e frontend. O banco e os arquivos estão no Supabase, na nuvem, e não precisam ser iniciados.
Um **túnel da Cloudflare** cria um endereço público temporário. É ele que faz o link e o QR code de "Compartilhar" abrirem no celular de qualquer pessoa.

---

## 1. Na véspera (uma vez só)

1. **Apague ou rejeite o projeto de teste.** O projeto 13, "Barueri Cidade Inteligente e Sustentável…", foi gerado no ensaio e está pendente. Se ele continuar lá, a banca vê dois projetos com o mesmo nome.
2. **Faça o ensaio completo uma vez**, seguindo as seções 2 a 4 abaixo.

O formulário do Wagner já vem preenchido por padrão, em qualquer navegador, sem link especial. A associação fica em `frontend/public/rascunhos/usuarios.json`. Depois de gerar uma apresentação, o próximo **Criar** volta a abrir preenchido, então dá para ensaiar quantas vezes quiser.

## 2. Subir tudo (cerca de 2 minutos)

**Jeito mais fácil:** dê dois cliques em `scripts\demo\Iniciar demonstracao.cmd`.

O script abre quatro janelas, cada uma com os seus logs: **Backend**, **IA**, **Frontend** e **Túnel público**. Ele espera cada serviço responder e mostra **OK** ou **FALHOU** para cada um. No final, mostra o **endereço público** e abre o site no navegador.

**Pelo VS Code (alternativa):** abra 4 terminais, um para cada comando abaixo.

```powershell
cd C:\APRESENTACAO-INTELIGENTE-BARUERI\backend; npm run start:dev
```
```powershell
cd C:\APRESENTACAO-INTELIGENTE-BARUERI; .\IA\.venv\Scripts\python.exe -B -m uvicorn api:app --app-dir IA\src --host 127.0.0.1 --port 8000
```
```powershell
cd C:\APRESENTACAO-INTELIGENTE-BARUERI\frontend; npm run dev
```
```powershell
powershell -ExecutionPolicy Bypass -File C:\APRESENTACAO-INTELIGENTE-BARUERI\scripts\demo\iniciar-tunel.ps1
```

Cada serviço está pronto quando aparece:

| Serviço | Mensagem |
|---|---|
| Backend | `Nest application successfully started` |
| IA | `Uvicorn running on http://127.0.0.1:8000` |
| Frontend | `Local: http://localhost:5173/` |
| Túnel | `ENDEREÇO PÚBLICO: https://…trycloudflare.com` |

## 3. Conferir antes de começar

- [ ] Nenhuma janela mostra erro em vermelho.
- [ ] `http://127.0.0.1:8000/health` mostra `{"status":"ok"}`.
- [ ] O site abre em `http://localhost:5173` e o login do Wagner funciona.
- [ ] Em **Criar**, o formulário está preenchido, com o aviso verde.
- [ ] **Teste do celular:** abra "Compartilhar" num projeto aprovado, escaneie o QR com o celular **no 4G (sem Wi-Fi)** e veja se a apresentação abre.

## 4. Durante a apresentação

1. Use o site pelo `http://localhost:5173`, que é mais rápido. **Não feche a janela do túnel.**
2. Entre como **Wagner**, clique em **Criar**, revise os campos e clique em **Gerar Apresentação**. Leva de 1 a 2 minutos, e a janela **IA** vai mostrando o andamento.
3. O projeto fica **pendente**. Para mostrar a aprovação, saia e entre como **Débora Batista**, a aprovadora do time Cidade Inteligente.
4. Com o projeto aprovado, clique em **Compartilhar**. O link e o QR code já usam o endereço público. Peça para a banca escanear.

## 5. Se algo der errado

| Problema | O que fazer |
|---|---|
| Uma janela diz que a porta está em uso | Já tem uma cópia rodando. Feche as janelas antigas e rode o script de novo. O script reaproveita o que já estiver no ar. |
| O link mostra `localhost` em vez de `trycloudflare` | O túnel caiu. Feche a janela do túnel, rode o comando do túnel de novo e reabra o "Compartilhar". **O endereço muda a cada vez**, então gere o QR de novo. |
| A geração demora mais de 3 minutos ou dá erro | Veja a janela **IA**. Confira a internet (o Gemini e o Supabase estão na nuvem) e tente gerar de novo. |
| O formulário não está preenchido | Provavelmente alguém clicou em "Limpar formulário". Logado como Wagner, abra `http://localhost:5173/criar?rascunho=forum-ribeirao-pires-2026` uma vez. |

## 6. O que dizer sobre a hospedagem

> A solução está pronta para ser hospedada: o frontend na Vercel, e o backend e a IA no Render. A IA precisa de um servidor com LibreOffice e pelo menos 2 GB de memória, cerca de US$ 25 por mês. Para a demonstração, usamos um túnel seguro da Cloudflare até a máquina local. Por isso o link e o QR code funcionam em qualquer celular, sem o custo de manter um servidor só para a banca.

Para encerrar, feche as janelas. Fechar a do túnel faz os links voltarem ao endereço local.
