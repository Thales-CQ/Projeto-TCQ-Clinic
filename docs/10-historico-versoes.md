# Histórico de Versões — TCQ Clinic

Este documento registra somente versões concluídas, com seus objetivos,
principais alterações, testes realizados e commits correspondentes.
Deve ser atualizado após a conclusão de cada versão.

## Versão 0.0.1

### Status

CONCLUÍDA

### Objetivo

Criar a estrutura inicial do projeto e iniciar o controle de versão com Git.

### Principais alterações

- Criação da estrutura inicial do projeto em `/home/administrator/clinica`.
- Início do controle de versão com Git.

### Testes realizados

Não há informações disponíveis sobre testes realizados nesta versão.

### Commits correspondentes

- `1c8887e`

## Versão 0.0.2

### Status

CONCLUÍDA

### Objetivo

Criar a base técnica funcional do sistema clínico, integrando backend,
frontend e banco de dados.

### Principais alterações

- Estrutura inicial do backend Flask.
- Frontend React e comunicação com o backend.
- Acesso do frontend pela rede local.
- Integração com MySQL, SQLAlchemy e Flask-Migrate.
- Configuração por variáveis de ambiente.
- Teste automatizado do backend em `backend/tests/test_health.py`.

Principais arquivos do backend:

```text
backend/
├── app/
│   ├── __init__.py
│   ├── config.py
│   ├── extensions.py
│   └── routes/
│       ├── __init__.py
│       └── health.py
├── tests/
│   └── test_health.py
├── requirements.txt
└── run.py
```

### Testes realizados

Comando executado no diretório `backend`:

```bash
python -m pytest -q
```

Resultado registrado:

```text
1 passed in 0.63s
```

### Commits correspondentes

- `e4b4eb7`
- `ddae06e`
- `35bb244`
- `44d0f7b`

## Versão 0.0.3

### Status

CONCLUÍDA

### Objetivo

Criar a base de usuários do sistema.

### Principais alterações

- Criação do pacote `app/models`.
- Criação do model `User`.
- Campos `id`, `username`, `password_hash`, `is_active` e `created_at`.
- Armazenamento de senha através de hash.
- Métodos `set_password()` e `check_password()`.
- Inicialização do Flask-Migrate/Alembic.
- Primeira migration.
- Criação da tabela `users` no MySQL.
- Índice único para `username`.
- Criação dos testes automatizados do model `User`.

### Testes realizados

- Migration aplicada com sucesso no MySQL.
- Tabela `users` verificada diretamente no banco.
- Índice único `ix_users_username` verificado.

Comando executado no diretório `backend`:

```bash
python -m pytest -q
```

Resultado registrado:

```text
3 passed in 1.16s
```

### Commits correspondentes

- `fc06e86` — feat: cria base de usuarios e migrations

## Versão 0.0.4

### Status

CONCLUÍDA

### Objetivo

Criar de forma segura o primeiro usuário administrador do sistema.

### Principais alterações

- Criação do comando Flask CLI `create-admin`.
- Solicitação interativa de username e senha.
- Senha oculta durante a digitação.
- Confirmação de senha.
- Normalização do username com `strip()` e conversão para minúsculas (`lower()`).
- Validação de username vazio.
- Exigência mínima de 12 caracteres na senha.
- Bloqueio de username duplicado.
- Uso de `set_password()` para armazenamento somente em hash.
- Criação de testes automatizados do comando.
- Isolamento dos testes com SQLite em memória, sem acessar o MySQL real.

### Testes realizados

- Comando `create-admin` registrado e funcionando.
- Senha curta rejeitada.
- Criação válida confirmada.
- Hash da senha verificado.
- Username duplicado rejeitado.
- Usuário real verificado no MySQL.

Comando executado no diretório `backend`:

```bash
python -m pytest -q
```

Resultado registrado:

```text
6 passed in 1.40s
```

### Commits correspondentes

- `19036aa` — feat: adiciona criacao segura de administrador

## Versão 0.0.5

### Status

CONCLUÍDA

### Objetivo

Implementar a autenticação backend baseada em sessão segura.

### Principais alterações

- `POST /api/v1/auth/login`.
- `GET /api/v1/auth/me`.
- `POST /api/v1/auth/logout`.
- Autenticação baseada em sessão Flask.
- Sessão contendo somente `user_id`.
- Cookie `HttpOnly`.
- `SameSite=Lax`.
- `Secure` configurável conforme ambiente.
- Duração da sessão de 30 minutos.
- Rejeição genérica para usuário inexistente, senha incorreta e usuário inativo.
- Revalidação do usuário em `/me`.
- Proteção CSRF com token assinado.
- Validação adicional de `Origin`.
- Testes isolados usando SQLite em memória.
- Sem JWT, localStorage, alterações no frontend, roles ou permissions.

### Testes realizados

Comando executado no diretório `backend`:

```bash
python -m pytest -q
```

Resultado registrado:

```text
58 passed in 8.98s
```

### Commits correspondentes

- `a7a843b` — feat: adiciona autenticacao backend com sessao segura

### Pendências deliberadas para produção

- HTTPS.
- `SESSION_COOKIE_SECURE=true`.
- `SECRET_KEY` forte no ambiente.
- Configuração correta de proxy/origem.
- Limitação de tentativas de login.
- Mecanismo futuro de revogação server-side de sessões roubadas.

## Versão 0.0.6

### Status

CONCLUÍDA

### Objetivo

Implementar a autenticação no frontend integrada ao backend da versão 0.0.5.

### Principais alterações

- Tela de login responsiva e acessível.
- `AuthContext` e `AuthProvider`.
- Restauração automática da sessão via `/auth/me`.
- Login e logout integrados à API.
- CSRF mantido somente em memória.
- Sem JWT, `localStorage` ou `sessionStorage`.
- `AuthLayout` e `MainLayout` reutilizáveis.
- Componente `Button` reutilizável.
- Estilos organizados com tokens CSS e preparação para temas.
- Estrutura mobile-first.
- Tratamento amigável de falhas de rede.
- Proxy Vite preservando Origin/Host com `changeOrigin: false`.

### Testes realizados

- `npm run lint`: PASS.
- `npm run build`: PASS.
- Testes do backend: 58 passed.
- `git diff --check`: PASS.
- Validação manual no navegador: PASS nos seis pontos definidos.

### Commits correspondentes

- `5db5998` — feat: adiciona autenticacao no frontend

## Versão 0.0.7

### Status

CONCLUÍDA

### Objetivo

Implementar o cadastro e a listagem de pacientes integrados à autenticação do sistema.

### Principais alterações

- Cadastro e listagem de pacientes no backend e frontend.
- Validação de nome completo, CPF, telefone, data de nascimento e sexo, com erros por campo.
- Migrations para os dados dos pacientes, com verificações que abortam se houver `NULL` antes de aplicar `NOT NULL`.
- Sessão de login marcada como permanente para aplicar o limite configurado.

### Testes realizados

- Backend: `255 passed`, com 12 avisos.
- Frontend: `npm run lint` e `npm run build` concluídos com sucesso.

### Commits correspondentes

- `00ef937` — feat: adiciona cadastro e listagem de pacientes

### Pendências futuras

- Busca de pacientes.
- Edição de pacientes.
- Paginação completa da lista.

Nota: essas pendências foram resolvidas posteriormente nas versões 0.0.8 e
0.0.9.

## Versão 0.0.8

### Status

CONCLUÍDA

### Objetivo

Completar a consulta e permitir visualizar, editar, inativar e reativar
pacientes.

### Principais alterações

- Consulta e pesquisa de pacientes, com carregamento dos dados atuais para edição.
- Endpoints de detalhe, atualização e alteração de status.
- Formulário de edição integrado à API.

### Evidências e cobertura de testes

- Backend: `backend/app/routes/patients.py` e
  `backend/tests/test_patients_api.py`.
- Validação: `backend/tests/test_patient_validation.py`.
- Frontend: `frontend/src/features/patients/` e
  `frontend/tests/patients-validation.test.mjs`.
- Os arquivos indicam cobertura do fluxo; este registro não afirma uma
  execução de testes específica para esta versão.

### Commits correspondentes

- `d1e36e6` — melhora consulta e pesquisa de pacientes.
- `afab564` — adiciona gerenciamento de pacientes na API.
- `5d265d2` — adiciona serviços de gerenciamento de pacientes.
- `83b64c8` — adiciona edição na consulta de pacientes.
- `ffb2bf6` — adiciona tela de edição de pacientes.
- `12f57a7` — atualiza o roadmap da versão 0.0.8.

## Versão 0.0.9

### Status

CONCLUÍDA

### Objetivo

Adicionar pesquisa server-side e paginação à consulta de pacientes.

### Principais alterações

- Pesquisa por nome, CPF e telefone com normalização de caixa, acentos e
  pontuação.
- Paginação de 20 pacientes por página e total de resultados na resposta.
- Controles de página e estados de carregamento, erro e ausência de resultados.

### Evidências e cobertura de testes

- Backend: `backend/app/patient_search.py`,
  `backend/app/routes/patients.py` e testes de pesquisa e paginação em
  `backend/tests/test_patients_api.py`.
- Frontend: `frontend/src/features/patients/` e
  `frontend/tests/patients-validation.test.mjs`.
- O roadmap registra os itens como concluídos; este histórico não afirma uma
  execução de testes específica para esta versão.

### Commits correspondentes

- `0950c70` — adiciona pesquisa e paginação de pacientes na API.
- `7ea700f` — adiciona pesquisa e paginação na consulta de pacientes.
- `2987ecc` — registra a conclusão da versão 0.0.9 no roadmap.

## Versão 0.0.10

### Status

CONCLUÍDA

### Objetivo

Consolidar o fluxo de pacientes existente e registrar a regra de inativação
para fluxos clínicos futuros.

### Principais alterações

- Revisão e consolidação de cadastro, edição, validações e tratamento de
  conflitos de pacientes.
- Pacientes inativos permanecem registrados; a exclusão de novos fluxos
  clínicos será aplicada quando esses fluxos existirem.
- Aniversariantes inativos são excluídos do resumo do Dashboard.

### Evidências e cobertura de testes

- Backend: `backend/app/routes/patients.py`,
  `backend/app/validators/patient.py` e testes de validação, status,
  duplicidade e atualização em `backend/tests/`.
- Frontend: `frontend/src/features/patients/` e
  `frontend/tests/patients-validation.test.mjs`.
- A regra para agendamentos permanece futura; esta versão não implementa
  Agenda nem Agendamentos.

### Commits correspondentes

- `8c07409` — consolida fluxo de pacientes.
- `b79706f` — ajusta aniversariantes ativos no Dashboard.
- `ef9fe5f` — redefine o roadmap da primeira versão clínica e registra a
  regra de pacientes inativos.

## Versão 0.0.11

### Status

CONCLUÍDA

### Objetivo

Implementar gestão de usuários, incluindo autenticação segura de contas,
associação a perfis e administração de senha e status.

### Principais alterações

- Cadastro, consulta, edição, ativação e inativação de usuários.
- Troca e redefinição de senha; usuários inativos não autenticam.
- Associação de múltiplos perfis e proteção para operações administrativas.
- Documentação dos contratos backend e dos fluxos frontend de Usuários.

### Evidências e cobertura de testes

- Backend: `backend/app/routes/users.py`, `backend/app/user_api.py`,
  `backend/app/validators/user.py`, `backend/docs/users-api.md` e testes de
  autenticação, validação e API em `backend/tests/`.
- Frontend: `frontend/src/features/users/` e testes em `frontend/tests/` para
  listagem, cadastro, edição, perfis e contratos da API.
- Os arquivos de teste registram cobertura; este histórico não afirma uma
  execução de testes específica para esta versão.

### Commits correspondentes

- `7d033c9` — conclui usuários, perfis e associação multiperfil na 0.0.11.
- Correções posteriores do fluxo de Usuários: `eb6f234` (feedback de falha ao
  alterar status) e `3ea276d` (status na edição conforme permissões).

## Versão 0.0.12

### Status

CONCLUÍDA

### Objetivo

Aplicar permissões por módulo e ação no backend e derivar acesso e navegação
das permissões efetivas do usuário.

### Principais alterações

- Catálogo persistido de permissões, perfis configuráveis e permissões
  efetivas resolvidas a partir dos perfis ativos.
- Proteção de endpoints de Pacientes, Usuários e Perfis, com distinção entre
  não autenticado e sem permissão.
- Navegação e destinos frontend filtrados por permissão.
- Correções de autorização no cadastro de Perfil e no Dashboard.

### Evidências e cobertura de testes

- Backend: migration `backend/migrations/versions/2c8e91b4a6d0_add_permissions.py`,
  `backend/app/permission_security.py`, rotas dos módulos e documentação em
  `backend/docs/permissions-0.0.12.md`.
- Cobertura backend em `test_permissions.py`, `test_permission_resolver.py`,
  `test_profiles_api.py`, `test_users_api.py` e `test_patients_api.py`.
- Cobertura frontend em `auth-state.test.mjs`, `profile-permissions.test.mjs`,
  `users.test.mjs` e `dashboard-permissions.test.mjs`.
- Este registro não afirma uma execução de testes específica para esta versão.

### Commits correspondentes

- `8a9c345` — adiciona sistema de permissões e autorização.
- `8357b68` — respeita permissão independente no cadastro de Perfil.
- `aa23aa2` — correção da 0.0.12 para respeitar `patients.view` no Dashboard.

## Versão 0.0.13

### Status

CONCLUÍDA

### Objetivo

Cadastrar e consultar profissionais com identificador único, contato, status e
vínculo opcional com usuário, usando as permissões introduzidas na 0.0.12.

### Principais alterações

- Modelo, validadores e API REST de profissionais com consulta paginada no
  servidor, pesquisa por nome, registro e telefone, CRUD e alteração de status.
- Identificador `registration_number` textual único e vínculo 1:1 opcional com
  usuário ativo.
- Migration `a7b8c9d0e1f2_add_professionals.py` com a tabela `professionals` e as
  permissões `professionals.view`, `professionals.create`, `professionals.update`
  e `professionals.change_status`.
- Módulo frontend com consulta, cadastro, edição, paginação, pesquisa, diálogo de
  confirmação para mudança de status e catálogo de usuários vinculáveis.
- Menu e destinos derivados das novas permissões, sem rotas acessíveis sem a
  autorização correspondente.

### Evidências e cobertura de testes

- Backend: `test_professional_validation.py` e `test_professionals_api.py`, além
  da atualização dos testes de permissões, perfis e da cadeia de migrações.
- Frontend: `professionals.test.mjs`, com contratos de API, validação, permissões,
  navegação e renderização, além da atualização de `users.test.mjs`.
- Execução final: backend `923 passed`; frontend `125/125`; `npm run lint`,
  `npm run build` e detector Impeccable sem achados.

### Commits correspondentes

- `5113199` — implementa profissionais no backend, permissões, migration e API.
- `5d98e93` — implementa a gestão de profissionais no frontend.

## Correções posteriores à 0.0.13

### Status

CONCLUÍDAS

### Abrangência

- Auditoria de todas as mensagens visíveis ao usuário no backend e no frontend,
  com correção de textos que prometiam comportamento inexistente, ocultavam a
  duração real do bloqueio de login ou atribuíam a entidade errada a falhas de
  gravação.
- Correção do diálogo “Descartar alterações não salvas?” após salvar pacientes e
  colaboradores, e preservação da mensagem de sucesso do cadastro de usuário
  durante a troca de rota.
- Confirmação visível de cadastro e atualização para pacientes e profissionais,
  com limpeza da mensagem ao abrir um novo formulário. Usuários e perfis já
  seguiam esse padrão.
- Confirmações de operação centralizadas em um aviso único, centralizado e
  discreto, com ícone semântico, título, mensagem, botão de fechar e remoção
  automática após 5 segundos. Sucesso e erro usam o mesmo padrão, enquanto
  mensagens de validação por campo permanecem inline.
- Correção da consulta automática de CEP ao editar um paciente: o CEP já salvo
  volta a preencher os campos de endereço pendentes quando a integração está
  ativa, sem sobrescrever logradouro, cidade ou UF já preenchidos.
- Atualização do endereço ao trocar o CEP no cadastro ou na edição: valores
  ajustados manualmente deixam de bloquear o preenchimento quando um novo CEP é
  escolhido, enquanto o mesmo CEP continua preservando esses ajustes.
- Ajuste das cores do aviso de alterações não salvas: “Sair sem salvar” mantém
  fundo vermelho e “Continuar editando” passa a usar a ação verde, inclusive na
  skin “Bandeja de vidro”, onde o botão de sair aparecia verde.
- Botão **Cancelar** dos formulários com alterações pendentes passou a abrir o
  mesmo aviso, em vez de descartar diretamente. “Continuar editando” mantém o
  formulário e “Sair sem salvar” libera a guarda antes de voltar.
- Links folha do menu, inclusive **Início**, passaram a acionar a guarda de
  alterações diretamente no clique, sem depender apenas do interceptador global.
- No desktop clássico, cabeçalho e menu passaram a rolar como uma única faixa
  fixa no topo, permanecendo visíveis durante a rolagem da página. A Bandeja de
  vidro e o layout mobile mantêm seus trilhos próprios.
- Estabilização do formulário de endereço: a mensagem do CEP passou a ocupar uma
  linha própria, com altura reservada, mantendo todos os inputs alinhados antes
  e depois da consulta.
- Ajuste de permissão no cadastro de profissionais e passe final de foco, status
  e limpeza visual sem alterar o sistema visual existente.

### Evidências e cobertura de testes

- Backend: suíte completa com `924 passed`, incluindo novos casos para mensagem
  de bloqueio por tentativas de login, usuário com nome longo e conflito de
  integridade ao salvar perfil.
- Frontend: `146/146` testes, `npm run lint`, `npm run build` e detector
  Impeccable sem achados.
- Bateria final executada em 2026-11-20: backend `924 passed`, frontend
  `146/146`, `pip check` sem dependências quebradas e `npm audit --omit=dev`
  com `0` vulnerabilidades. Nenhuma falha de segurança pendente foi detectada
  pelas verificações disponíveis.
- Validação em navegador real dos fluxos de cadastro de paciente e colaborador:
  navegação para a consulta, ausência de diálogo de alterações não salvas e
  mensagem de sucesso exibida e limpa em um novo cadastro.
- Validação do aviso centralizado em Chromium: mensagem de sucesso e erro,
  botão de fechar, remoção automática após 5 segundos, centralização no desktop
  e no mobile, temas claro e escuro e skin “Bandeja de vidro”.
- Validação da edição de paciente em Chromium com integração ativa: o CEP salvo
  dispara a consulta, preenche endereço/cidade/UF ausentes e preserva valores já
  gravados; a troca do CEP continua consultando a API normalmente. A posição dos
  campos não mudou antes/depois da resposta no desktop e no mobile, inclusive no
  tema escuro com a skin “Bandeja de vidro”.
- Validação da troca de CEP em Chromium: com ajuste manual prévio no cadastro e
  com endereço salvo na edição, o segundo CEP consultou a API e substituiu
  logradouro, cidade e UF; a mesma posição dos campos foi mantida no desktop e no
  mobile, inclusive no tema escuro com a skin “Bandeja de vidro”.
- Validação das cores do aviso de alterações em Chromium: contraste mínimo de
  4,9:1 para os dois botões em repouso e no hover, nos temas claro e escuro, com
  e sem a skin “Bandeja de vidro”.
- Validação do cancelamento em Chromium: com um campo alterado, o botão Cancelar
  abriu o aviso; “Continuar editando” manteve o formulário e “Sair sem salvar”
  voltou para a consulta sem deixar a guarda ativa.
- Validação do link **Início** em Chromium: com alterações pendentes, o clique
  abriu o aviso e “Sair sem salvar” levou ao painel inicial; sem alterações, a
  navegação ocorreu sem aviso. Conferido no menu desktop e no menu do celular.
- Validação da faixa fixa em Chromium: no Clássico desktop, cabeçalho e menu
  permaneceram em `top: 0` após rolagem de 700 px, em 1440 px e em largura
  intermediária, nos temas claro e escuro; o submenu continuou acessível. No
  Clássico mobile a faixa continuou na rolagem, e na Bandeja de vidro os trilhos
  fixos existentes não foram alterados.
- `PRODUCT.md`, `DESIGN.md` e sidecars não foram alterados; nenhum commit foi
  enviado ao remoto.

### Commits correspondentes

- `41f639a` — exige `professionals.view` no cadastro de profissionais.
- `95e0c55` — ajusta foco, status e limpeza visual em profissionais.
- `42cf9c1` — corrige mensagens de resposta da API.
- `a30d70d` — limpa a guarda de alterações e preserva a mensagem após salvar.
- `146c305` — corrige mensagens enganosas de estado e status no frontend.
- `21206a2` — centraliza confirmações de sucesso e erro em toast.
- `5ca1abf` — atualiza os testes para o contrato do toast.
- `31917b3` — registra os avisos centralizados no histórico.
- `e2a82cb` — completa o endereço a partir do CEP salvo na edição de paciente.
- `aa5ca98` — cobre a consulta de CEP no formulário de edição.
- `1afc0e9` — mantém os campos de endereço alinhados durante a consulta de CEP.
- `9d2be9a` — protege o alinhamento do status de CEP nos testes.
- `f138fdf` — atualiza o endereço quando o CEP é trocado.
- `b38c81b` — cobre a troca de CEP e a preservação no mesmo CEP.
- `7108ec0` — define vermelho para sair sem salvar e verde para continuar editando.
- `1cf0b5d` — protege as cores do aviso de alterações nos testes.
- `11014d6` — abre o aviso ao cancelar formulários com alterações pendentes.
- `d7904a3` — cobre a confirmação no cancelamento.
- `526a387` — protege a navegação para o início nos links do menu.
- `445217b` — cobre a guarda explícita nos links folha do menu.
- `65acddc` — registra a guarda na navegação para o início.
- `8a865a8` — mantém header e menu fixos no desktop clássico.
- `cb317f4` — cobre a faixa fixa do desktop clássico.

## Versão 0.0.14

### Status

CONCLUÍDA

### Objetivo

Estruturar o perfil profissional por profissão e especialidade, com registro por
qualificação, catálogos de referência offline e base para agenda e relatórios.

### Principais alterações

- Migration `c2d3e4f5a6b7_add_professional_profiles.py` com profissões iniciais,
  conselhos, catálogos CID-10 (DATASUS) e SIGTAP, configurações do sistema e 12
  novas permissões (o catálogo passou de 21 para 33 códigos). O campo legado
  `registration_number` de profissionais passou a ser opcional e deixou de
  satisfazer a exigência de registro; `profession_id` foi adicionado.
- Modelos `Profession`, `RegistrationBody`, `Specialty`,
  `ProfessionalQualification`, `ReferenceCatalog`, `ReferenceCatalogItem` e
  `SystemSettings`. A especialidade pertence à profissão, e o registro pertence
  à qualificação profissional↔especialidade.
- Unicidade de especialidade por profissão e de qualificação por
  profissional+especialidade, com checagem adicional de duplicidade de
  conselho+número na API.
- API de profissionais reescrita para profissão, exigência de registro e
  qualificações inline. Rotas adicionadas para profissões, conselhos,
  especialidades, especialidades atribuíveis, verificação de qualificação,
  catálogos de referência e configurações do sistema.
- Verificação manual restrita a `registrations.verify`, com estados
  `not_required`, `not_informed`, `pending`, `format_ok`, `manually_verified`,
  `divergent` e `inactive`. `not_required` e `format_ok` são atribuídos
  automaticamente e nunca afirmam validade externa; `manually_verified` exige
  `evidence_note` e registra `verified_by_user_id` e `verified_at`.
- Serviço de catálogos com origem local ou JSON inline, `dry_run` por padrão,
  mesclagem `add_missing` e relatório de adições, divergências e entradas
  inválidas, sem sobrescrever itens existentes. Snapshots locais em
  `backend/storage/reference_catalogs/` usam slug portável, idade configurável
  e `sha256`, dispensando Webservice pago do CFM.
- Frontend com catálogo de permissões e clientes de API, formulário de
  profissional com profissão, qualificações e conferência manual, além das
  páginas de especialidades, profissões e catálogos de referência. As
  configurações do sistema são editadas dentro de **Profissões e registros**
  (`#/configuracoes/profissoes`), acessível com `professions.view` ou
  `system_settings.view`; não há rota separada para `system_settings.*`.
- Cadeia de migrações validada manualmente em
  `flask db upgrade → flask db downgrade a7b8c9d0e1f2 → flask db upgrade`, com
  dados semeados, normalização de registros legados nulos/duplicados e sem
  erros. A migration também é resumível após DDL parcial no MySQL: tabelas e
  índices são criados apenas se ausentes e o `UNIQUE` legado é removido uma
  única vez, mesmo quando refletido como índice e como constraint. O teste
  `test_professional_profiles_migration.py` reproduz o ciclo.

### Evidências e cobertura de testes

- Backend: `.venv/bin/python -m pytest -q` → `959 passed` após a revisão final,
  incluindo testes de validação, API, permissões, perfis, snapshots e cadeia de
  migrações.
- Frontend: `node --test tests/*.test.mjs` → `151/151`; `npm run lint` e
  `npm run build` sem falhas; detector Impeccable sem achados.
- Catálogos: simulação e aplicação exercitadas com origem local e inline,
  preservando itens existentes e reportando divergências sem gravação indevida.
- `PRODUCT.md`, `DESIGN.md` e sidecars não foram alterados; nenhum commit foi
  enviado ao remoto.

### Commits correspondentes

- `3cf718c` — fundação do perfil profissional, catálogos e registro.
- `bbe7c8e` — API de perfis profissionais, especialidades e catálogos.
- `10af2d7` — permissões e serviços do perfil profissional no frontend.
- `1261b39` — perfil profissional com qualificações e registro no frontend.
- `9519abb` — administração de especialidades e catálogos no frontend.
- `547331f` — registra a versão 0.0.14 como concluída.

## Revisão final da 0.0.14

### Status

CONCLUÍDA

### Abrangência

- Revisão de backend, frontend e documentação com correções separadas por tema.
- Backend: verificação manual fora do payload de profissional, exigência de
  registro por qualificação, flags de configuração aplicadas, duplicidade,
  primary e inativas, troca de profissão, `clear()` substituído por atualização
  em tabela, ordem de CSRF após autenticação, snapshots locais portáveis e
  `downgrade()` endurecido. A conferência manual é invalidada quando
  conselho, número, UF ou datas do registro mudam; `active: null` e
  `fetched_at` futuro são rejeitados; o fallback de configurações sem linha
  gravada não quebra o GET; a resposta da verificação devolve `verified_at` e
  `evidence_note` para o formulário não inventar valores.
- Frontend: erro de registro ancorado em `qualifications`, validação de datas
  calendarísticas e ordem de emissão/validade, reindexação de erros após
  remoção de linha, limpeza de erros no retry, conferência sem formulário
  aninhado, tokens CSS existentes, tabelas com rolagem acessível e erros inline
  nas telas administrativas. O estado de erro é limpo também no sucesso do
  retry e ao editar configurações, e o botão de retry é desabilitado durante
  o carregamento.
- Permissões: a página de profissões aceita `professions.view` ou
  `system_settings.view`, mantendo as demais rotas derivadas de suas próprias
  permissões.

### Evidências e cobertura de testes

- Backend: suíte completa com `959 passed` e ciclo
  `upgrade → downgrade a7b8c9d0e1f2 → upgrade` reexecutados após os ajustes,
  inclusive no MySQL com DDL não transacional.
- Frontend: `node --test tests/*.test.mjs` → `151/151`, `npm run lint`,
  `npm run build` e detector Impeccable sem achados após os ajustes.
- `PRODUCT.md`, `DESIGN.md` e sidecars mantidos sem alteração; nenhum commit
  enviado ao remoto.

## Versão 0.0.15

### Status

CONCLUÍDA

### Objetivo

Registrar auditoria básica das ações sensíveis, com autoria, ação, entidade,
data/hora e resultado persistidos sem expor a manipulação dos eventos.

### Principais alterações

- Migration `e5f6a7b8c9d0_add_audit_events.py` cria `audit_events` com autor
  opcional, ação, tipo e identificador da entidade, resultado, detalhes e
  data/hora em UTC. A criação é idempotente e o downgrade remove a tabela na
  ordem correta no MySQL, sem deixar índice órfão da chave estrangeira.
- Modelo `AuditEvent` e serviço `app/audit.py` com o decorator `audit_action`,
  que resolve o usuário autenticado, observa o status da resposta e grava o
  evento em conexão própria. A auditoria não participa do commit ou rollback da
  operação de negócio, registra também falhas retornadas e exceções tratadas
  pelo Flask, e uma falha ao gravá-la nunca altera a resposta.
- 24 escritas sensíveis passaram a gerar eventos: usuários, perfis, pacientes,
  profissionais, profissões, especialidades, verificação manual de registro,
  catálogos de referência, configurações do sistema, integração de CEP,
  preferências de tema e alteração da própria senha.
- Os detalhes registram método, caminho, status e nomes de campos simples.
  A redação normaliza acento, caixa e pontuação, cobre aliases de segredos e
  valores de senhas, credenciais, tokens, CPF e evidência de verificação nunca
  entram no evento. Query string, headers e corpos não JSON não são registrados.
- Não há rota de leitura ou escrita para auditoria e nem novo código de
  permissão. A consulta administrativa e os filtros continuam previstos para
  0.0.21.

### Evidências e cobertura de testes

- Backend: `.venv/bin/python -m pytest -q` → `974 passed` após a revisão de
  segurança, incluindo os 15 testes de `tests/test_audit_events.py`.
- `tests/test_audit_events.py` cobre autoria, ação, entidade, data/hora e
  resultado; falha sem alteração de dados; identificador de entidade criada;
  ausência de segredos; usuário sem permissão; inexistência de API de auditoria;
  criação falha sem reaproveitar o id do autor; exceção tratada como 500;
  falha de gravação da auditoria (SQL e guard de banco) sem mudar a resposta;
  redação normalizada de chaves sensíveis; query string/headers ausentes;
  status de tuplas com cabeçalhos e redirecionamentos; e o ciclo
  `upgrade → downgrade → upgrade` da migration com índices e chave estrangeira.
- Ciclo manual no MySQL:
  `flask db current → downgrade c2d3e4f5a6b7 → upgrade → current`, terminando no
  head `e5f6a7b8c9d0`.
- Frontend sem alterações nesta versão: `node --test tests/*.test.mjs` →
  `151/151`; `npm run lint`, `npm run build` e detector Impeccable sem achados.
- `PRODUCT.md`, `DESIGN.md` e sidecars não foram alterados; nenhum commit foi
  enviado ao remoto.

### Commits correspondentes

- `8871ce5` — modelo e migration de eventos de auditoria.
- `bc4fa95` — registro das escritas sensíveis e testes de auditoria.
- `0e932c3` — revisão de segurança e confiabilidade do registro de eventos.

## Revisão de segurança da 0.0.15

### Status

CONCLUÍDA

### Abrangência

- O decorator `audit_action` passou a registrar falhas retornadas como tupla e
  exceções `HTTPException`/genéricas convertidas pelo Flask em 4xx/5xx, mantendo
  o identificador conhecido no momento da falha. A gravação usa transação
  própria e continua sem participar do commit ou rollback da operação de negócio.
- O identificador automático deixou de cair no id do autor quando uma criação
  falha; nesses casos o evento fica sem `entity_id`. O valor é limitado ao
  tamanho da coluna e há suporte explícito a `actor`, `global` e funções.
- A redação de nomes de campos normaliza acento, caixa e pontuação, amplia a
  lista de aliases sensíveis e aceita somente identificadores simples, com
  limite de quantidade. Nenhum valor de payload é gravado.
- Falhas ao gravar o evento — inclusive recusa do guard de banco de validação —
  são registradas em log e não transformam uma operação concluída em 500.
- O status considera somente 2xx como sucesso e aceita tuplas de dois ou três
  elementos, além de respostas `Response`.
- Modelo e migration passaram a declarar os mesmos índices, `ondelete="SET NULL"`
  na autoria e verificação de colunas ausentes em caso de DDL parcial. No MySQL,
  o índice da chave estrangeira não é duplicado.
- Os scripts de validação e o procedimento documentado passaram a exigir o head
  `e5f6a7b8c9d0` e a tabela `audit_events`, em vez das revisões antigas
  `a7b8c9d0e1f2`/`f3a4b5c6d7e8`.

### Evidências e cobertura de testes

- Backend: `.venv/bin/python -m pytest -q` → `974 passed`.
- Frontend sem alterações: `node --test tests/*.test.mjs` → `151/151`,
  `npm run lint` e `npm run build` sem falhas.
- Testes com datas relativas passaram a usar folga de sete dias, evitando
  falsas falhas quando a coleta e a execução atravessam a meia-noite.
- `git diff --check` sem achados. Nenhum commit foi enviado ao remoto.

## Importação de especialidades (pós-0.0.15)

### Status

CONCLUÍDA SEM AVANÇO DE VERSÃO

### Objetivo

Permitir a atualização manual e somente aditiva de especialidades a partir de
uma fonte pública oficial, sem Webservice pago do CFM e sem expor novas rotas de
auditoria.

### Principais alterações

- Migration `a1b2c3d4e5f6_add_specialty_catalog.py` sucede `e5f6a7b8c9d0`, cria
  o catálogo `Especialidades (CBO/RNDS)` e semeia 138 especialidades das sete
  profissões a partir do snapshot versionado. O downgrade remove apenas os dados
  introduzidos por essa revisão.
- `app/reference_catalog_remote.py` consulta a API configurada somente por HTTPS,
  com allowlist de hosts, resolução para IP público, proibição de
  redirecionamento, tempo limite e limite de tamanho da resposta.
- O refresh passou a aceitar `source="remote"` com `dry_run` habilitado por
  padrão. A simulação não grava nada; a aplicação grava o snapshot local e cria
  apenas especialidades ausentes, preservando divergências e registros manuais.
- Registros importados ficam identificáveis por `catalog_id` e `source_code`.
- Configurações `REFERENCE_CATALOG_ALLOWED_HOSTS`,
  `REFERENCE_CATALOG_TIMEOUT_SECONDS` e `REFERENCE_CATALOG_MAX_RESPONSE_BYTES`
  passaram a controlar o acesso remoto. Nenhuma permissão nova foi criada.
- Scripts e documentação do ambiente de validação passaram a exigir o head
  `a1b2c3d4e5f6`.

### Evidências e cobertura de testes

- Backend: `.venv/bin/python -m pytest -q` → `991 passed`.
- Frontend: `node --test tests/*.test.mjs` → `152/152`; `npm run lint`,
  `npm run build` e detector Impeccable sem achados.
- Testes cobrem seed e downgrade da migration, origem remota com simulação e
  aplicação, rejeição de URL insegura, SSRF por DNS privado, redirecionamento,
  normalização FHIR/CBO, conflitos, aditividade e contratos do frontend.
- `git diff --check` sem achados. Nenhum commit foi enviado ao remoto.

## Melhorias sem versão atribuída

- `339df5d` — moderniza o Login e atualiza a identidade para TCQ Clinic.
- `d1365a1` — melhora a navegação mobile do Menu.

Esses commits são anteriores às versões 0.0.14 e 0.0.15 e não recebem número
de versão neste histórico.
