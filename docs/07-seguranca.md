# Segurança

## Princípios

A segurança será implementada desde o início do projeto.

## Regras

- Senhas armazenadas somente em formato seguro;
- Segredos fora do código-fonte;
- Arquivo `.env` nunca deve ser enviado ao Git;
- Validação obrigatória no backend;
- Autenticação nas rotas protegidas;
- Autorização no backend;
- Uso de HTTPS em produção;
- Proteção contra SQL Injection;
- Proteção contra XSS;
- Controle de uploads quando houver;
- Registro de eventos importantes em auditoria;
- Princípio do menor privilégio.

## Respostas HTTP

401 - usuário não autenticado.

403 - usuário autenticado, mas sem permissão.

404 - recurso não encontrado.

422 - dados inválidos.

500 - erro interno do servidor.

## Regra importante

Ocultar uma opção no frontend não representa segurança.

Toda operação protegida deverá ser validada pelo backend.

## Operação segura (implementado)

- Copie `backend/.env.example` para `backend/.env` e preencha `SECRET_KEY` e
  `DATABASE_URL`. O arquivo preenchido nunca entra no Git.
- Em produção, use `SESSION_COOKIE_SECURE=true` com HTTPS. As cookies de sessão
  e CSRF já são `HttpOnly` e `SameSite=Lax`; o CSRF continua obrigatório nas
  escritas.
- `backend/run.py` é somente para desenvolvimento. Em produção, sirva
  `backend/wsgi.py` com um servidor WSGI e mantenha `debug` desligado.
- Login falho é limitado por IP + usuário (`LOGIN_MAX_FAILED_ATTEMPTS` dentro de
  `LOGIN_RATE_WINDOW_SECONDS`), com HTTP 429 e `Retry-After`; um login correto
  reinicia a contagem.
- `backend/scripts/seed_dev.py` aplica a cadeia Alembic (`flask db upgrade`)
  antes de criar o administrador de desenvolvimento. Não use `db.create_all()`
  para preparar um banco: a sequência e os triggers do prontuário vivem nas
  migrations.
- A esteira de CI aplica as migrations em MySQL 8 e roda a suíte backend;
  o procedimento de validação local está em
  `backend/docs/validation-environment.md`.
- Desde a 0.0.15, toda escrita sensível registra um evento em `audit_events`
  com autor, ação, entidade, data/hora e resultado, inclusive quando a view
  retorna erro ou levanta exceção tratada como 4xx/5xx. Os detalhes guardam
  apenas nomes de campos simples, com redação normalizada de aliases sensíveis;
  valores de senhas, credenciais, tokens, CPF e evidências, query string e
  headers nunca entram no evento. Falhas na gravação do evento são registradas
  em log e não alteram a resposta da operação. Não existe rota para consultar
  ou alterar eventos nesta versão.
