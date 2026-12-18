const AI_API_URL =
    process.env.AI_API_URL || 'https://api.groq.com/openai/v1/chat/completions';

export const AI_MODEL = process.env.AI_MODEL || 'llama-3.3-70b-versatile';

export async function callAIWithRetry({
    systemPrompt,
    userPrompt,
    temperature = 0.5,
    maxTokens = 4096,
}) {
    const MAX_RETRIES = 3;
    const MAX_TOKENS_CEILING = 8192;

    let tokenBudget = maxTokens;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 60000);

        try {
            const response = await fetch(AI_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${process.env.AI_API_KEY}`,
                },
                body: JSON.stringify({
                    model: AI_MODEL,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt },
                    ],
                    temperature,
                    max_tokens: tokenBudget,
                }),
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errorText = await response.text();
                if (response.status === 429 && attempt < MAX_RETRIES) {
                    const retryAfter = response.headers.get('Retry-After');
                    let waitMs = 5000;
                    if (retryAfter) {
                        waitMs = parseInt(retryAfter, 10) * 1000;
                    } else {
                        const match = errorText.match(
                            /try again in (\d+(?:\.\d+)?)s/,
                        );
                        if (match) {
                            waitMs =
                                Math.ceil(parseFloat(match[1]) * 1000) + 1000;
                        }
                    }
                    console.warn(
                        `Rate limited, retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES})...`,
                    );
                    await new Promise((r) => setTimeout(r, waitMs));
                    continue;
                }
                throw new Error(
                    `AI API error (${response.status}): ${errorText}`,
                );
            }

            const data = await response.json();
            const choice = data?.choices?.[0];
            const content = choice?.message?.content;

            if (typeof content !== 'string') {
                throw new Error(
                    `AI API response has no choices[0].message.content (finish_reason: ${choice?.finish_reason ?? 'unknown'})`,
                );
            }

            if (choice.finish_reason === 'content_filter') {
                throw new Error(
                    'AI response blocked by content filter: finish_reason "content_filter"',
                );
            }

            if (choice.finish_reason === 'length') {
                // The model was cut off mid-output; a larger budget may finish it
                if (attempt < MAX_RETRIES) {
                    tokenBudget = Math.min(tokenBudget * 2, MAX_TOKENS_CEILING);
                    console.warn(
                        `Response truncated at max_tokens, retrying with ${tokenBudget} tokens (attempt ${attempt}/${MAX_RETRIES})...`,
                    );
                    continue;
                }
                throw new Error(
                    `AI response truncated: finish_reason "length" after ${content.length} chars (max_tokens ${tokenBudget})`,
                );
            }

            return content.trim();
        } catch (err) {
            clearTimeout(timeoutId);
            if (
                attempt < MAX_RETRIES &&
                (err.name === 'AbortError' || err instanceof TypeError)
            ) {
                const waitMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
                console.warn(
                    `Request failed (${err.name}), retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES})...`,
                );
                await new Promise((r) => setTimeout(r, waitMs));
                continue;
            }
            throw err;
        }
    }
}
