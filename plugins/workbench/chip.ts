// What a camera program says it loaded onto the Hailo chip, read as models. Pure.

/** A model on the chip; `language`: one that reads and writes words (an LLM, or a VLM, which sees too). */
export type Model = { readonly name: string; readonly language: boolean };

/** Families of language models, words their files carry, and a size in billions of parameters (`2B`, `1.5b`). */
const LANGUAGE = /qwen|llama|gemma|deepseek|mistral|smol|\bphi|instruct|vlm|llm|(?:^|[-_ ])\d+(?:\.\d+)?b(?:[-_ ]|$)/i;

/**
 * `yolov11m_h10 + Qwen3-VL-2B-Instruct` as its models, each once. Their names go without what a file says for the chip
 * (`_h10`) and for how it was trained (`-Instruct`).
 */
export function modelsOf(loaded: string): Model[] {
	const models = new Map<string, Model>();
	for (const file of loaded.split(" + ")) {
		const name = file
			.trim()
			.replace(/\.hef$/i, "")
			.replace(/_h(?:8l?|10h?|15[hm]?)$/i, "")
			.replace(/-Instruct$/i, "");
		if (name !== "" && !models.has(name)) models.set(name, { name, language: LANGUAGE.test(file) });
	}
	return [...models.values()];
}
