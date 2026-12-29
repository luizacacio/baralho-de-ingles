# <img src="icon.svg" width="36" alt=""> ōmu

[Read it in English](README.md)

**Aprenda inglês falando.** _Ōmu_ é papagaio em japonês, o bicho que aprende a falar repetindo.

App aberto para brasileiros, com a IA no centro. Ela acompanha seu progresso, corrige o que você fala e transforma seus erros em cartões de repetição espaçada.

**[Abrir o app](https://luizacacio.github.io/omu/)** (melhor no Chrome). Você usa as suas próprias chaves de API: não tem cadastro nem servidor nosso no meio.

![Tela Hoje, com os cartões do dia e o nível atual](docs/today.png)

## O que ele faz

- **Ligação por voz em tempo real.** Converse com a IA numa entrevista de emprego, numa reunião, num chamado de suporte ou na situação que você escrever. Dá para interromper, e a tela sugere o que dizer. No fim, seus erros viram cartões.
- **Leitura em voz alta, corrigida ao vivo.** O app acompanha palavra por palavra e mostra o erro na hora. Repita a palavra para corrigir.
- **Pronúncia por som.** Com uma chave do Azure, ele diz qual som falhou, como o "th" de _think_ que saiu como "t".
- **Repetição espaçada.** Os cartões voltam no dia certo, com uma variação do algoritmo SM-2.
- **Conteúdo no seu nível.** Um teste coloca você entre A1 e C2. Depois, a IA escreve cartões e textos para esse nível, sobre qualquer tema.
- **Um tutor que estuda seus erros** e cria cartões de reforço.
- **Professor no Claude ou no ChatGPT.** Um [servidor MCP](server/README.md) opcional deixa o assistente que você já usa ver seu progresso e mandar cartões e textos.

|                     Ligação                     |                          Fala                           |                   Leitura                    |
| :---------------------------------------------: | :-----------------------------------------------------: | :------------------------------------------: |
| ![Ligação com sugestões na tela](docs/call.png) | ![Cartão com a palavra errada marcada](docs/review.png) | ![Nota e palavras erradas](docs/reading.png) |

As imagens usam dados de exemplo.

## Como rodar

Sem build e sem dependências.

```bash
git clone https://github.com/luizacacio/omu.git
cd omu
python3 -m http.server 8000
```

Abra http://localhost:8000 no Chrome.

## Como colocar as chaves

Tudo é feito no próprio app, em **Ajustes** (o ícone no alto, à direita). A revisão, o áudio e a correção básica da fala funcionam sem chave nenhuma.

| Chave                                                | O que ela liga                                            | Custo                               |
| ---------------------------------------------------- | --------------------------------------------------------- | ----------------------------------- |
| **OpenAI**                                           | Tutor, criação de cartões e textos, ligação em tempo real | Paga por uso                        |
| **Google Gemini**                                    | O mesmo                                                   | Tem plano grátis                    |
| **Anthropic, OpenRouter, Groq, Mistral ou DeepSeek** | Tutor, criação de cartões e textos, conversa por turnos   | Depende do provedor                 |
| **Azure AI Speech**                                  | Nota de cada som e vozes naturais                         | Plano grátis F0, com limite por mês |

Uma chave de IA já basta para começar. Some o Azure para ter a nota de pronúncia. Passo a passo: **[docs/chaves-de-api.md](docs/chaves-de-api.md)**.

Cada chave fica no `localStorage` do seu navegador e vai só para o provedor dela. Use chaves com limite de gasto e não salve em computador compartilhado.

## Como funciona

HTML, CSS e JavaScript puros, sem framework. O mapa das pastas e as decisões técnicas estão no [README em inglês](README.md#how-it-works), e cada arquivo começa explicando o que faz.

## Limites

- A ligação em tempo real e as vozes do Azure são recentes e foram testadas principalmente com serviços simulados. Se algo falhar, abra uma issue.
- Sem o Azure, a correção da fala só compara palavras. Com ele, os sons são comparados com o inglês americano.
- No Chrome, o reconhecimento de fala do navegador manda o áudio para o Google. Na ligação, o áudio vai para o serviço da sua chave e, com o Azure ligado, também para a Microsoft.
- Os dados ficam em um navegador só e não sincronizam entre aparelhos.

## Como contribuir

Ideias, erros e pull requests são bem-vindos, em português ou em inglês. Veja o [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[MIT](LICENSE)
