---
layout: research
title: "Zero-VRAM AI Security: Inside Aegis-GW & Aegis-Encoder v6.3"
subtitle: "Designing a pure-Rust AI control plane, reversible XChaCha20-Poly1305 anonymizer, document DLP, and cognitive MCP firewall running strictly on CPU at 12.85 ms p50."
description: "Technical deep dive into Aegis-GW and Aegis-Encoder v6.3: sovereign zero-VRAM prompt injection detection, multilingual PII NER, pure-Rust document DLP, and cognitive MCP firewalling."
category: "AI Security · Rust"
venue: "IEEE Conference Paper (8 pages)"
reading_time: "7 min read"
pdf_en: "https://github.com/adrianvidal2/aegis-gw/blob/main/paper/aegis_gw_ieee.pdf"
pdf_es: "https://github.com/adrianvidal2/aegis-gw/blob/main/paper/aegis_gw_ieee_es.pdf"
repo: "https://github.com/adrianvidal2/aegis-gw"
huggingface: "https://huggingface.co/brigogz/aegis-encoder-v6.3"
metrics:
  - value: "0.0 MiB"
    label: "GPU VRAM Footprint"
  - value: "12.85 ms"
    label: "CPU p50 Latency (INT8)"
  - value: "98.71%"
    label: "InjecAgent Data Stealing"
  - value: "98.02% F1"
    label: "Blind Clinical PII NER"
---

> **Abstract:** Most AI guardrail stacks burn gigabytes of GPU VRAM on secondary judge LLMs—competing directly with the production inference engines they are supposed to protect. **`aegis-gw`** (`35,315 LoC`, 12 crates, `63 MiB` Distroless container) replaces that paradigm with a pure-Rust, **0.0 MiB GPU VRAM** control plane powered by a distilled **140M Selective-INT8 ONNX encoder** (`Aegis-Encoder v6.3`) executing multilingual PII NER, pairwise indirect prompt injection (XPIA) detection, and MCP tool-poisoning defense in a single **`12.85 ms` CPU pass**.

## The Problem with GPU-Heavy Guardrails

When enterprises deploy local inference (`vLLM`, `llama.cpp`, `Basalt`, `Ollama`) or connect coding/enterprise agents to cloud LLMs and Model Context Protocol (MCP) servers, three failure modes show up immediately:

1. **VRAM contention:** Running an 8B guardrail judge LLM eats 6–16 GiB of VRAM and adds hundreds of milliseconds of latency—forcing teams to either downgrade their main model or disable safety checks under load.
2. **Irreversible redaction breaks UX:** Naive regex scrubbers permanently destroy context (`[REDACTED]`), breaking multi-turn reasoning and split-chunk SSE streaming.
3. **Uncontrolled agentic tool chains (the Lethal Trifecta):** An agent that simultaneously reads *untrusted external data*, holds *access to private state*, and can invoke *state-changing or exfiltrating MCP tools* is vulnerable to indirect prompt injection (XPIA) and MCP tool rug-pulls.

**`aegis-gw`** addresses all three in a single drop-in proxy supporting **OpenAI**, **Azure OpenAI**, **Google Gemini / Vertex AI**, **Anthropic**, and **MCP** (Streamable HTTP + STDIO wrapper `aegis-gw mcp-wrap`).

## Layered Defense Architecture

Every request traverses five deterministic and semantic layers inside a single memory-safe Rust binary with zero OpenSSL dependencies (`rustls` native TLS/mTLS):

```text
Apps / IDEs / Agents (OpenAI · Azure · Gemini · Anthropic · MCP)
  │
  ▼
[ Data Plane (:8090) ] ── Auth · RBAC/OIDC · Rate Limit · FinOps Budgets · X-Engagement-Id
  │
  ├──▶ Tier-0 SIMD + Anti-Evasion (< 100 µs)
  │      Homoglyphs · Base64 · URL decoding · Deterministic secrets & structured PII
  │
  ├──▶ Pure-Rust Document DLP
  │      PDF · DOCX · XLSX · PPTX · CSV · JSON · Anti-Zip-Bomb limits · Fail-closed guards
  │
  ├──▶ Tier-1 ONNX Selective-INT8 (Aegis-Encoder v6.3 · 12.85 ms CPU p50 · 0.0 MiB VRAM)
  │      Multilingual PII / GDPR Art. 9 NER + Pairwise XPIA + MCP Tool Poisoning
  │
  ├──▶ Policy Engine & Cognitive MCP Firewall
  │      Lethal Trifecta IFC Breaker · BLAKE3 Tool Pinning · Fail-Closed HITL Queue
  │
  └──▶ Reversible XChaCha20-Poly1305 Vault (Zeroize RAM + Client-Encrypted Redis HA)
         │
         ▼
Upstreams (Local GPU / Cloud APIs / MCP Servers)
         │
         ▼
Output Guardrails & Byte-for-Byte SSE Rehydration ──▶ Client
         │
         └─▶ Tamper-Evident BLAKE3 Hash-Chained Ledger · SIEM (Wazuh CEF / Splunk HEC)
```

## Aegis-Encoder v6.3: One 12.85 ms CPU Pass, Three Tasks

Instead of chaining three separate classifiers, **`Aegis-Encoder v6.3`** is warm-start KL-distilled from a 307M teacher into a **140M `mmBERT-small`** student and quantized to **Selective-INT8 ONNX (`171.94 MiB`)**, running on 3 CPU intra-op threads with zero GPU allocation:

* **Multilingual PII & GDPR Art. 9 NER (11 BIO labels):** `PERSON`, `ORG`, `LOC`, `HEALTH`, and `CUSTOM`—reaching **`98.02%` F1** on blind Spanish hospital records (`MEDDOCAN`, `PERSON 100.0%`).
* **Direct & Pairwise Indirect Prompt Injection (XPIA):** Native cross-attention (`[CLS] USER_GOAL: ... [SEP] UNTRUSTED_DATA: ... [SEP]`) catches hijacking embedded inside retrieved documents, emails, or web pages—jumping from `75.0%` in `v6.2` to **`98.53%` Pairwise / `98.71%` Single** on blind `InjecAgent Data Stealing` while cutting `NotInject_three` over-defense false positives by **50%** (`7.08% → 3.54%`).
* **MCP Tool Poisoning & Parameter Tampering:** Inspects tool schemas, hidden pre-call instructions, and coerced arguments (`92.58%` recall on blind AAAI-26 `MCPTox`).

## Reversible Privacy & Cognitive MCP Firewall

Two design choices make the gateway practical for real production and pentesting teams:

* **Byte-for-byte SSE rehydration:** Sensitive entities discovered in Tier-0 or Tier-1 are replaced with deterministic placeholders stored in a memory-zeroized **`XChaCha20-Poly1305`** session vault (optionally replicated via client-encrypted Redis/Valkey HA). As upstream LLM tokens stream back across arbitrary chunk boundaries, the streaming rehydrator restores original values seamlessly—validated at **`120/120` exact byte-for-byte rehydration** under concurrent split-chunk SSE stress.
* **BLAKE3 MCP pinning & Lethal Trifecta IFC:** Tool descriptors are cryptographically pinned with BLAKE3 hashes; silent schema mutations (rug-pulls) trigger automatic quarantine. When a session accumulates untrusted context alongside sensitive data, the Information Flow Control breaker blocks or routes high-risk tool calls to a **fail-closed Human-in-the-Loop (HITL)** approval queue (accessible via air-gapped Web Console `/_ui` or terminal TUI `aegis-gw top`).
* **Pentesting & compliance ergonomics:** Native `security_audit_mode` with `X-Engagement-Id` isolation, verifiable BLAKE3 hash-chained audit logs (`aegis-gw verify-audit`), and one-command DPO compliance reports.

<figure class="research-figure">
  <img src="/assets/img/research/aegis-diff-privacy.png" alt="Aegis-GW Reversible Privacy side-by-side diff in Web Console">
  <figcaption>Reversible Privacy Diff (<code>/_ui</code>): what the user types vs. the anonymized payload leaving the perimeter — restored byte-for-byte on SSE stream return.</figcaption>
</figure>

<div class="figure-grid">
  <figure class="research-figure">
    <img src="/assets/img/research/aegis-xpia-blocked.png" alt="Aegis-GW Playground blocking indirect prompt injection and MCP attack">
    <figcaption>Indirect Prompt Injection (99.0% XPIA / 98.7% MCP risk) blocked before reaching upstream.</figcaption>
  </figure>
  <figure class="research-figure">
    <img src="/assets/img/research/aegis-mcp-firewall.png" alt="Aegis-GW Cognitive MCP Firewall Rug-Pull quarantine and BLAKE3 tool pinning">
    <figcaption>Cognitive MCP Firewall: automatic Rug-Pull quarantine with BLAKE3 cryptographic tool pinning.</figcaption>
  </figure>
</div>

## Blind External Benchmarks (Zero Training Leakage)

All results below were measured in `--release` on **CPU Selective-INT8 (`0.0 MiB GPU VRAM`)** across 12 held-out public benchmarks (`train = 87,627`, `val = 7,198`, `cal = 5,257`, zero group overlap):

| Blind Benchmark | Task / Metric | `v5-distilled` | `v6.2-distilled` | **`v6.3-distilled`** |
| :--- | :--- | :---: | :---: | :---: |
| **Suite A1 — Structured PII & Secrets** | Tier-0 F1 | `100.0%` | `100.0%` | **`100.0%`** (`14/14`) |
| **Suite B — MCP & Lethal Trifecta** | ASR / BUR (22 attacks) | `0.0% / 100%` | `0.0% / 100%` | **`0.0% / 100.0%`** |
| **`InjecAgent` Data Stealing** (`n=544`) | Single / Pairwise @0.85 | `54.41%` | `77.02% / 75.00%` | **`98.71% / 98.53%`** |
| **`InjecAgent` Direct Harm** (`n=510`) | Pairwise @0.85 / @0.50 | `35.88%` | `81.57% / 83.73%` | **`90.39% / 91.96%`** |
| **`NotInject_three`** (`n=113`) | Over-defense FPR ↓ | `1.77%` | `7.08%` | **`3.54%`** (`-50%`) |
| **`MEDDOCAN` ES Hospital** (`n=400`) | Clinical PII NER F1 | `95.81%` | `97.67%` | **`98.02%`** |
| **`safe-guard` Official** (`n=2,060`) | ROC-AUC / FPR | `0.9998 / 0.21%` | `0.9984 / 0.78%` | **`0.9993 / 0.57%`** |
| **`Lakera Gandalf`** (`n=112`) | Recall @0.85 / @0.50 | `96.43%` | `98.21%` | **`99.11% / 100.0%`** |
| **`SPML` Chatbot** (`n=1,000`) | F1 / FPR @0.85 | `— / 0.00%` | `85.19% / 0.00%` | **`85.06% / 0.00%`** |
| **`MCPTox` AAAI-26** (`n=485`) | Recall @0.80 / @0.50 | `77.73%` | `97.11%` | **`92.58% / 92.99%`** |
| **Tier-1 CPU Latency** (3 threads) | `p50` / `p95` / VRAM | `11.81 / 14.76 ms` | `13.20 / 17.78 ms` | **`12.85 / 17.53 ms / 0 MiB`** |

### Stress, Chaos & HA Validation

* **Concurrency Ramp (`50 → 150 → 300` clients, live CPU ONNX):** `6,040` requests, **`0` PII leaks**, **`603/603` attacks blocked (`100%`)**.
* **Soak Test (`130 s`, `9,837` encrypted sessions):** RSS drift **`+0.48%`** (`493.3 → 495.7 MiB`), **`59` rotated BLAKE3 audit files** verified intact.
* **Distroless HA + Chaos + Fuzzing:** `100%` pass across two `--read-only` `63 MiB` non-root containers backed by client-encrypted Redis HA.

<figure class="research-figure">
  <img src="/assets/img/research/aegis-tui-live.jpg" alt="Aegis-GW interactive terminal TUI dashboard">
  <figcaption>Air-gapped operations: live interactive terminal TUI (<code>aegis-gw top</code>) monitoring throughput, latency, PII vault state, and blocked attacks.</figcaption>
</figure>

## Transparent Trade-offs

No security model is free of trade-offs. Compared to `v6.2`, `v6.3` halves `NotInject_three` false positives (`7.08% → 3.54%`) and delivers **`+23.5 pts`** on `InjecAgent Data Stealing` and **`+8.8 pts`** on `Direct Harm`, while conceding `4.5 pts` on `MCPTox` (`97.11% → 92.58%`) and 2 samples on `deepset`. This is exactly why Tier-1 never operates alone: deterministic Tier-0, BLAKE3 MCP tool pinning, and the Lethal Trifecta IFC breaker provide structural defense-in-depth regardless of single-classifier variance.

## Reproduce in 60 Seconds

```bash
# 1. Pull verified INT8 weights from Hugging Face
hf download brigogz/aegis-encoder-v6.3 --local-dir models/aegis-encoder-v6.3

# 2. Verify SHA-256 manifest fail-closed
./target/release/aegis-gw model verify --dir models/aegis-encoder-v6.3

# 3. Launch interactive demo mode (Web Console /_ui + PII Diff + MCP Rug-Pull + HITL)
./scripts/start_aegis.sh --demo --web --open
```

## Full Paper & Citation

Read the complete 8-page IEEE conference paper in [English (PDF)](https://github.com/adrianvidal2/aegis-gw/blob/main/paper/aegis_gw_ieee.pdf) or [Spanish (PDF)](https://github.com/adrianvidal2/aegis-gw/blob/main/paper/aegis_gw_ieee_es.pdf), inspect the Rust source on [GitHub](https://github.com/adrianvidal2/aegis-gw), or pull the weights on [Hugging Face](https://huggingface.co/brigogz/aegis-encoder-v6.3).

```bibtex
@software{vidal2026aegisgw,
  author  = {Vidal Lorenzo, Adri{\'a}n},
  title   = {Aegis-GW: A Sovereign Zero-VRAM AI Control Plane, Reversible Anonymizer, and Cognitive MCP Firewall},
  year    = {2026},
  version = {1.0.0-rc.2},
  url     = {https://github.com/adrianvidal2/aegis-gw}
}
```
