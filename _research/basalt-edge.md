---
layout: research
title: "Lossless 95B MXFP4 MoE Inference on a 12 GB VRAM Laptop"
subtitle: "Eliminating page-cache thrashing and swap with O_DIRECT + io_uring CQE streaming, exclusive L1/L2 DDR5 caching, 4 KiB ragged MXFP4 compaction, and 5-draft MTP speculation."
description: "Technical deep dive into basalt-edge: running 95B Mistral 5 Nano MXFP4 MoE losslessly with 64K context and zero swap on a 12 GB VRAM / 32 GB RAM laptop, including controlled benchmarks and four documented negative results."
category: "LLM Systems · C++ & CUDA"
venue: "IEEE Technical Paper"
reading_time: "7 min read"
pdf_en: "https://github.com/adrianvidal2/basalt-edge/blob/edge-direct/docs/paper/mistral5_basalt_ieee_en.pdf"
pdf_es: "https://github.com/adrianvidal2/basalt-edge/blob/edge-direct/docs/paper/mistral5_basalt_ieee.pdf"
repo: "https://github.com/adrianvidal2/basalt-edge"
metrics:
  - value: "up to 5.4×"
    label: "Speedup vs Static O_DIRECT"
  - value: "103.5 tok/s"
    label: "Structured Peak (95B MoE)"
  - value: "0 B Swap"
    label: "52-Min Endurance Runs"
  - value: "100% 4K"
    label: "Zero-Copy Alignment (q256)"
---

> **Abstract:** `Mistral 5 Nano` (`95B-A7B`, 29 MoE layers × 512 experts, `k=16`) weighs **55.15 GiB** in native OCP MXFP4. On a consumer **12 GB VRAM / 32 GB RAM** laptop, ~70% of experts must remain on NVMe. **`basalt-edge`** replaces page-cache-thrashing `mmap` spills with a **100% lossless** three-tier storage, cache, and speculation engine—taking decode throughput from `6.25 tok/s` to **`35.8–81.6 tok/s` cooled steady state** (**`43.9–103.5 tok/s` SLC peak**), **64K INT8 KV context**, and **0 B swap growth**.

## Why Standard `mmap` Collapses Under Partial-NVMe MoE

When a Mixture-of-Experts model overflows *both* GPU VRAM (12 GB) and host RAM (32 GB), naive `mmap`-backed offloading hits a wall:

1. **Page cache vs. CUDA-pinned RAM thrashing:** Linux tries to cache expert pages in host RAM, starving CUDA-pinned buffers, waking `kswapd`, and triggering swap storms that crater tail latency.
2. **Synchronous `QD=1` page faults:** Missing an expert stalls the thread on a single blocking page fault instead of feeding NVMe queue depth in parallel.
3. **Static per-layer RAM budgets waste DDR5:** Router entropy is strongly non-uniform across depth—early layers (`L00–L05`) touch far more distinct experts than deeper layers, yet static allocations split RAM evenly and duplicate experts already promoted into VRAM.

**`basalt-edge`** (built on top of [Basalt](https://github.com/jesdga95/basalt)) redesigns the full NVMe → DDR5 → VRAM data path without sacrificing BF16 logit fidelity.

## Three-Tier Lossless Storage & Cache Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Tier 1 — GPU VRAM (12 GB, RTX 5070 Ti Laptop · Blackwell sm_120)        │
│   Hot experts (elastic ext_ 65 slots/layer) · 64K INT8 KV · CUDA Graphs │
└───────────────────────────────▲─────────────────────────────────────────┘
                                │ O(1) L1/L2 exclusivity reclaim
┌───────────────────────────────┴─────────────────────────────────────────┐
│ Tier 2 — Global Shared DDR5 LRU Pool (32 GB RAM, 0 B Swap)              │
│   Dynamic L00–L27 slot migration (up to 386 slots for L00–L05)          │
│   Lazy Pixtral Vision staging (0 MiB at rest · +3.11 GiB reclaimed)     │
└───────────────────────────────▲─────────────────────────────────────────┘
                                │ O_DIRECT + io_uring CQE streaming
┌───────────────────────────────┴─────────────────────────────────────────┐
│ Tier 3 — NVMe Storage (Ragged MXFP4 v8 · --quantum 256)                 │
│   1,273,614 strictly dead neurons stripped · 100.0% 4 KiB zero-copy     │
│   4× fewer ext4 extents (1,011 → 247) · Batched submit_batch()          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Five Key Engineering Mechanisms

1. **`O_DIRECT` + `io_uring` CQE Streaming:** Uses `IORING_REGISTER_FILES`, `IORING_SETUP_COOP_TASKRUN`, batched `submit_batch()`, and per-blob CQE `wait_ready()` so CPU compute waves overlap with in-flight NVMe reads—bypassing the Linux page cache completely (**0 B swap growth** over 52-minute endurance runs).
2. **Global Shared DDR5 LRU Pool with Live L1/L2 Exclusivity:** Dynamically migrates RAM capacity toward high-entropy layers (`L00–L05`: up to 386 slots) and reclaims duplicates in `O(1)` the moment an expert is promoted to VRAM (**−22.3% total SSD reads**, **−54.9%** on `L21–L25`).
3. **Lazy Pixtral Vision Staging:** Keeps the `3.11 GiB` vision tower at **0 MiB RAM at rest**, loading it on demand only when a request actually includes images—immediately returning `+3.11 GiB` to the DDR5 expert pool.
4. **Native Ragged MXFP4 (`v8`) + 4 KiB Zero-Copy Alignment (`--quantum 256`):** Audits and strips `1,273,614` strictly dead neurons (`2.09%`, concentrated in `L00–L07`) while keeping every expert blob exact 4 KiB page-aligned (`256 × 816 = 51 × 4096 B`). This restores **100.0% (`14,848/14,848`) 4K zero-copy** (up from `42.6%` at `quantum=128`) and cuts `ext4` extents `4×` (`1,011 → 247`).
5. **Adaptive MTP Layer 28 + 5-Draft Speculative Chains (`--spec 6`):** Achieves `76–82%` acceptance on steps 4–5 with dynamic `DraftPolicy` trimming—cutting SSD reads by an extra **−7.4%** by amortizing expert loads across multi-token verification steps.

## Controlled Progression Benchmarks

<figure class="research-figure">
  <img src="/assets/img/research/basalt-edge-progression.svg" alt="Basalt-Edge controlled decode throughput progression chart from 6.25 to 103.5 tok/s">
  <figcaption>Controlled decode progression on Mistral 5 Nano (95B MXFP4 MoE): from static <code>O_DIRECT</code> baseline to <code>v0.4.0</code> SLC peak (5.4×) and <code>v0.4.1</code> cooled steady state.</figcaption>
</figure>

Measured on a consumer laptop (**RTX 5070 Ti Laptop 12 GB · Core Ultra 7 255HX · 32 GB DDR5 · Micron 2500 NVMe**) with `basalt-bench`, 64K INT8 KV, `--vision`, 14 CPU workers, seed 42:

| Milestone | `tg conv` | `tg struct` | `tg prose` | `pp16384` | SSD Reads / VRAM Hit | BF16 Fidelity (`basalt-quality-v2`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| Static `O_DIRECT` baseline | `6.25` | `6.30` | `7.75` | `548` | — / `32.9–58.7%` | KLD `0.00314` · Top-1 `98.11%` |
| `edge-v0.1.0` (`O_DIRECT` LRU + `v8` + lazy vision) | `31.1` | `48.8` | `44.9` | `498` | `291.8K` / `67.4%` | KLD `0.00300` · Top-1 `98.09%` |
| `edge-v0.2.0` (Adaptive MTP `L28` + `ext_` 65 + `FIXED_FILE`) | `32.4` | `64.3` | `43.1` | `489` | `134.3K` / `70.9%` | lossless |
| `edge-v0.3.0` (Global DDR5 pool + live L1/L2 excl.) | `32.0` | `79.0` | `47.1` | `487` | `104.3K` / `70.5%` | KLD `0.00296` · Top-1 `98.22%` |
| `edge-v0.4.0` (CQE streaming + `q256` 100% 4K — **SLC peak**) | **`43.9`** | **`103.5`** | **`57.7`** | **`716`** | `105.1K` / `70.2%` | KLD `0.00323` · Top-1 `98.25%` (**5.4×**) |
| **`edge-v0.4.1`** (`q256` cooled steady state, **`--spec 6`**) | **`35.8`** | **`81.6`** | **`48.3`** | — | **`104.2K`** / **`70.3%`** | KLD `0.00332` · Top-1 `98.03%` |

In live interactive sessions (`basalt serve`, native Linux 7.0 `io_uring`), short reasoning chats run at **`46.1 tok/s`** (`1.0 s` TTFT, `~1.7%` SSD misses) and 1,221-token Python coding sessions sustain **`41.8 tok/s`** (**`57 tok/s` peak**, `0.55 s` TTFT).

## Documented Negative Results (Mapping the True Ceiling)

Equally important to what shipped are **four clean ablations that were tested and rejected**—mapping where the actual hardware ceiling sits:

1. **Uncalibrated static pruning (`compact-32g`, 20.5 GiB experts):** Degraded perplexity by **`+43.8%`** (`Top-1 83.96%`). Auditing activation histograms showed **97.91%** of Mistral 5 Nano's 60.8M neurons are strictly live—only the truly dead `2.09%` can be removed losslessly.
2. **Concurrent PCIe + CPU DDR5 expert offloading (`exp/pcie-cpu-hybrid`):** Regressed throughput by **`−6.9%` to `−10.6%`** across all workloads. PCIe DMA contended on the shared DDR5 memory controller, cutting CPU pool bandwidth from `64.9 → 57.3 GB/s` (`−11.7%`) while costing 4 VRAM slots per layer.
3. **Aggressive `ext_` VRAM expansion (`65 → 67` slots/layer):** Reclaiming the 371 MiB post-CUDA-Graph headroom forced dynamic mid-conversation `ext_` shrinks (`67 → 66 → 65`) once KV grew past 7.5K tokens (`struct 79.0 → 74.5 tok/s`).
4. **Speculative cross-layer NVMe prefetch inside CUDA Graphs:** Pre-MoE router evaluation (`~6 µs` on idle GPU) achieved **80.8%** all-expert recall and **76.7%** cold-SSD precision (top-8). However, inter-layer lead time (`0.15–0.35 ms`) is `4–8×` shorter than a cold NVMe read (`1.1–1.5 ms`), so only **`0.1%`** landed in time while `+9.9%–21.7%` extra speculative reads dropped net throughput (`81.9 → 67.6–74.1 tok/s`).

## Build & Run

```bash
# 1. Build (Linux x86-64, NVIDIA Blackwell sm_120, CUDA 13+, GCC 13+)
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --target basalt basalt-bench -j

# 2. Repack official Mistral 5 Nano pack to lossless 4K-aligned v8 (--quantum 256)
python3 tools/convert/compact_mistral5.py \
  Mistral-5-Nano-Preview-MXFP4.basalt \
  -o Mistral-5-Nano-Preview-MXFP4-v8-lossless-q256.basalt \
  --mode lossless --quantum 256 --verify

# 3. Serve interactively (64K INT8 KV, lazy vision, 5-draft MTP)
./bin/basalt serve \
  --model Mistral-5-Nano-Preview-MXFP4-v8-lossless-q256.basalt \
  --vision dynamic --max-context 65536 --kv int8 \
  --pool-workers 14 --vram-reserve-mib 150 --ram-reserve-mib 1024 --open
```

## Full Paper & Source

Read the complete IEEE technical paper—including the MXFP4 dead-neuron audit, 4096 B alignment derivation, NVMe FTL microbenchmarks, and full ablation tables—in [English (PDF)](https://github.com/adrianvidal2/basalt-edge/blob/edge-direct/docs/paper/mistral5_basalt_ieee_en.pdf) or [Spanish (PDF)](https://github.com/adrianvidal2/basalt-edge/blob/edge-direct/docs/paper/mistral5_basalt_ieee.pdf), or explore the C++/CUDA source on [GitHub](https://github.com/adrianvidal2/basalt-edge).
