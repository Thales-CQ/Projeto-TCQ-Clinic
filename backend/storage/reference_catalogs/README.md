# Snapshots locais dos catálogos de referência

Esta pasta contém os snapshots offline dos catálogos CID-10 (DATASUS), SIGTAP
(Ministério da Saúde) e Especialidades (CBO/RNDS). As amostras de CID-10 e
SIGTAP permitem exercitar a importação aditiva sem acesso à internet; o snapshot
de especialidades contém as 138 ocupações de saúde recortadas do CodeSystem
oficial (138 especialidades) e **não substitui o Webservice pago do CFM**.

## Especialidades (CBO/RNDS)

- Fonte oficial: `https://fhir.saude.gov.br/ria/CodeSystem-BRCBO.json`
- Arquivo: `especialidades-cbo-rnds.json`
- Recorte: 138 códigos CBO das sete profissões cadastradas, com filtro por faixa
  de código e nome da ocupação.
- Atualização: em **Configurações → Catálogos de referência**, selecione
  **API configurada (HTTPS)** e execute primeiro a simulação. A aplicação busca
  a URL, converte o JSON FHIR, mostra quantos registros seriam adicionados e só
  grava após confirmação.
- O snapshot é reescrito somente quando a atualização é aplicada. A simulação
  nunca altera o arquivo nem o banco.

## Formato dos arquivos

Cada arquivo é um objeto JSON com:

- `schema_version`: versão do formato (atualmente `1`);
- `source`: descrição da origem;
- `fetched_at`: data ISO 8601 em UTC;
- `records`: lista de objetos com a chave definida em `identity_key`;
- `sha256` (opcional): digest dos registros canônicos, usado para detectar
  alterações acidentais.

O nome do arquivo é derivado do nome do catálogo. Por exemplo,
`Especialidades (CBO/RNDS)` gera `especialidades-cbo-rnds.json`.

A origem `local` respeita `snapshot_max_age_days`, definido em Configurações do
sistema. Snapshots mais antigos são recusados até que o arquivo seja atualizado.
As origens `inline` e `remote` não dependem desses arquivos para a leitura. Somente
a aplicação da origem `remote` reescreve o snapshot local; a origem `inline` não
altera os arquivos versionados desta pasta.
