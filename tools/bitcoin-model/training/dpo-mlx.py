import json
import os
import sys
from pathlib import Path
from typing import Optional

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
from mlx.utils import tree_flatten
from mlx_lm import load


def encode_pair(tokenizer, prompt_messages, response_text, max_length):
    prompt_ids = tokenizer.apply_chat_template(
        prompt_messages, add_generation_prompt=True
    )
    full_ids = tokenizer.apply_chat_template(
        [*prompt_messages, {"role": "assistant", "content": response_text}],
        add_generation_prompt=False,
    )
    if len(full_ids) > max_length:
        full_ids = full_ids[:max_length]
    prompt_len = min(len(prompt_ids), max(0, len(full_ids) - 1))
    return full_ids, prompt_len


def sequence_logprob(model, token_ids, prompt_len):
    ids = mx.array([token_ids], dtype=mx.int32)
    logits = model(ids[:, :-1])
    log_probs = logits - mx.logsumexp(logits, axis=-1, keepdims=True)
    targets = ids[:, 1:]
    gathered = mx.take_along_axis(log_probs, targets[:, :, None], axis=-1).squeeze(-1)
    start = max(0, prompt_len - 1)
    resp_lp = gathered[:, start:]
    return mx.sum(resp_lp)


def main():
    if len(sys.argv) < 5:
        print(
            "Usage: dpo-mlx.py <base_model> <adapter_in> <dpo_jsonl> <adapter_out> [steps] [beta] [lr]",
            file=sys.stderr,
        )
        sys.exit(2)

    base_model = sys.argv[1]
    adapter_in = sys.argv[2]
    dpo_jsonl = sys.argv[3]
    adapter_out = Path(sys.argv[4])
    steps = int(sys.argv[5]) if len(sys.argv) > 5 else 80
    beta = float(sys.argv[6]) if len(sys.argv) > 6 else 0.1
    lr = float(sys.argv[7]) if len(sys.argv) > 7 else 5e-6
    max_length = 2048

    pairs = []
    with open(dpo_jsonl, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                pairs.append(json.loads(line))

    if not pairs:
        raise RuntimeError(f"No DPO pairs found in {dpo_jsonl}")

    print(
        f"[dpo] Loading base={base_model} adapter={adapter_in} ({len(pairs)} pairs, steps={steps}, beta={beta}, lr={lr})",
        flush=True,
    )
    policy, tokenizer = load(base_model, adapter_path=adapter_in)
    ref_model, _ = load(base_model, adapter_path=adapter_in)
    ref_model.freeze()

    policy.freeze()
    for name, module in policy.named_modules():
        if hasattr(module, "lora_a") and hasattr(module, "lora_b"):
            module.unfreeze(keys=["lora_a", "lora_b"], recurse=False)

    encoded = []
    for item in pairs:
        c_ids, c_plen = encode_pair(tokenizer, item["prompt"], item["chosen"], max_length)
        r_ids, r_plen = encode_pair(tokenizer, item["prompt"], item["rejected"], max_length)
        ref_c = float(sequence_logprob(ref_model, c_ids, c_plen).item())
        ref_r = float(sequence_logprob(ref_model, r_ids, r_plen).item())
        encoded.append((c_ids, c_plen, r_ids, r_plen, ref_c, ref_r))

    del ref_model
    mx.clear_cache()

    optimizer = optim.AdamW(learning_rate=lr)

    def dpo_loss(model, c_ids, c_plen, r_ids, r_plen, ref_c, ref_r):
        pol_c = sequence_logprob(model, c_ids, c_plen)
        pol_r = sequence_logprob(model, r_ids, r_plen)
        c_tokens = max(1, len(c_ids) - c_plen)
        r_tokens = max(1, len(r_ids) - r_plen)
        # Length-normalized DPO + SFT anchor on chosen keeps JSON formatting crisp
        margin = beta * (((pol_c - ref_c) / c_tokens) - ((pol_r - ref_r) / r_tokens))
        sft_anchor = -0.1 * (pol_c / c_tokens)
        return -nn.log_sigmoid(margin) + sft_anchor

    loss_and_grad = nn.value_and_grad(policy, dpo_loss)

    losses = []
    for step in range(steps):
        c_ids, c_plen, r_ids, r_plen, ref_c, ref_r = encoded[step % len(encoded)]
        loss, grads = loss_and_grad(policy, c_ids, c_plen, r_ids, r_plen, ref_c, ref_r)
        optimizer.update(policy, grads)
        mx.eval(policy.parameters(), optimizer.state, loss)
        losses.append(float(loss.item()))
        if (step + 1) % 20 == 0 or step == 0 or step == steps - 1:
            avg = sum(losses[-20:]) / len(losses[-20:])
            print(f"[dpo] step {step + 1}/{steps} loss={avg:.4f}", flush=True)

    adapter_out.mkdir(parents=True, exist_ok=True)
    # Save adapter weights + copy adapter_config.json
    trainable = dict(
        (k, v)
        for k, v in tree_flatten(policy.trainable_parameters())
    )
    mx.save_safetensors(str(adapter_out / "adapters.safetensors"), trainable)
    src_cfg = Path(adapter_in) / "adapter_config.json"
    if src_cfg.exists():
        (adapter_out / "adapter_config.json").write_text(
            src_cfg.read_text(encoding="utf-8"), encoding="utf-8"
        )
    print(f"[dpo] Saved DPO adapter to {adapter_out}", flush=True)


if __name__ == "__main__":
    main()
