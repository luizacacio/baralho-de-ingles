# Baralho de inglês

An English-learning app for Brazilian Portuguese speakers. It combines spaced repetition, speaking practice and an AI tutor that adapts to each learner, from A1 to C2.

**[Open the app](https://luizacacio.github.io/baralho-de-ingles/)** (best in Chrome). The interface is in Portuguese.

![Today screen, with cards due and the current level](docs/today.png)

## Features

- **Level test.** Short adaptive test, then a free writing or speaking answer that the tutor evaluates.
- **Vocabulary path.** 30 word groups, five per level. The next group opens when 80% of the current one sticks.
- **Decks.** Ready-made topics, or any topic you type. The AI writes the cards at your level.
- **Speaking.** Say the sentence and see which words were missed. Your first and latest recordings are kept, so you can hear your progress.
- **Tutor.** Finds patterns in your mistakes and adds reinforcement cards.
- **Teacher in Claude or ChatGPT.** An MCP server lets the assistant you already use read your mistakes and send cards and texts to the app. See [server](server/README.md).
- **Reading.** Generated texts at your level, with audio and a translation for every word you tap. Read aloud and see each mistake as it happens: say the word again to fix it. Tap a word to make a card.

## Screenshots

Speaking practice, with the missed word marked:

![Review screen showing the sentence, the missed word and the grades](docs/review.png)

Reading aloud, with a score and the words to practise:

![Reading screen with a score and a list of missed words](docs/reading.png)

The screenshots use sample data.

## Run it

No build step and no dependencies.

```bash
python3 -m http.server 8000
```

Open http://localhost:8000 in Chrome.

To turn on the AI tutor, open **Ajustes**. Sign in with OpenRouter in one click, or paste a key from Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, Mistral or DeepSeek. The app loads the models your key can use. Reviews, audio and speech work without it.

## Your API key

Each key is saved in your browser's `localStorage` and sent only to its provider. No server of this project ever sees it. Use a key with a low spending limit, and do not save it on a shared computer. For a public product, move the calls to a backend instead.

## How it works

| Part | Technology |
| --- | --- |
| Interface | HTML, CSS and JavaScript in `index.html` |
| Scheduling | A variation of the SM-2 algorithm |
| Speech correction | Word alignment (longest common subsequence) |
| Storage | IndexedDB |
| Speech | Web Speech API and MediaRecorder |
| MCP server | Node, official MCP SDK and Redis, in `server/` |
| AI | Seven providers behind one interface in `providers.js`, OAuth with PKCE for OpenRouter |

`local.js` connects the page to the browser. The same `index.html` also runs as a Claude artifact, where the platform provides storage, speech and AI.

## Limits

- Speech correction compares words. It does not score accent or individual sounds.
- In Chrome, speech recognition sends audio to Google.
- Data stays in one browser and does not sync between devices. If you connect the MCP server, it keeps a text summary of your progress.

## Next steps

- Pronunciation scores for each sound with Azure AI Speech
- Accounts and sync between devices

## License

[MIT](LICENSE)
