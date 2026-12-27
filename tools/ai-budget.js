// The monthly money ceiling of the AI: the cost of every provider answer is counted in millionths of a US dollar (micro-USD)
// per calendar month (UTC). Before a request a worst-case amount is reserved; after it the reservation is replaced by the real cost.
export const DEFAULT_BUDGET_USD = 5;
// USD per million tokens, which is the same number as micro-USD per token. Override with AI_PRICE_INPUT_USD and AI_PRICE_OUTPUT_USD.
export const DEFAULT_PRICE_IN = 3;
export const DEFAULT_PRICE_OUT = 15;
// What one provider call may take at most when the answer does not say: the prompt with the reference, an image, and the longest answer.
export const WORST_INPUT_TOKENS = 20_000;
export const WARN_SHARE = 0.8;

export const monthOf = (time) => new Date(time).toISOString().slice(0, 7);
export const monthEnd = (time) => {
  const date = new Date(time);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
};

const count = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

// The tokens an answer of any supported provider reports, or null when it reports none.
export const tokensOf = (body) => {
  const anthropic = body?.usage?.input_tokens !== undefined ? body.usage : null;
  if (anthropic) {
    const input = count(anthropic.input_tokens) + count(anthropic.cache_creation_input_tokens) + count(anthropic.cache_read_input_tokens);
    return { input, output: count(anthropic.output_tokens) };
  }
  const openai = body?.usage?.prompt_tokens !== undefined ? body.usage : null;
  if (openai) return { input: count(openai.prompt_tokens), output: count(openai.completion_tokens) };
  const gemini = body?.usageMetadata;
  if (gemini?.promptTokenCount !== undefined) return { input: count(gemini.promptTokenCount), output: count(gemini.candidatesTokenCount) };
  return null;
};

export const costMicro = (tokens, prices) => Math.ceil(tokens.input * prices.input + tokens.output * prices.output);
export const worstCase = (config) => costMicro({ input: WORST_INPUT_TOKENS, output: config.maxTokens }, config.prices);

// The answer of the endpoint when the month is used up: both languages, because the server does not know the language of the page.
export const budgetMessage =
  'The monthly AI budget is used up; it starts again on the 1st of next month (UTC). / Месячный бюджет ИИ исчерпан; он обновится 1-го числа следующего месяца (UTC).';

// The store in memory, for a run without the database (the owner at home, tests). The database store has the same two methods.
export const createMemorySpend = () => {
  const months = new Map();
  return {
    async reserve(month, amount, limit) {
      const spent = months.get(month) ?? 0;
      if (spent + amount > limit) return { ok: false, spent };
      months.set(month, spent + amount);
      return { ok: true, spent: spent + amount };
    },
    async adjust(month, delta) {
      const spent = Math.max(0, (months.get(month) ?? 0) + delta);
      months.set(month, spent);
      return spent;
    },
  };
};
