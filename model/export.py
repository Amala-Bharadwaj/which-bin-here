import json
from pathlib import Path

import numpy as np
import pandas as pd

from evaluate import CITIES, LABELS, augment, fit_lr, vectorizer

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "docs" / "data"


def main():
    df = pd.read_json(ROOT / "data" / "items.jsonl", lines=True)
    df["text"] = df.name.str.lower()
    vec = vectorizer().fit(df.text)
    X = augment(vec.transform(df.text), df.city.values, CITIES)
    m = fit_lr(X, df.label)
    order = [list(m.classes_).index(l) for l in LABELS]
    n = len(vec.vocabulary_)
    coef = m.coef_[order]
    shared = coef[:, :n]
    weights = {}
    for k, city in enumerate(CITIES):
        w = shared + coef[:, n * (k + 1): n * (k + 2)]
        weights[city] = w
    keep = np.where(np.max([np.abs(w).max(0) for w in weights.values()], axis=0) >= 0)[0]
    inv = {i: g for g, i in vec.vocabulary_.items()}
    model = {
        "labels": LABELS,
        "ngram": [2, 4],
        "vocab": {inv[i]: j for j, i in enumerate(keep)},
        "idf": [round(float(vec.idf_[i]), 4) for i in keep],
        "intercept": {c: [round(float(m.intercept_[o]), 4) for o in order] for c in CITIES},
        "weights": {c: [[round(float(w[l, i]), 3) for i in keep] for l in range(len(LABELS))] for c, w in weights.items()},
    }
    WEB.mkdir(parents=True, exist_ok=True)
    (WEB / "model.json").write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")

    items = df.drop_duplicates(["city", "name"])[["city", "group", "name", "display", "label", "detail", "advice"]]
    (WEB / "items.json").write_text(items.to_json(orient="records", force_ascii=False), encoding="utf-8")

    checks = ["coffee pod", "pizza box", "styrofoam cooler", "aa batteries", "banana peel", "milk carton"]
    Xc = augment(vec.transform(checks * 3), np.repeat(CITIES, len(checks)), CITIES)
    p = m.predict_proba(Xc)[:, order]
    ref = [{"text": t, "city": c, "probs": [round(float(v), 4) for v in row]}
           for (c, t), row in zip([(c, t) for c in CITIES for t in checks], p)]
    (ROOT / "model" / "js_check.json").write_text(json.dumps(ref, indent=1), encoding="utf-8")
    print("features kept", len(keep), "of", n)
    print("model.json KB", (WEB / "model.json").stat().st_size // 1024, "items.json KB", (WEB / "items.json").stat().st_size // 1024)


if __name__ == "__main__":
    main()
