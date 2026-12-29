# How to add your API keys

[Leia em português](chaves-de-api.md)

The app works with your own keys. You need **one AI key** (OpenAI, Gemini or another) and, for pronunciation scores, **an Azure key**. They go in different fields, and one does not replace the other.

**Before you start:** a key works like a password. Do not publish it, share it in a group or put it in the code. ChatGPT, Claude and Gemini subscriptions do not include API usage, which is billed separately.

## 1. AI key

In the app, open **Ajustes → Inteligência artificial**, choose the provider, paste the key and press **Conectar**. The app checks the key and lists the models it can use.

### OpenAI

Turns everything on, including live calls.

1. Create a key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
2. Add credit to the account and set a spending limit.
3. If you restrict the permissions of the key, allow models, chat and Realtime.

Live calls cost more than text. The app picks the mini voice model on its own. Prices: [openai.com/api/pricing](https://openai.com/api/pricing/).

### Google Gemini

Also turns everything on, and has a free tier.

1. Create a key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. On the free tier, Google may use the conversations to improve its products. Avoid personal or client data.

Prices and limits: [ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing).

### Other providers

They turn on the tutor, card and text writing, and turn-by-turn conversation, which is slower than a call.

- **OpenRouter:** on the site, the "Conectar com um clique" button needs no key. Or create one at [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys).
- **Anthropic:** [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys)
- **Groq:** [console.groq.com/keys](https://console.groq.com/keys)
- **Mistral:** [console.mistral.ai/api-keys](https://console.mistral.ai/api-keys)
- **DeepSeek:** [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys)

With more than one key, a call uses the provider chosen in Ajustes. If that one cannot make calls, the app uses the OpenAI or Gemini key that is saved.

## 2. Azure key, for pronunciation

1. Sign in at [portal.azure.com](https://portal.azure.com). Creating the account asks for a card.
2. Search for **Speech service** and press **Create**.
3. Choose the **East US** region and the **Free F0** pricing tier. Each subscription can have one F0 resource.
4. When it is ready, open **Resource Management → Keys and Endpoint**.
5. Copy **Key 1**. The address that starts with `https` is not the key.
6. In the app, open **Ajustes → Pronúncia e voz humana com o Azure**, paste the key, check the region (`eastus`) and press **Conectar**.

With Azure on, the teacher also gets a neural voice. You can choose another one in **Ajustes → Voz do professor**. Prices and limits: [azure.microsoft.com/pricing/details/speech](https://azure.microsoft.com/pricing/details/speech/).

## If something fails

| What happens                           | What to do                                                           |
| -------------------------------------- | -------------------------------------------------------------------- |
| The AI key is not accepted             | Check that it is complete and that it belongs to the chosen provider |
| The account has no credit              | Add credit. A new OpenAI key does not work without it                |
| Azure refuses the key                  | Use Key 1 or 2 of the Speech resource, with its own region           |
| The teacher stops talking during calls | It is hearing itself. Use headphones or lower the volume             |
| The microphone does not open           | Allow it for the site. Outside `localhost`, the page needs `https`   |

## Where the key stays

In the `localStorage` of the browser, only on that device. It goes straight to the provider, and no server of this project sees it. Anyone with access to your browser can read it, so delete it in Ajustes when the computer is not yours.

Building a product on this code? Do not put your key in it. Make the calls from a server of your own.
