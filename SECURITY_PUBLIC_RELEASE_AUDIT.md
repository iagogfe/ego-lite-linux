# Public Release Security Audit

## Decision

🔴 NO-GO — DO NOT PUBLISH

O repositório já está público no GitHub. Portanto, esta decisão significa que o
estado auditado não deve ser tratado como aprovado para novos releases,
branches ou histórico público adicional até o achado HIGH remanescente ser
resolvido ou formalmente aceito pelo responsável pelo produto.

Não foi encontrado nenhum secret real na árvore atual, nos refs públicos,
nos heads de Pull Requests públicos, nem no histórico examinado. Os problemas
de autorização do host Linux foram corrigidos nesta árvore de trabalho e
revalidados. O bloqueio remanescente é o instalador macOS sem verificação
criptográfica do artefato baixado, além de itens de privacidade no histórico
público.

## Executive Summary

Auditoria executada em 2026-08-31, com foco em segurança, privacidade e
exposição pública. O escopo incluiu:

- working tree local, incluindo arquivos ignorados, dotfiles, builds e
  node_modules;
- todos os refs locais e públicos observáveis;
- quatro branches públicas, seis heads de Pull Requests públicos e nenhum tag;
- 282 commits alcançáveis no espelho público, 279 commits alcançáveis pelos
  refs locais e 57 commits dangling no banco de objetos local;
- histórico de arquivos removidos, renomeados e artefatos grandes;
- código TypeScript/JavaScript, shell scripts, manifests, workflows e assets;
- configurações e status de segurança do repositório público via GitHub API;
- execução local de Gitleaks, TruffleHog, npm audit, testes e validação de
  site skills.

Inventário técnico:

| Área | Resultado |
| --- | --- |
| Linguagens | TypeScript, JavaScript/MJS, shell, Markdown, YAML |
| Runtime | Node.js >= 22, ESM |
| Package manager | npm; dois package-lock.json independentes |
| Framework/runtime | harness CDP para Chromium, daemon Linux via Unix socket |
| Browser | Chromium/Chrome local, CDP em loopback |
| CI/CD | GitHub Actions |
| Infraestrutura declarativa | Não há Dockerfile, Compose, Terraform, Kubernetes ou Helm |
| Banco de dados | Não há banco, dump, SQL, SQLite, Redis ou MongoDB |
| Cloud credentials | Nenhuma encontrada; não há AWS/GCP/Azure configurados no código |
| Autenticação | O produto reutiliza o perfil/logins do usuário no navegador; não há servidor de autenticação próprio |
| Integrações | GitHub, npm registry, CDN pública do ego lite e learnings de sites |
| Licença | MIT |

O GitHub confirmou o repositório iagogfe/ego-lite-linux como PUBLIC, com main
como branch padrão. Nenhuma alteração de visibilidade, push, force-push ou
reescrita de histórico foi feita nesta auditoria.

## Critical Findings

Nenhum achado CRITICAL confirmado.

Em particular, não foram encontrados private keys, credenciais cloud, PATs,
API keys, senhas reais, tokens de produção, dumps ou dados reais de clientes.

## High Findings

### SEC-H-001 — Raw CDP permite contornar o estado de controle do usuário

Classificação: HIGH — integridade da sessão/browser.

Status: RESOLVIDO na árvore de trabalho atual; ainda não enviado ao GitHub.

Antes da correção, package/ego-linux-host/src/ego-runtime.ts classificava todo
método Target.* ou Browser.* como browser-level e deixava qualquer um passar
durante user ou agentDelegatedToUser. Isso permitia métodos destrutivos como
Target.closeTarget, Target.createTarget e Browser.close.

A correção em package/ego-linux-host/src/ego-runtime.ts:19-23 usa uma allowlist
explícita, com apenas Browser.getVersion como exceção read-only sem posse do
agente. O bloqueio agora ocorre para qualquer outro método sem ownership
agent, inclusive Target.* e Browser.* mutáveis. Os testes em
package/ego-linux-host/src/ego-runtime.test.ts:375-418 cobrem a exceção e
Target.getTargets, Target.activateTarget, Target.createTarget,
Target.closeTarget, Browser.setDownloadBehavior e Browser.close.

O impacto continua sendo local: requer processo capaz de usar o socket do
host. Raw CDP segue deliberadamente poderoso quando a posse é agent, conforme
o threat model documentado em SECURITY.md.

### SEC-H-002 — Operações de Task Space não aplicam ownership uniformemente

Classificação: HIGH — isolamento e autorização local.

Status: RESOLVIDO na árvore de trabalho atual; ainda não enviado ao GitHub.

A guarda central `SpaceManager.requireAgentControl()` agora exige
ownership === agent antes de operações de abas e destruição. Em
package/ego-linux-host/src/ego-runtime.ts:285-307, listTabs deixa de devolver
metadados de espaços user/delegated e createTab não cria targets nesses
estados. closeTaskSpace também falha antes de limpar ou fechar qualquer target;
SpaceManager.closeSelected() mantém a mesma proteção como defesa adicional.

Os testes em package/ego-linux-host/src/ego-runtime.test.ts:420-463 cobrem
user e agentDelegatedToUser e confirmam que não há criação, fechamento ou
remoção da Task Space. O comportamento de agent-owned continua coberto pelos
testes existentes; sem seleção, createTab/closeTaskSpace retornam
EGO_TASK_SPACE_NOT_SELECTED e listTabs mantém a resposta vazia usada no
startup do daemon.

O impacto original exigia processo local capaz de usar o socket. A fronteira
contra processo hostil do mesmo usuário continua sendo o threat model do
produto; a correção garante o contrato operacional de handoff entre as APIs.

### SEC-H-003 — Instalador macOS baixa DMG sem autenticação criptográfica

Classificação: HIGH — supply chain.

skills/ego-browser/scripts/install.sh:147-166 baixa um DMG por HTTPS a partir
de uma URL fixa, mas não valida checksum assinado, assinatura Apple,
notarização ou outro mecanismo de autenticidade antes da instalação. Em
seguida, o script remove recursivamente o atributo de quarentena em
skills/ego-browser/scripts/install.sh:185-188 e novamente em
skills/ego-browser/scripts/install.sh:227.

Não há evidência de que o artefato atual esteja comprometido. O risco é que
um CDN, release ou caminho de distribuição comprometido entregue código
executável; a remoção de quarentena reduz uma defesa do macOS e a instalação
pode usar privilégios elevados em /Applications.

Correção exigida: verificar assinatura/notarização com codesign e spctl,
validar um manifesto de hashes assinado ou usar um mecanismo de release
autenticado e evitar remover Gatekeeper sem uma justificativa técnica
verificada.

## Medium Findings

### SEC-M-001 — Caminho absoluto local preservado no histórico público

Classificação: MEDIUM / REVIEW — privacidade e metadados.

Dezessete versões históricas de
docs/superpowers/specs/2026-07-23-ego-linux-host-design.md continham um
caminho local no formato /home/<username>/projeto/ego-lite. A versão atual não
contém o caminho, mas os commits antigos continuam alcançáveis por refs
públicos.

Nenhum username foi reproduzido neste relatório. O achado não é credencial,
mas revela estrutura local e contexto de desenvolvimento desnecessário para
um repositório público.

### SEC-M-002 — Artefatos de processo interno permanecem no histórico de PR

Classificação: MEDIUM / REVIEW.

Dois relatórios foram removidos pelo commit 4d5df842:

- .superpowers/sdd/2026-08-15-reload-applies-config-plan/task-1-report.md;
- .superpowers/sdd/2026-08-15-reload-applies-config-plan/task-3-report.md.

Eles continuam acessíveis em ancestrais do head da Pull Request pública #1.
A revisão contextual e os scans não encontraram secrets, URLs internas,
credenciais ou dados pessoais nesses arquivos. Mesmo assim, são artefatos de
processo que podem não ter valor para consumidores open source.

Também estão rastreados atualmente quatro planos/especificações em
docs/superpowers/. Eles não contêm dados críticos, mas devem passar por uma
decisão humana de produto: documentação de engenharia pública ou material
interno a remover.

### SEC-M-003 — Cobertura incompleta do .gitignore para arquivos sensíveis

Classificação: MEDIUM — prevenção.

O .gitignore cobre .env, configurações locais, builds, node_modules, logs,
caches, IDE e arquivos temporários. Entretanto, não possui padrões explícitos
para:

*.pem, *.key, *.p12, *.pfx, *.crt, *.cer, id_rsa, id_ed25519, *.tfstate,
*.tfvars, *.sql, *.sqlite, *.db, *.dump, *.har, *.bak, *.backup, *.orig,
*.old, kubeconfig e .docker/config.json.

Nenhum arquivo desse tipo foi encontrado na árvore atual ou nos refs
publicáveis. Adicionar padrões não remove conteúdo já commitado; qualquer
ocorrência histórica exige tratamento separado.

### SEC-M-004 — Permissões do socket e do perfil dependem de caminhos novos

Classificação: MEDIUM — hardening local/multiusuário.

O daemon cria diretórios novos com modo 0700 em
package/ego-linux-host/src/host-daemon.ts:117-127 e
package/ego-linux-host/src/host-daemon.ts:482-489. Isso não corrige o modo de
um diretório já existente. EGO_HOST_SOCK, EGO_DATA_DIR e EGO_USER_DATA_DIR
permitem caminhos customizados, o socket não tem autenticação própria e o
perfil contém cookies/logins reais.

Além disso, reload aceita configuração enviada pelo cliente
(package/ego-linux-host/src/host-daemon.ts:411-426) e pode iniciar um
executável configurado por chromePath. spawn() não usa shell, e o threat model
restringe o uso ao mesmo usuário, portanto o risco padrão é local e não uma
elevação de privilégio. Ainda assim, o daemon deveria rejeitar caminhos
públicos, reforçar modos e validar o schema de configuração.

### SEC-M-005 — NDJSON sem limite de tamanho de linha

Classificação: MEDIUM/LOW — disponibilidade local.

LineBuffer concatena dados indefinidamente até encontrar newline
(package/ego-linux-host/src/rpc.ts:89-103). Um cliente local pode enviar uma
linha enorme sem terminador e consumir memória do daemon. Definir um limite,
destruir o socket e registrar erro quando excedido reduz o risco.

## Low Findings

- A proteção da main exige checks, mas exige zero aprovações, usa strict=false e
  não exige histórico linear. Branches de feature não têm a mesma proteção.
  Isso é hardening de governança, não um vazamento.
- delete_branch_on_merge está desabilitado. Habilitar reduz refs antigas
  esquecidas, sem substituir a limpeza histórica.
- O workflow release.yml declara contents: write no nível global. O gatilho é
  tag ou workflow_dispatch de mantenedor e não há exposição de segredo
  observada; ainda assim, permissionar somente o job e usar uma environment
  protegida reduz blast radius.
- O workflow de Gitleaks monta o workspace sem :ro. O scanner está pinado e não
  tem token, mas um mount read-only é um hardening simples.
- O setup padrão do CodeQL na API está not-configured. Há workflow CodeQL no
  repositório, mas a geração e triagem dos alertas devem ser verificadas na
  aba Security.
- Os assets atuais são sintéticos e não mostram dados pessoais. PNGs de logo e
  banner carregam metadado de criação do Figma; confirmar autoria/licença do
  benchmark e dos logos antes de distribuir cópias fora do projeto.
- O Semgrep local instalado não oferece modo offline e --config auto informa
  que faz login/download de regras no Registry. Não foi executado contra código
  via serviço externo, em conformidade com esta auditoria; o workflow foi
  revisado separadamente.

## Secret Scanning Results

Todos os resultados foram tratados como não confiáveis até revisão contextual.
Nenhum secret completo foi impresso no terminal ou neste relatório.

### Gitleaks

- Versão usada: v8.30.1, imagem Docker pinada por digest.
- Scan Git histórico dos refs locais, com --all --full-history --redact:
  181 commits reportados pelo Gitleaks, aproximadamente 2,44 MB, 0 leaks.
- Scan directory da árvore atual com redaction: 0 leaks.
- Scan separado dos diretórios de build: 0 leaks.
- Scan de espelho local do GitHub com branches e heads de PR públicos:
  184 commits reportados pelo Gitleaks, aproximadamente 2,44 MB, 0 leaks.
- Scan de uma cópia temporária com refs para os 57 commits dangling:
  185 commits reportados, aproximadamente 2,47 MB, 0 leaks.

O número de commits exibido pela ferramenta é a métrica interna do Gitleaks;
os refs e contagens de commits do Git foram conferidos separadamente.

### TruffleHog

- Versão usada: 3.97.1, imagem Docker pinada por digest.
- Scan Git local, sem verificação externa: verified=0, unknown=0,
  unverified=0.
- Scan Git do espelho público, sem verificação externa: verified=0, unknown=0,
  unverified=0.
- Scan de todos os arquivos atuais, incluindo ignorados: cerca de 170,5 MB,
  verified=0, unknown=0.
- Foram emitidas 12 detecções URI como unverified, todas em arquivos padrão de
  @types/node dentro de node_modules ignorado. A revisão contextual confirmou
  falsos positivos, sem credencial.
- Scan dos refs dangling em cópia temporária: verified=0, unknown=0,
  unverified=0.

A verificação online de candidatos foi desabilitada para não enviar possíveis
secrets a APIs externas. Portanto, nenhum resultado foi descartado por ser
unknown; não houve unknown.

Busca manual independente:

- nenhum AWS Access Key/Secret Key;
- nenhum GitHub/GitLab PAT;
- nenhuma chave OpenAI/Anthropic, Stripe, Slack, Discord ou Telegram;
- nenhum JWT, OAuth secret, webhook autenticado ou URL user:password@host;
- nenhum PostgreSQL, MySQL, MongoDB ou Redis URL com senha;
- nenhum PEM de chave privada, certificado privado, kubeconfig ou service
  account;
- nenhum token nos arquivos de exemplo.

Os hits de palavras como secret, token e credential foram documentação, guards,
comentários e fixtures fictícias. A fixture
package/ego-browser/test/fixtures/damai-rush/fixture-routes.mjs usa valores
mascarados e não dados reais.

## Git History Analysis

### Estado dos refs e do working tree

- git status --short --branch: main...origin/main.
- A branch main local coincide com origin/main em 4b02194.
- Branch local sem upstream: docs/changelog-tab-management, em dbad95c; seu
  upstream foi removido.
- Branches remotas: main, feat/ego-linux-host, feat/linux-host e
  feat/reload-applies-config.
- O espelho público possui seis heads de Pull Requests (#1 a #6). A #1 está
  fechada sem merge, mas seu head continua público; as demais aparecem como
  merged.
- Não há tags.
- Não há .gitmodules nem submodules.
- Git LFS não está instalado neste ambiente; nenhum arquivo rastreado indica
  uso de LFS.
- Há 279 commits alcançáveis pelos refs locais, 282 no espelho público e 57
  commits dangling apenas no banco de objetos local. Os dangling foram
  escaneados manualmente e por scanners numa cópia temporária; não são refs
  publicáveis no estado atual.

Foram usados git rev-list --objects --all, buscas em todos os blobs, metadata
de commits, diffs históricos redacted e análise dos refs de branches e PRs.
Não houve reescrita nem criação de refs no repositório auditado.

### Autores nos commits alcançáveis pelos refs públicos

Os e-mails abaixo são metadados de autoria, não secrets. Eles serão expostos
por um repositório público; os endereços pessoais e o hostname local exigem
decisão do mantenedor.

| Commits | Autor e e-mail |
| ---: | --- |
| 102 | Tachikoma <section9lab@gmail.com> |
| 72 | 0x0 <0x0xiani@gmail.com> |
| 41 | iagogfe <82007235+iagogfe@users.noreply.github.com> |
| 30 | WUXM5 <77671587+WUXM5@users.noreply.github.com> |
| 9 | Archer <qddegtya@gmail.com> |
| 8 | Aute <aute7527@gmail.com> |
| 6 | Brax <84236270+braxtonROSE4@users.noreply.github.com> |
| 6 | braxtonROSE <948930461@qq.com> |
| 5 | Iago Gonçalves <82007235+iagogfe@users.noreply.github.com> |
| 2 | Aute <aute@Aute-Mac-mini-2.local> |
| 1 | aute <aute7527@gmail.com> |

Committers observados: 0x0 <0x0xiani@gmail.com> (72), Tachikoma
<section9lab@gmail.com> (42), iagogfe
<82007235+iagogfe@users.noreply.github.com> (41), GitHub <noreply@github.com>
(111), braxtonROSE <948930461@qq.com> (6), Aute <aute7527@gmail.com> (8) e
Aute <aute@Aute-Mac-mini-2.local> (2).

Os 57 dangling commits também contêm entradas de reflog/WIP locais. Elas não
estão ligadas a branch, tag ou ref remoto publicável; devem ser expiradas local
e manualmente se o ambiente for entregue a terceiros.

### Histórico de arquivos e mensagens

- Não foram encontrados .env, chaves, certificados privados, estados Terraform,
  dumps, bancos, HARs, backups, kubeconfigs ou secrets deletados.
- Os workflows históricos de publicação referenciavam variáveis de secret do
  GitHub, mas não continham valores. O workflow antigo de SkillHub também
  continha endpoint e checksum públicos; isso não é uma credencial encontrada.
- Mensagens sinalizadas (production, private, internal e similares) foram
  revisadas e são subjects de engenharia/documentação, como a remoção dos
  relatórios internos e a correção do host.
- Assets históricos public/demo.gif e public/benchmark.png eram imagens
  sintéticas de demonstração/benchmark. Foram removidos em commits antigos; a
  inspeção visual não encontrou dados de usuário, screenshots de produção ou
  informações internas.

Como o repositório já está público, uma futura limpeza de histórico não
garante remoção de cópias em forks, caches ou refs de Pull Requests.

## Sensitive Files Analysis

### Árvore atual

Não foram encontrados arquivos com nomes sensíveis nas categorias solicitadas:
.env*, chaves/certificados, credentials/secrets JSON, kubeconfig, Terraform
state/vars, SQL/SQLite/DB/dump, logs/HARs ou backups.

Também não há arquivos untracked não ignorados no início da auditoria.
package/*/node_modules e package/*/dist são ignorados; foram incluídos no scan
de filesystem e não produziram credenciais.

### Dotfiles, symlinks e metadados

Symlinks rastreados:

- .claude/skills/ego-browser -> ../../skills/ego-browser;
- .codex/skills/ego-browser -> ../../skills/ego-browser.

São links relativos para conteúdo do próprio repositório e não revelam caminhos
locais. Os symlinks de node_modules/.bin são ignorados.

Os PNGs atuais são logos/banner/benchmark; não carregam EXIF de localização ou
identidade. O metadado de criação indica Figma e a data do projeto, sem path
de máquina.

## Personal / Internal Information

| Classificação | Ocorrência | Avaliação |
| --- | --- | --- |
| PUBLIC-SAFE | Links e atribuição a citrolabs/ego-lite, GitHub público, npm registry e CDN pública | Contexto intencional; o upstream foi confirmado como público |
| PUBLIC-SAFE | contact@citrolabs.ai e links de projeto | Contato público de autoria |
| PUBLIC-SAFE | example.com e e-mails example.com em fixtures | Dados reservados para exemplos/testes |
| PUBLIC-SAFE | 127.0.0.1, localhost e portas de CDP | Endpoints locais esperados, sem IP privado de rede |
| REVIEW | E-mails pessoais dos autores e Aute-Mac-mini-2.local | Metadados públicos ou históricos que o mantenedor pode querer anonimizar |
| REVIEW | Caminho histórico /home/<username>/... | Metadado local desnecessário, sem credencial |
| REVIEW | Planos/specs docs/superpowers e relatórios históricos removidos | Processo interno potencial, sem secret detectado |
| REVIEW | Benchmark com tarefas de X, LinkedIn, Redfin e Expedia, custos e modelo | Parece material público/sintético; confirmar licença, autorização e origem dos números |
| SENSITIVE | Nenhum dado real confirmado | O código tem capacidade sensível, mas não contém os dados do perfil do usuário |
| CRITICAL | Nenhum | Nenhuma credencial, chave ou dado crítico encontrado |

## Infrastructure Exposure

- O host Linux expõe um Unix socket, não um servidor TCP de aplicação.
- O Chrome é configurado com CDP em 127.0.0.1, não 0.0.0.0.
- Não foram encontrados IPs RFC1918, domínios internos, VPNs, bastions,
  namespaces, clusters, buckets, ARNs, account IDs ou project IDs.
- O perfil compartilhado pode carregar cookies/logins reais. Isso é uma
  capacidade central do produto e está documentado em SECURITY.md; não deve ser
  confundido com dado presente no repositório.
- Não existem Docker, Kubernetes, Helm, Terraform, cloud-init ou secrets
  Kubernetes para inspecionar.
- O fluxo histórico de SkillHub está removido da árvore atual. O endpoint
  público presente no histórico não foi classificado como interno, mas é
  integração obsoleta que deve permanecer fora de novos releases.

## CI/CD Security

Pontos positivos verificados:

- Actions de terceiros atuais estão pinadas por SHA completo, sem referências
  a @main, @master ou tags mutáveis nos workflows atuais.
- Não há pull_request_target, runner self-hosted ou permissions write-all.
- CI, qualidade e segurança usam contents: read por padrão.
- O release é o único workflow com contents: write, acionado por tag ou
  dispatch manual.
- Checkout usa persist-credentials: false.
- O workflow de secrets usa fetch-depth: 0 e Gitleaks redacted.
- O workflow de segurança inclui Gitleaks, OSV-Scanner, Semgrep e CodeQL.
- Não há echo de secrets, upload de dumps ou artifacts sensíveis atual.
- A API do GitHub reportou permissões padrão de Actions como read e não permite
  aprovar reviews via workflow.

Itens para hardening:

- Tornar contents: write do release job-level e proteger releases por
  environment/review.
- Montar o checkout read-only nos scanners quando possível.
- Adicionar aprovação obrigatória e checks estritos à branch principal.
- Verificar os resultados CodeQL na aba Security; o default setup está
  not-configured, embora exista workflow explícito.
- Revisar o uso de Semgrep --config auto caso a política exija zero contato com
  o Registry; uma configuração de regras versionada localmente evita essa
  dependência.

## Dependency Security

Manifests encontrados:

- package/ego-browser/package.json e package-lock.json;
- package/ego-linux-host/package.json e package-lock.json.

Os dois locks usam o registry público npm, com integridade registrada. Não há
.npmrc, .pypirc, pip.conf, settings.xml, registry privado ou token de package
manager.

Resultados:

- npm audit --package-lock-only --ignore-scripts no ego-browser:
  0 info, 0 low, 0 moderate, 0 high, 0 critical.
- O mesmo scan no ego-linux-host: 0 em todas as severidades.
- osv-scanner, pip-audit, govulncheck e cargo-audit não estão instalados
  localmente. O OSV-Scanner existe no workflow GitHub e foi revisado, mas não
  foi executado localmente.
- Não foram executados scripts arbitrários de dependências para realizar a
  auditoria; os testes usaram scripts próprios do projeto e dependências já
  instaladas.

A ausência de vulnerabilidades no audit não elimina a revisão de supply chain
do instalador macOS e das Actions; o achado SEC-H-003 permanece.

## Application Security

### Superfície e limites

Este repositório não implementa uma aplicação web pública, API HTTP de negócio,
banco de dados ou autenticação própria. Por isso SQL injection, XSS, CSRF, IDOR,
CORS e open redirect tradicionais não têm um endpoint remoto correspondente
neste código.

A superfície real é privilegiada por design:

- Runtime.evaluate/raw CDP permitem automação no browser;
- fetch.server permite requisições Node-side solicitadas pelo agente;
- downloads/uploads tocam o filesystem do usuário;
- o perfil pode conter logins reais;
- conteúdo de páginas é tratado como dado não confiável e pode conter prompt
  injection.

Esses pontos estão descritos em SECURITY.md e são limites do produto, não
secrets no repositório. O problema de autorização entre esses poderes e
ownership/handoff está detalhado em SEC-H-001 e SEC-H-002.

### Código revisado

Foram revisados especialmente:

- resolução e envio CDP;
- criação, listagem, reutilização e fechamento de abas;
- lifecycle de Task Spaces;
- daemon/socket/RPC;
- spawn e reconexão do Chrome;
- downloads/uploads e avaliação de página;
- install scripts;
- workflows e scripts shell.

Não foi encontrado SQL, serialização insegura de dados externos para um
servidor, endpoint administrativo remoto ou segredo retornado por API. Os dois
problemas de autorização local foram corrigidos nesta árvore e o risco de
supply chain do instalador macOS permanece aberto.

## Gitignore Analysis

Cobertura existente e adequada para:

- .env/.env.* e configurações locais;
- IDE, macOS, swap e arquivos temporários;
- Node modules, builds, coverage e caches;
- logs e arquivos compactados;
- dados brutos, avaliações e fixtures locais;
- .gitmodules, diretórios de tarefas e conteúdo local de agent skills.

Gaps recomendados: adicionar padrões explícitos de chaves, certificados,
credenciais JSON, Terraform state/vars, dumps/bancos, HAR e backups conforme
SEC-M-003. Validar também .dockerignore se Docker for adicionado no futuro.

Não há .env.example, .env.sample, config.example, values-example.yaml ou
outro arquivo de exemplo contendo valores reais. A configuração pública usa
defaults/placeholders; não foram encontrados secrets de exemplo.

## Files Modified

Durante a auditoria foi criado:

- SECURITY_PUBLIC_RELEASE_AUDIT.md.

Nesta remediação também foram alterados, sem commit ou push:

- package/ego-linux-host/src/ego-runtime.ts;
- package/ego-linux-host/src/ego-runtime.test.ts;
- package/ego-linux-host/src/space-manager.ts;
- docs/superpowers/specs/2026-07-23-ego-linux-host-design.md.

Já havia modificações não commitadas no working tree antes da auditoria; elas
foram preservadas e não foram editadas pelo auditor:

- .github/workflows/scorecard.yml;
- .github/workflows/security.yml;
- AGENTS.md;
- CHANGELOG.md;
- CONTRIBUTING.md;
- README.md;
- README.pt-BR.md;
- package/ego-browser/README.md;
- package/ego-linux-host/README.md.

Os testes regeneraram apenas artefatos ignorados em dist. Cópias temporárias de
repositórios e imagens usadas para inspeção ficaram fora do working tree. Não
houve push, alteração de visibilidade, criação de tag, force-push, ref
persistente ou reescrita de histórico.

## Files Recommended for Removal

Nenhuma remoção foi executada automaticamente.

Revisar para remoção ou mover para documentação interna:

- docs/superpowers/plans/2026-07-23-ego-linux-host.md;
- docs/superpowers/plans/2026-08-15-reload-applies-config-plan.md;
- docs/superpowers/specs/2026-07-23-ego-linux-host-design.md;
- docs/superpowers/specs/2026-08-15-reload-applies-config-design.md.

Os relatórios .superpowers/sdd/... já não estão na árvore atual; remover o
conteúdo do histórico exige reescrita autorizada. Os assets históricos de
public/ não apresentaram dados sensíveis, então sua remoção é decisão de
higiene/licença, não remediação de segredo.

## Credentials Requiring Rotation

NONE IDENTIFIED.

Nenhuma credencial real foi encontrada, inclusive no histórico publicável. Os
workflows antigos continham referências a variáveis de secrets do GitHub, não os
valores. Se uma revisão humana identificar que algum valor externo foi usado
apesar de não aparecer nos scans, ele deve ser revogado/rotacionado
imediatamente e tratado como comprometido.

## Recommended Remediation

Ordem recomendada antes de considerar um novo release aprovado:

1. SEC-H-001 e SEC-H-002 foram corrigidos localmente com allowlist/guards de
   ownership e testes regressivos para as operações de abas, espaços e
   Browser/Target CDP; revisar e commitar a mudança antes de um novo release.
2. Corrigir SEC-H-003 verificando assinatura/notarização/checksum autenticado
   e reavaliando a remoção de quarentena.
3. Decidir se os e-mails pessoais, o caminho histórico e os artefatos
   superpowers são aceitáveis como metadata pública.
4. Se a decisão for “não”, autorizar explicitamente a limpeza histórica e
   remover também refs públicos relevantes; não basta deletar arquivos no
   working tree.
5. Ampliar .gitignore para chaves, credentials, state, banco, dumps e backups.
6. Reforçar socket/data/profile permissions, rejeitar caminhos customizados não
   privados e limitar tamanho de mensagens RPC.
7. Configurar uma aprovação de PR, checks estritos e triagem CodeQL; confirmar
   Private Vulnerability Reporting na UI, pois o link existe em SECURITY.md mas
   a consulta específica da API retornou 404.
8. Após qualquer mudança, repetir Gitleaks histórico redacted, TruffleHog sem
   verificação externa, busca manual, npm audit, revisão de refs, revisão de
   .gitignore e testes.

## Git History Cleanup Required

YES — para uma política de privacidade máxima, por causa de SEC-M-001 e
SEC-M-002. Não há necessidade de limpeza motivada por secret.

A limpeza, se autorizada, deve:

1. preservar uma lista de refs públicas antes da operação;
2. remover caminhos e blobs históricos aprovados com ferramenta apropriada,
   como git-filter-repo;
3. tratar heads de PR e refs remotos conforme as capacidades do GitHub;
4. considerar forks, clones e caches já existentes como impossíveis de recolher
   integralmente;
5. executar novamente os dois scanners, as buscas manuais e a análise de todos
   os refs.

Nenhuma dessas ações foi executada.

## Clean-Room Publication Recommended

NO — como recomendação padrão para este repositório já público. O histórico
contém atribuição e evolução técnica úteis, e um novo histórico não recolheria
forks, PR refs ou clones já distribuídos.

YES seria uma opção válida somente para um novo espelho público separado, caso o
mantenedor não precise preservar autoria/histórico e queira publicar apenas uma
árvore final auditada após as correções.

## Final Checklist

- [x] Repositório, branches, tags, remotes, PR heads, status e objetos Git inventariados.
- [x] Árvore rastreada, untracked, ignored, dotfiles, builds, caches, fixtures, docs, logs e assets revisados.
- [x] Gitleaks histórico e directory executados localmente com redaction.
- [x] TruffleHog Git/filesystem executado localmente sem verificação externa; verified e unknown analisados.
- [x] Busca manual de padrões de credenciais, PII, URLs autenticadas, IPs, paths e endpoints executada.
- [x] Histórico de arquivos deletados, mensagens, autores e committers revisado.
- [x] Symlinks, submodules e Git LFS verificados.
- [x] Docker, Kubernetes, Helm, Terraform, bancos e arquivos de estado avaliados como ausentes.
- [x] Workflows revisados quanto a secrets, permissões, triggers, inputs, runners e pinning.
- [x] npm audit executado nos dois package locks, sem vulnerabilidades reportadas.
- [x] npm test passou em ego-browser: 307/307.
- [x] npm test passou no host: 129/130, com um E2E real explicitamente skipped por exigir browser.
- [x] npm run validate:site-skills passou isoladamente.
- [x] Corrigir SEC-H-001 na árvore de trabalho; falta apenas revisão/commit pelo mantenedor.
- [x] Corrigir SEC-H-002 na árvore de trabalho; falta apenas revisão/commit pelo mantenedor.
- [ ] Corrigir SEC-H-003 antes de distribuir o instalador macOS.
- [ ] Decidir sobre limpeza histórica de paths e artefatos de processo.
- [ ] Adicionar padrões faltantes ao .gitignore.
- [x] GitHub Secret Scanning: habilitado.
- [x] GitHub Push Protection: habilitado.
- [x] GitHub Dependabot Alerts: habilitado; 0 alertas abertos na consulta.
- [x] Dependabot Security Updates: habilitado.
- [ ] CodeQL: workflow presente, mas default setup não configurado; verificar alertas e tornar o check obrigatório após validação.
- [x] SECURITY.md presente com canal privado de reporte.
- [ ] Private Vulnerability Reporting: confirmar na interface do GitHub.
- [x] Actions default permissions em read e nenhum write-all.
- [ ] Ajustar aprovação obrigatória, strict status checks, release permissions e limpeza automática de branches.
- [x] Re-scan pós-correção executado: Gitleaks Git/directory, TruffleHog Git/filesystem, busca manual, npm audit e testes; nenhum secret foi introduzido.

FINAL DECISION: NO-GO
