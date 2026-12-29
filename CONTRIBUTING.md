# Contributing

Thanks for the interest! Issues and pull requests are welcome in English or Portuguese.

## Report a problem

Open an [issue](https://github.com/luizacacio/baralho-de-ingles/issues) with the device, the browser, the provider in use and what you expected. **Never paste an API key**, not even in a screenshot.

## Change the code

1. Fork the repository and run it with `python3 -m http.server 8000`.
2. Make the change and try it in Chrome, on a narrow and on a wide window.
3. Run the tests and the formatter:

   ```bash
   node --test tests/*.test.js
   npx prettier --write index.html css js
   ```

4. Open a pull request that says what changes for the learner.

## Conventions

- No framework and no build step. The page must open from a static server.
- Files in `js/app/` are classic scripts that share one scope, loaded in the order of `index.html`. The state they share is described in `js/app/state.js`.
- Files in `js/platform/` keep to themselves and expose what they offer in `self.claude.local`.
- Texts on screen are in Brazilian Portuguese, short and direct. Comments are in English, and say why.
- Text from the AI or from the learner goes through `esc()` before it enters the HTML.

## Add an AI provider

Add an entry to `P` in `js/platform/providers.js`. Most services follow the OpenAI format and need only the address and the list of models. For live calls, create an engine like `live-openai.js`. What an engine needs is at the top of `live.js`.

## Good first contributions

- Translate the interface, or teach a language other than English
- Sync between devices
- Try live calls on different phones and report how they went
- More starter texts in `seed.json`
