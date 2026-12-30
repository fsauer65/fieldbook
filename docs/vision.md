# Offline photo recognition

In Ask, use **Fast** for a first look and **Detailed** for a second reading of a label or a closer look at an object. The results are suggestions. Both models made mistakes on text. Check the photo and the original reference.

## Model selection

The drive carries Qwen3-VL-Instruct in Q4_K_M format with a separate matching F16 image encoder and projector for each size. The two pairs add 5.26 GB in decimal units. The current pair was chosen on an 8 GiB Apple silicon Mac with llama.cpp b13669. Automatic uses Fast below 12 GiB and Detailed from 12 GiB. This is a conservative starting rule. Users with 8 GiB can select Detailed manually. If Detailed cannot run and Fast is installed, Fieldbook retries with Fast. It reports the tier that produced the result.

| Candidate | Files in GB | Median first output | Median total | Peak process RSS | Completed |
| --- | ---: | ---: | ---: | ---: | ---: |
| [2B](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF) · Fast | 1.93 | 2.44 s | 3.43 s | 2.68 GB | 5/5 |
| [4B](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) · Detailed | 3.33 | 3.87 s | 5.55 s | 4.09 GB | 5/5 |
| [8B](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct-GGUF) | 6.19 | — | — | — | 0/3 attempted |

These are single runs from local storage with Metal. RSS measures resident process memory and excludes some GPU allocations. Results include loading a fresh process per image. Invalid fixture conversions were corrected and those cases rerun. The 8B run stopped after three Metal failures in 28–62 seconds. A separate CPU-only headline check exceeded 45 seconds. This says little about 8B quality on larger computers.

## What the models got right and wrong

- Both recognized the bald eagle and owl in the macOS sample pictures. They gave broad descriptions of the owl. Neither test establishes species accuracy for lookalikes.
- On the 300-pixel newspaper fixture from llama.cpp, both recognized the moon landing. Only 4B correctly read “LAND ON PLAIN” in the subheading. It then repeated uncertainty markers until the output limit. Fieldbook collapses that repetition.
- On a 620-pixel Fieldbook Duo render, 4B identified the GPS module. Both models produced unreliable markings. The render has no known fault.
- On a 40-pixel newspaper thumbnail, 2B abstained and 4B invented words. The UI now rejects images smaller than 96 pixels on the longest side.
- A separate browser run used a local owl photo, an edited search term and the offline Wikipedia article. The side-by-side view is a way to compare evidence. The library result does not verify the identification.

## Repeat the comparison

Use public, non-sensitive JPEG fixtures. The benchmark prints recognized text, filenames and answers. Run from the checkout with Node 24. Give the runner its executable path and a directory containing the original model filenames. The benchmark only uses local files. The 8B files are for evaluation and are excluded from the drive.

```sh
node scripts/vision-benchmark.mjs runtime/bin/llama-mtmd-cli runtime/models 2,4 samples/*.jpg
```

Use 2,4,8 for a full comparison where memory allows. The first and total times are milliseconds. Peak RSS is available on macOS. Measure again on a prepared drive, Intel Mac, Windows and Linux before setting platform guarantees. Include labeled lookalikes, real faults, glare and part numbers. Score exact character matches, supported observations, false identifications, appropriate abstention and relevance of the top three passages. Compare specialist OCR and species models on those cases before adding another runtime. No specialist model is included yet.

## Privacy and recovery checks

With networking disabled, test cancel, retry, a missing projector, a locked folder, a stale page and a full destination. Quit and reopen. Check that photo prompts, images, extracted text and answers are absent from Ask history and restored state. Explicitly opening a library article follows normal reading history rules. Lock the protected folder during attachment analysis and check that the result cannot reappear. Confirm the original photo remains untouched.

The renderer rotates and resizes the image and removes EXIF metadata from the analysis copy. The CLI reads this copy and the prompt from a temporary directory on the host. They are plaintext while in use. Fieldbook removes them on completion and attempts cleanup after an interrupted run at next launch. This is ordinary deletion, without a secure erasure guarantee. Saving an original photo retains its original metadata in Personal.

## Personal photo sources

Personal always runs the Detailed model locally and preserves the instruction for retries. Explicit source requests use Firecrawl’s keyless web search. Only the query is sent for search. Service limits apply. The selected page or PDF downloads directly from its publisher. The photo itself stays local. Use “offline” to suppress network lookup. A source chosen in a draft downloads when the page is saved. The existing From URL flow also accepts public HTTPS pages and extracts static text without running scripts.
