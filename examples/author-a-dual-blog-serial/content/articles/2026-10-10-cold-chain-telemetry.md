---
title: "Cold-Chain Telemetry & Delta Builds"
date: 2026-10-10
type: "Essay"
tags: ["Systems", "Python"]
summary: "How deterministic hashing avoids overwriting static media."
---

Every static asset pipeline benefits from content-addressed hashing.

:::accordion[Design Rationale]{variant="thought" badge="NOTE"}
Keeping media immutable on the CDN saves bandwidth and preserves edge caches.
:::

```python {title="hasher.py" linenos=true}
import hashlib

def digest_bytes(data: bytes) -> str:
    # >>> accordion: Internal normalization helper
    normalized = data.strip()
    # <<< accordion
    return hashlib.sha256(normalized).hexdigest()
```

```mermaid
graph LR
  Source --> HashCheck
  HashCheck -->|Unchanged| SkipWrite
  HashCheck -->|Changed| AtomicWrite
```
