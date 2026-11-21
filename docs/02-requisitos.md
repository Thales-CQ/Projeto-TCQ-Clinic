# Requisitos

## Versão inicial

### Autenticação

- Login;
- Logout;
- Controle de sessão/autenticação;
- Proteção de rotas.

### Pacientes

- Cadastro;
- Consulta;
- Pesquisa;
- Visualização;
- Edição;
- Inativação.

## Funcionalidades implementadas — 0.0.14

- Perfil profissional com profissão, qualificações, especialidade, conselho,
  registro, UF, emissão e validade.
- Cadastro e inativação de especialidades por profissão.
- Conferência manual de registro com estados explícitos, evidência e autor.
- Catálogos offline de CID-10 e SIGTAP com atualização aditiva e simulação.
- Configurações de exigência de registro e validade de snapshot.

## Funcionalidades implementadas — 0.0.15

- Auditoria básica das escritas sensíveis, com autor, ação, entidade, data/hora
  e resultado persistidos.
- Eventos gravados no backend sem rotas de leitura ou alteração; a consulta
  administrativa com filtros permanece planejada para 0.0.21.

## Funcionalidades adicionadas após 0.0.15

- Importação de especialidades do CodeSystem oficial CBO/RNDS do Ministério da
  Saúde, com 138 ocupações das sete profissões cadastradas.
- Snapshot JSON local e atualização manual, primeiro em simulação e depois com
  aplicação somente aditiva: registros manuais nunca são sobrescritos.
- Origem remota restrita a HTTPS, hosts autorizados, endereços públicos, sem
  redirecionamentos, com tempo limite e limite de tamanho da resposta.
- Especialidades importadas identificadas por catálogo e código de origem;
  nenhuma consulta de auditoria ou Webservice pago do CFM foi introduzida.

## Funcionalidades futuras

- Funcionários;
- Procedimentos;
- Especialistas;
- Procedimentos realizados por cada especialista;
- Valores específicos por especialista;
- Convênios;
- Agenda;
- Atendimentos;
- Prontuários;
- Adendos;
- Relatórios;
- PDF;
- Consulta administrativa de auditoria;
- Financeiro;
- Backup;
- Instalador.

### Agenda frontend-only futura

- Calendário navegável iniciado no dia atual, com navegação para datas passadas
  e futuras;
- Visualizações diária e semanal;
- Lista de agendamentos.

Esta etapa futura cobre somente a interface. Fonte dos dados, API e operações
de agendamento permanecem dependências de etapas posteriores.
