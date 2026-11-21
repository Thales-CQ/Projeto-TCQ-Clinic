# Snapshots locais dos catálogos de referência

Esta pasta contém amostras offline dos catálogos CID-10 (DATASUS) e SIGTAP
(Ministério da Saúde). Elas permitem exercitar a importação aditiva sem acesso
à internet, mas **não substituem as bases oficiais completas**.

Para usar uma base oficial:

1. Baixe os dados de uma fonte pública e converta cada registro para um objeto
   JSON com a chave definida no catálogo (`code` para CID-10 e SIGTAP).
2. Salve o arquivo com o nome derivado do catálogo (por exemplo,
   `cid-10-datasus.json`).
3. Informe `schema_version`, `source`, `fetched_at` (ISO 8601) e `records`.
4. Opcionalmente calcule o `sha256` dos registros canônicos para detectar
   alterações acidentais no arquivo.

A importação via origem `local` respeita `snapshot_max_age_days`, definido em
Configurações do sistema. Snapshots mais antigos são recusados até que o
arquivo seja atualizado. A origem `inline` não depende destes arquivos.
