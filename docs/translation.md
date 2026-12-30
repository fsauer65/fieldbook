# Offline translation

Tools → Translate uses the existing llama.cpp executable. All desktop runtimes use the same weights under Archives/Data/models. The language detector is bundled with the UI. Dictation uses the existing multilingual Whisper base model.

## Measurements

Each model translated the same ten short passages between English and German, Spanish, French or Japanese. The sample includes directions, a timetable, a device question and a nautical term in both directions. These are local Mac CPU timings, four threads, one fresh process per prompt, weights on local storage. Other activity overlapped some runs. The timings are indicative and include startup. They do not predict USB latency or GPU performance.

| Model | Weight bytes | Extra USB space | Median | Observations |
| --- | ---: | ---: | ---: | --- |
| TranslateGemma 4B Q4_K_M | 2,489,909,312 | 2.49 GB | 12.09 s | Preserved the everyday examples. Left Palstek and bowline partly untranslated. |
| HY-MT1.5 1.8B Q4_K_M | 1,133,080,512 | 1.13 GB | 1.69 s | Good everyday examples. Missed both nautical terms. Its distribution territory excludes the EU, UK and South Korea. |
| Qwen 2.5 1.5B | 1,117,320,736 | Already included | 1.72 s | Mistranslated a departure platform as a floor and missed the meaning of charging a device. |
| Qwen3 4B | 2,497,281,120 | Already included | 11.87 s | With the tested prompt it echoed two questions, returned a control instruction and produced one empty result. |

The optional TranslateGemma model is preferred when present. Qwen 2.5 provides basic translation on existing drives. Fieldbook includes a German–English glossary correction for Palstek and bowline. The benchmark used raw outputs without this correction. These examples are a small qualitative check, not a language-wide accuracy score. The picker offers 51 base languages including English, grouping regional variants. Detection and local voices cover fewer languages. Test a representative sample for each pair before relying on it.

To repeat, place the [HY-MT Q4_K_M](https://huggingface.co/tencent/HY-MT1.5-1.8B-GGUF/tree/265b2e615a7dc9b06c435dc878829ad99a512ba2), [TranslateGemma Q4_K_M](https://huggingface.co/bullerwins/translategemma-4b-it-GGUF/tree/7c938465a870d8624bcfa98a8e4a3510053c19a8), Fieldbook Qwen3 and Fieldbook Qwen 2.5 1.5B weights in a local directory under the names hy.gguf, gemma.gguf, qwen.gguf and small.gguf respectively. Select individual models by appending their short names.

```sh
python3 scripts/benchmark-translation.py MODEL_DIRECTORY PATH_TO_LLAMA_COMPLETION
```

## Preparing a personal drive

After reviewing the [Gemma terms](https://ai.google.dev/gemma/terms), run the installer if you accept them. It downloads a pinned community quantization, verifies its SHA-256 and stages it beside the shared models. Internet access is only needed during installation. This optional step is separate from the default release. Review the terms and distribution requirements before redistributing weights.

```sh
python3 scripts/install-translation.py "/path/to/Fieldbook" --accept-gemma-terms
```

## Speech

The desktop app sends text to a local speech process through standard input. macOS uses /usr/bin/say, Windows uses Windows PowerShell and .NET System.Speech, and Linux uses /usr/bin/espeak-ng when installed. Voice coverage depends on the computer. The renderer never requests a network voice. To test on each platform, disconnect the network, translate both ways, listen and stop, check an unavailable language and switch tabs during playback.
