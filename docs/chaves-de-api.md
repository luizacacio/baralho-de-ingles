# Como colocar as chaves de API

[Read it in English](api-keys.md)

O app funciona com as suas próprias chaves. Você precisa de **uma chave de IA** (OpenAI, Gemini ou outra) e, se quiser nota de pronúncia, de **uma chave do Azure**. São campos diferentes, e uma não serve no lugar da outra.

**Antes de começar:** uma chave funciona como senha. Não publique, não mande em grupo e não coloque no código. Assinaturas do ChatGPT, do Claude ou do Gemini não incluem uso de API, que é cobrado à parte.

## 1. Chave de IA

No app, abra **Ajustes → Inteligência artificial**, escolha o provedor, cole a chave e toque em **Conectar**. O app confere a chave e lista os modelos que ela pode usar.

### OpenAI

Liga tudo, inclusive a ligação em tempo real.

1. Entre em [platform.openai.com/api-keys](https://platform.openai.com/api-keys) e crie uma chave.
2. Coloque crédito na conta e defina um limite de gasto.
3. Se você restringir as permissões da chave, libere modelos, chat e Realtime.

A ligação em tempo real gasta mais que o texto. O app escolhe sozinho o modelo mini de voz. Preços: [openai.com/api/pricing](https://openai.com/api/pricing/).

### Google Gemini

Também liga tudo, e tem plano grátis.

1. Entre em [aistudio.google.com/apikey](https://aistudio.google.com/apikey) e crie uma chave.
2. No plano grátis, o Google pode usar as conversas para melhorar os produtos dele. Evite dados pessoais ou de clientes.

Preços e limites: [ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing).

### Outros provedores

Ligam o tutor, a criação de cartões e textos e a conversa por turnos, que é mais lenta que a ligação.

- **OpenRouter:** no site do app, o botão "Conectar com um clique" dispensa copiar a chave. Ou crie em [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys).
- **Anthropic:** [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys)
- **Groq:** [console.groq.com/keys](https://console.groq.com/keys)
- **Mistral:** [console.mistral.ai/api-keys](https://console.mistral.ai/api-keys)
- **DeepSeek:** [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys)

Se você tiver mais de uma chave, a ligação usa o provedor escolhido em Ajustes. Se ele não fizer ligação, o app usa a chave da OpenAI ou do Gemini que estiver salva.

## 2. Chave do Azure, para a pronúncia

1. Entre em [portal.azure.com](https://portal.azure.com). Criar a conta pede um cartão.
2. Procure por **Serviços de fala** (Speech service) e clique em **Criar**.
3. Escolha a região **East US** e o tipo de preço **Free F0**. Só dá para ter um recurso F0 por assinatura.
4. Com o recurso criado, abra **Gerenciamento de Recursos → Chaves e Ponto de Extremidade**.
5. Copie a **Chave 1**. O endereço que começa com `https` não é a chave.
6. No app, abra **Ajustes → Pronúncia e voz humana com o Azure**, cole a chave, confira a região (`eastus`) e toque em **Conectar**.

Com o Azure ligado, a voz do professor também muda para uma voz neural. Dá para escolher outra em **Ajustes → Voz do professor**. Preços e limites: [azure.microsoft.com/pricing/details/speech](https://azure.microsoft.com/pricing/details/speech/).

## Se algo não funcionar

| O que aparece                                 | O que fazer                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| A chave de API não foi aceita                 | Confira se copiou inteira e se o provedor escolhido é o dono da chave            |
| Sua conta está sem crédito                    | Coloque crédito no provedor. Uma chave nova da OpenAI não funciona sem ele       |
| O Azure recusou a chave                       | Use a Chave 1 ou 2 do recurso de fala, com a região dele                         |
| A professora para de falar sozinha na ligação | Ela está ouvindo o próprio som. Use fone ou abaixe o volume                      |
| O microfone não abre                          | Libere o microfone para o site. Fora de `localhost`, a página precisa de `https` |

## Onde a chave fica

No `localStorage` do navegador, só naquele aparelho. Ela vai direto para o provedor, sem passar por servidor deste projeto. Qualquer pessoa com acesso ao seu navegador pode ler a chave, então apague em Ajustes quando usar um computador que não é seu.

Vai publicar um produto com base neste código? Não coloque a sua chave nele. Faça as chamadas em um servidor seu.
