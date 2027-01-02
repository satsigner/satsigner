# Satsigner Bitcoin Model Console

Localhost console (modeled after `tools/release`) for tracking and managing everything needed to go from zero to an on-device private Bitcoin model running in Satsigner on Android, following the architecture and roadmap in [PR #837](https://github.com/satsigner/satsigner/pull/837).

Designed for Apple Silicon training hosts (**MacBook M1 Max** and **Mac Mini M2**) and **Android arm64-v8a** target devices.

## Start the console

```bash
pnpm --dir tools/bitcoin-model dev
```

Open `http://127.0.0.1:4718` in a browser.

### Environment variables

- `SATSIGNER_MODEL_PORT` — localhost port (default: `4718`)
- `SATSIGNER_MODEL_DIR` — workspace directory for models, datasets, manifests, and tracker state (default: `~/.cache/satsigner-models`)
- `HF_HUB_CACHE` — Hugging Face cache directory to scan alongside workspace models (default: `~/.cache/huggingface/hub`)

## What it manages

- **Roadmap** — 4-phase tracker from PR #837 with per-task status (`todo`, `in_progress`, `blocked`, `done`), inline notes, phase exit gates, and security invariants.
- **Models** — Scans `models/{base,pretrained,trained,quantized}` plus your Hugging Face hub cache; supports downloading from Hugging Face (`hf` / `huggingface-cli`), computing SHA-256 digests for `model-manifest.json`, running `llama-bench` on GGUF files, and deleting local artifacts.
- **Datasets** — Tracks the 30,000-example target composition (30% wallet tool calling, 20% PSBT/descriptor, 20% UTXO privacy, 10% chain analysis/KYT exposure, 10% Bitcoin/L2 Q&A, 10% adversarial/refusal), scans `datasets/{raw,training,evals}` + `tools/bitcoin-model/evals/`, and lets you register external corpora.
- **Training** — Records MLX LoRA/QLoRA SFT, DPO, and distillation runs across your MacBook M1 Max and Mac Mini M2.
- **Benchmarks** — Logs Mac and Android runs and evaluates them against PR #837 CI gates (≥99% JSON validity, ≥95% intent extraction, 100% safety/refusal, ≤3.5 GB peak RAM, ≥15 tok/s).
- **Diagnostics** — Probes host Apple Silicon chip, unified RAM, disk free space, CLI tools (`python3`, `uv`, `hf`, `llama-cli`, `llama-quantize`, `llama-bench`, `adb`), Python ML packages (`mlx`, `mlx_lm`, `torch`, `transformers`), and connected Android devices over `adb`.

## ChainQuery address database

Ingest the public address lists from [ChainQuery](https://chainquery.com/lists) into a local SQLite database:

```bash
pnpm --dir tools/bitcoin-model ingest:chainquery
```

The database is written to `~/.cache/satsigner-models/databases/chainquery-addresses.sqlite` (or `SATSIGNER_MODEL_DIR`). It contains `chainquery_lists` and `chainquery_addresses` tables indexed by address and category, with labels, tags, balances, chain (`bitcoin` / `ethereum`), metadata (sanctions feeds, mining pools, quantum exposure, PoR details), `source_url`, and `fetched_at` on every row. The public pages currently expose the rows listed on each page (the JSON API requires authentication), and re-ingesting a list replaces its previous rows. Review ChainQuery's terms before redistributing the data.

## Recommended local toolchain (macOS)

```bash
brew install uv llama.cpp
uv tool install huggingface_hub
uv pip install mlx mlx-lm
```

## Tests

```bash
pnpm --dir tools/bitcoin-model test
```
