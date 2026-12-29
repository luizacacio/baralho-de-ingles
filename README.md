# <img src="icon.svg" width="36" alt=""> ōmu

[Leia em português](README.pt-BR.md)

**Learn English by speaking.** _Ōmu_ is Japanese for parrot, the bird that learns to talk by repeating.

An open-source app for Brazilian Portuguese speakers, with AI at the center. It follows your progress, corrects what you say and turns your mistakes into cards for spaced repetition.

**[Open the app](https://luizacacio.github.io/omu/)** (best in Chrome). The interface is in Portuguese. You bring your own API keys: there is no account and no server of ours in the middle.

![Today screen, with cards due and the current level](docs/today.png)

## What it does

- **Voice calls in real time.** Talk with the AI in a job interview, a team meeting, a support call or any situation you type. You can interrupt it, and the screen suggests what to say. At the end, your mistakes become cards.
- **Reading aloud, corrected live.** The app follows you word by word and shows each mistake as it happens. Say the word again to fix it.
- **Pronunciation by sound.** With an Azure key, it says which sound went wrong, such as "th" in _think_ that came out as "t".
- **Spaced repetition.** Cards come back on the right day, with a variation of the SM-2 algorithm.
- **Content at your level.** A test places you from A1 to C2. The AI then writes cards and texts for that level, on any topic.
- **A tutor that studies your mistakes** and adds reinforcement cards.
- **A teacher in Claude or ChatGPT.** An optional [MCP server](server/README.md) lets the assistant you already use read your progress and send you cards and texts.

|                    Live call                     |                       Speaking                       |                   Reading                   |
| :----------------------------------------------: | :--------------------------------------------------: | :-----------------------------------------: |
| ![Live call with hints on screen](docs/call.png) | ![Card with the missed word marked](docs/review.png) | ![Score and missed words](docs/reading.png) |

The screenshots use sample data.

## Run it

No build step and no dependencies.

```bash
git clone https://github.com/luizacacio/omu.git
cd omu
python3 -m http.server 8000
```

Open http://localhost:8000 in Chrome.

## Connect your keys

Everything is set in the app itself, in **Ajustes** (the icon at the top right). Reviews, audio and basic speech correction work without any key.

| Key                                                  | What it turns on                                        | Cost                              |
| ---------------------------------------------------- | ------------------------------------------------------- | --------------------------------- |
| **OpenAI**                                           | Tutor, card and text writing, live calls                | Pay per use                       |
| **Google Gemini**                                    | The same                                                | Has a free tier                   |
| **Anthropic, OpenRouter, Groq, Mistral or DeepSeek** | Tutor, card and text writing, turn-by-turn conversation | Depends on the provider           |
| **Azure AI Speech**                                  | Score of each sound, and natural voices                 | Free F0 plan with a monthly limit |

One AI key is enough to start. Add Azure for pronunciation. Step by step: **[docs/api-keys.md](docs/api-keys.md)**.

Each key is saved in your browser's `localStorage` and goes only to its own provider. Use keys with a spending limit, and do not save them on a shared computer.

## How it works

Plain HTML, CSS and JavaScript, with no framework.

```
index.html          the page
icon.svg            the parrot
css/app.css         styles
js/app/             the app: one file per screen or subject
js/platform/        what the page needs from outside: storage, AI, speech and voice
  local.js            storage in IndexedDB and speech recognition of the browser
  providers.js        seven AI providers behind one interface
  live.js             live call: sound, echo protection, turns, reconnection
  live-openai.js      engine for the OpenAI Realtime API
  live-gemini.js      engine for the Gemini Live API
  azure.js            pronunciation scores and neural voices
  teacher.js          connection with the MCP server
server/             optional MCP server (Node and Redis)
android/            Android app, built without Gradle
tests/              tests of the scheduler and of the word comparison
```

Some decisions worth a look:

- **Live correction** aligns what was heard with the text by longest common subsequence. A mistake shows only after two correct words ahead, because speech recognizers change their mind ([read-aloud.js](js/app/read-aloud.js)).
- **Live calls** keep the voice fast by sending hints, corrections and pronunciation scores through separate requests, next to the conversation ([live-call.js](js/app/live-call.js)).
- **Echo protection** compares the microphone with what leaks from the loudspeaker, so the model does not interrupt itself ([live.js](js/platform/live.js)).

## Limits

- Live calls and Azure voices are recent, and were tested mostly with simulated services. Reports are welcome.
- Without an Azure key, speech correction only compares words. With one, sounds are scored against American English.
- In Chrome, the built-in speech recognition sends audio to Google. In a live call the audio goes to the service of your key, and with Azure on it also goes to Microsoft.
- Data stays in one browser and does not sync between devices.

## Contributing

Ideas, bug reports and pull requests are welcome, in English or Portuguese. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
