<p align="center"><img src="build/icon-256.png" width="128" alt=""></p>

<h1 align="center">Faxina</h1>

<p align="center">Dia de faxina no seu PC: veja para onde foi o espaço do disco, limpe o que sobra com segurança e deixe o Windows mais leve para jogar.</p>

<p align="center"><a href="https://github.com/epitaphwastakenn/faxina/releases/latest"><b>Baixar a versão mais recente</b></a> · Windows 10 e 11 (x64)</p>

![Mapa do disco em anéis](docs/disco.png)

## O que é

O Faxina é um app de limpeza e otimização para Windows, feito em Electron com um scanner nativo em C#. Ele mostra cada gigabyte do disco num mapa em anéis, encontra caches e sobras que dá para apagar sem perder nada seu, otimiza a memória RAM e aplica ajustes de desempenho para jogos que podem ser desfeitos com um clique. Também mede quanto espaço as ferramentas de IA (Ollama, LM Studio, Hugging Face, Claude, Cursor e outras) ocupam no PC.

Tudo roda localmente. O app não envia nada para a internet.

### Instalar

Na página de [releases](https://github.com/epitaphwastakenn/faxina/releases/latest) há duas opções:

- `Faxina-Setup-x.y.z.exe`: instalador, com atalho no Menu Iniciar.
- `Faxina-Android-x.y.z.apk`: o app Android, para instalar direto no celular.
- `Faxina-x.y.z-portable.exe`: roda sem instalar.

Os executáveis não são assinados, então o Windows SmartScreen pode avisar na primeira vez ("Mais informações" → "Executar assim mesmo").

| PC Boost | Bandeja |
| --- | --- |
| ![PC Boost](docs/pc-boost.png) | ![Mini janela da bandeja](docs/bandeja.png) |

## Abas

- **Início:** espaço livre, quanto dá para limpar e o que fazer agora.
- **Disco:** mapa em anéis com zoom, blocos, lista e tipos de arquivo. O scanner nativo (`native/fxscan.cs`) lê cerca de 1 milhão de arquivos em poucos segundos. O botão direito numa pasta abre um menu de opções.
- **Limpeza:** em três grupos, *Seguro* (temporários, caches, crash dumps, Windows Update, Lixeira), *Revise antes* (arquivos grandes, downloads antigos ou duplicados, instaladores) e *Com cuidado* (backups do iPhone, discos do WSL, Docker e Android). Também sugere apps e pastas esquecidos, limpa caches sozinho e, no modo admin, mostra arquivos corrompidos ou presos e as Lixeiras que sobraram de instalações antigas do Windows. Tudo vai para a Lixeira por padrão.
- **Arquivos grandes:** os maiores arquivos da última análise, com filtros.
- **Histórico:** o uso de cada unidade dia a dia e o que fez o espaço subir ou descer.
- **PC Boost:** 19 ajustes do Windows para jogos, teclado e mouse, energia, rede e disco. Cada um guarda o valor original e pode ser desfeito.
- **Memória:** devolve ao Windows a RAM que os programas reservaram e não usam, na hora ou automaticamente.
- **Monitor:** CPU, memória, rede, disco e os processos que mais consomem.
- **Aplicativos:** programas instalados com o tamanho real, a unidade e o último uso, e sobras de apps já removidos.
- **IA:** espaço das ferramentas de IA, apps de IA abertos e servidores locais por porta.

Um clique no ícone da bandeja abre uma mini janela com memória, CPU, disco e ações rápidas. O botão **Modo admin** reinicia o app como administrador para limpar pastas do sistema e aplicar os ajustes que exigem permissão.

## Novidades da 1.3

- Visual novo: tema da casa "Anil" (azul de azulejo com o amarelo da esponja), tipografia Gabarito (da Naipe Foundry, brasileira) e oito temas, cinco escuros e três claros.
- Ícone novo: uma esponja dupla face com bolhas de sabão, desenhada por código em `build/icon-art.js` (`electron build/make-icon.js` gera os PNGs, o `.ico` e o ícone da bandeja).
- Animações: os anéis do Disco aparecem numa varredura e fazem zoom ao entrar e sair de uma pasta; a limpeza termina com bolhas e a contagem do espaço liberado; a Memória virou um tanque que esvazia ao otimizar; interruptores, abas e o menu lateral deslizam.
- A tela é atualizada sem ser recriada a cada mudança, o que permite essas transições e mantém foco e rolagem.
- Lixeira: a do usuário atual fica separada das "Lixeiras antigas", que sobram de instalações anteriores do Windows e não aparecem na Lixeira. Essas só são medidas e apagadas no modo admin.
- PC Boost: o ajuste de teclado agora faz o mesmo que o redutor de input lag do ExitLag (fila de eventos do teclado e do mouse em 32, atrasos das Teclas de Filtro zerados e atalhos de acessibilidade desligados).
- O ícone da barra de tarefas é o mesmo da janela também na versão portátil, e a opção "Iniciar com o Windows" sobrevive a atualizações.

## Novidades da 1.2

- Nova interface com barra lateral agrupada, temas (8 presets e cor de destaque livre) e ícone novo (a raposa).
- **Disco:** visualizador em anéis (sunburst), além de blocos, lista e tipos. O botão direito numa pasta abre um menu de opções.
- **Histórico:** gráfico do espaço usado em cada unidade, dia a dia, e "O que mudou" (pastas que cresceram ou diminuíram, apps instalados ou removidos, limpezas).
- **PC Boost:** 19 ajustes no estilo ExitLag (jogos, entrada, energia, rede, disco). Cada um guarda o valor original e pode ser desfeito.
- **Limpeza:**
  - Sugestões de apps e pastas antigas.
  - Limpeza automática de caches: pula apps abertos e apps usados recentemente.
  - "Com problema" (modo admin): pastas corrompidas ou bloqueadas, qual programa está usando cada arquivo e verificação de disco.
- **Aplicativos:** unidade de instalação e último uso de cada app. Launchers como a Steam mostram o tamanho próprio, com o dos jogos à parte.
- **Bandeja:** um clique abre uma mini janela com memória, CPU, disco e ações rápidas.

Os ícones saem de `build/icon-art.js`: `electron build/make-icon.js` gera `icon.svg`, os PNGs, o `icon.ico` e os ícones da bandeja.

## Desenvolvimento

```bash
npm install
npm run build:native   # compila native/fxscan.exe com o csc do .NET Framework (já vem no Windows)
npm start
```

## Gerar o instalador

```bash
npm run dist
```

Saída em `dist/`: `Faxina Setup 1.3.0.exe` (instalador) e `Faxina-1.3.0-portable.exe` (não precisa instalar).

`npx electron tools/shots.js <pasta> [pasta-para-analisar]` abre o app, passa pelas abas e salva capturas de tela (útil para conferir a interface).

## Android

App nativo em Kotlin + Jetpack Compose, em `android/` (Android 8 ou mais novo).

- **Início:** espaço usado e livre por tipo (fotos, vídeos, áudio, apps) e quanto dá para liberar.
- **Fotos:** duplicadas idênticas (por conteúdo), parecidas (hash perceptual; marca a MELHOR por resolução, nitidez e qualidade), borradas ou escuras, capturas de tela e imagens recebidas (WhatsApp, Telegram…).
- **Arquivos:** vídeos grandes e, com o acesso a todos os arquivos, arquivos grandes, APKs e downloads antigos, além da lixeira do Android 11+ (restaurar ou esvaziar).
- **Apps:** tamanho, cache e último uso de cada app (com "Acesso ao uso"), apps sem uso há 30+ dias, desinstalar.

Fotos e vídeos vão para a lixeira do sistema (30 dias). Arquivos que não são mídia são apagados de vez, depois de uma confirmação. Toda a análise roda no celular.

Build (precisa do JDK 17+ e do Android SDK):

```bash
cd android
gradlew assembleRelease
gradlew testDebugUnitTest
```

O APK sai em `android/app/build/outputs/apk/release/app-release.apk`. Ele é assinado com a chave de debug, o que basta para instalar direto no celular; para a Play Store é preciso uma chave própria.

## Licença

MIT. A fonte Gabarito (Naipe Foundry) é distribuída sob a SIL Open Font License, em `renderer/fonts/`.
