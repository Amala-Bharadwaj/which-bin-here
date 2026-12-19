import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse import hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parents[1]
CITIES = ["toronto", "hawkesbury", "brisbane"]
LABELS = ["recycling", "organics", "garbage", "drop-off"]
SEED = 0


def vectorizer():
    return TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True, min_df=1, lowercase=True)


def augment(X, cities, city_list):
    """Shared copy of every feature plus one copy per city (Daume III, 2007)."""
    blocks = [X]
    for c in city_list:
        mask = (cities == c).astype(float)
        blocks.append(X.multiply(mask[:, None]))
    return hstack(blocks).tocsr()


def fit_lr(X, y):
    return LogisticRegression(C=10, max_iter=3000).fit(X, y)


def nearest_name(train_names, train_labels, test_names):
    vec = vectorizer().fit(list(train_names) + list(test_names))
    A, B = vec.transform(train_names), vec.transform(test_names)
    sims = (B @ A.T).toarray()
    idx = sims.argmax(1)
    return np.array(train_labels)[idx], sims.max(1)


def run():
    df = pd.read_json(ROOT / "data" / "items.jsonl", lines=True)
    df["text"] = df.name.str.lower()
    rng = np.random.default_rng(SEED)
    results = {"within_city": {}, "cross_city": {}, "abstain": {}, "disagreements": []}
    oof = []

    for city in CITIES:
        own = df[df.city == city].reset_index(drop=True)
        other = df[df.city != city]
        n_groups = own.group.nunique()
        gkf = GroupKFold(n_splits=5, shuffle=True, random_state=SEED)
        preds = {k: np.empty(len(own), dtype=object) for k in ["majority", "nearest", "own", "other", "pooled", "adapted"]}
        prob_adapted = np.zeros(len(own))
        for tr, te in gkf.split(own, groups=own.group):
            train_own, test = own.iloc[tr], own.iloc[te]
            preds["majority"][te] = train_own.label.mode()[0]
            preds["nearest"][te] = nearest_name(train_own.text, train_own.label, test.text)[0]

            vec = vectorizer().fit(pd.concat([train_own.text, other.text]))
            m = fit_lr(vec.transform(train_own.text), train_own.label)
            preds["own"][te] = m.predict(vec.transform(test.text))

            m = fit_lr(vec.transform(other.text), other.label)
            preds["other"][te] = m.predict(vec.transform(test.text))

            train_all = pd.concat([train_own, other])
            m = fit_lr(vec.transform(train_all.text), train_all.label)
            preds["pooled"][te] = m.predict(vec.transform(test.text))

            Xa = augment(vec.transform(train_all.text), train_all.city.values, CITIES)
            m = fit_lr(Xa, train_all.label)
            Xt = augment(vec.transform(test.text), test.city.values, CITIES)
            p = m.predict_proba(Xt)
            preds["adapted"][te] = m.classes_[p.argmax(1)]
            prob_adapted[te] = p.max(1)

        acc = {k: float((v == own.label.values).mean()) for k, v in preds.items()}
        results["within_city"][city] = {"rows": len(own), "items": int(n_groups), **acc}
        part = own[["city", "group", "name", "label"]].copy()
        part["pred"] = preds["adapted"]
        part["conf"] = prob_adapted
        part["other_pred"] = preds["other"]
        oof.append(part)

    oof = pd.concat(oof, ignore_index=True)
    for city in CITIES:
        sub = oof[oof.city == city]
        curve = []
        for t in np.round(np.arange(0.30, 0.96, 0.05), 2):
            ans = sub[sub.conf >= t]
            curve.append({"threshold": float(t), "answered": float(len(ans) / len(sub)),
                          "accuracy": float((ans.pred == ans.label).mean()) if len(ans) else None})
        results["abstain"][city] = curve

    for src in CITIES:
        for dst in CITIES:
            if src == dst:
                continue
            a, b = df[df.city == src], df[df.city == dst]
            vec = vectorizer().fit(pd.concat([a.text, b.text]))
            m = fit_lr(vec.transform(a.text), a.label)
            pred = m.predict(vec.transform(b.text))
            results["cross_city"][f"{src}->{dst}"] = float((pred == b.label.values).mean())

    pairs = []
    for c1, c2 in [("toronto", "hawkesbury"), ("toronto", "brisbane"), ("hawkesbury", "brisbane")]:
        a, b = df[df.city == c1], df[df.city == c2]
        vec = TfidfVectorizer(analyzer="word", lowercase=True).fit(pd.concat([a.text, b.text]))
        sims = (vec.transform(b.text) @ vec.transform(a.text).T).toarray()
        for j, i in enumerate(sims.argmax(1)):
            if sims[j, i] >= 0.999:
                ra, rb = a.iloc[i], b.iloc[j]
                pairs.append({"a_city": c1, "b_city": c2, "a_name": ra["name"], "b_name": rb["name"],
                              "a_label": ra.label, "b_label": rb.label, "same": bool(ra.label == rb.label)})
    pairs = pd.DataFrame(pairs).drop_duplicates(["a_city", "b_city", "b_name"])
    results["matched_pairs"] = {
        f"{c1}-{c2}": {"pairs": int(len(g)), "disagree": int((~g.same).sum())}
        for (c1, c2), g in pairs.groupby(["a_city", "b_city"])
    }
    results["disagreements"] = pairs[~pairs.same].to_dict("records")
    (ROOT / "data" / "results.json").write_text(json.dumps(results, indent=1), encoding="utf-8")
    oof.to_csv(ROOT / "data" / "heldout_predictions.csv", index=False)
    print(json.dumps({k: results[k] for k in ["within_city", "cross_city", "matched_pairs"]}, indent=1))
    print(pd.DataFrame(results["disagreements"])[["a_name", "a_label", "b_city", "b_label"]].to_string())


if __name__ == "__main__":
    run()
