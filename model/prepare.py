import json
import re
from pathlib import Path

import pandas as pd

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"
OUT = Path(__file__).resolve().parents[1] / "data"

TORONTO = {
    "blue bin": "recycling",
    "green bin": "organics",
    "yard waste": "organics",
    "christmas tree": "organics",
    "garbage bin": "garbage",
    "garbage": "garbage",
    "oversized item": "garbage",
}
BRISBANE = {"yellow bin": "recycling", "green bin": "organics", "red bin": "garbage"}


def clean(text):
    text = re.sub(r"\s+", " ", str(text)).strip()
    return text


def toronto():
    rows = []
    for rec in json.load(open(RAW / "toronto.json", encoding="utf-8")):
        label = TORONTO.get(rec["category"].strip().lower(), "drop-off")
        names = [clean(n) for n in rec["item"].split("/") if clean(n)]
        for name in names:
            rows.append({
                "city": "toronto",
                "group": "TO-" + rec["id"],
                "name": name,
                "display": clean(rec["item"]),
                "label": label,
                "detail": rec["category"].strip(),
                "advice": " ".join(clean(re.sub("<[^>]+>", " ", i)) for i in rec["instructions"]),
            })
    return rows


def brisbane():
    rows = []
    df = pd.read_csv(RAW / "brisbane.csv")
    for _, r in df.iterrows():
        options = [str(o).strip() for o in [r.option_1, r.option_2, r.option_3] if not pd.isna(o)]
        bins = [BRISBANE[o.lower()] for o in options if o.lower() in BRISBANE]
        label = bins[0] if bins else "drop-off"
        advice = "" if pd.isna(r.published_note) else clean(r.published_note)
        rows.append({
            "city": "brisbane",
            "group": f"BN-{r['index']}",
            "name": clean(r.item_name),
            "display": clean(r.item_name),
            "label": label,
            "detail": ", then ".join(options),
            "advice": advice,
        })
    return rows


def hawkesbury():
    rows = []
    df = pd.read_csv(RAW / "hawkesbury.csv")
    df = df[df["item"].notna() & ~df["item"].str.startswith("Alert Message")]
    for i, r in df.iterrows():
        if not pd.isna(r.recycle):
            label, advice = "recycling", r.recycle
        elif not pd.isna(r.green_waste):
            label, advice = "organics", r.green_waste
        elif not pd.isna(r.general_waste):
            label, advice = "garbage", r.general_waste
        else:
            label = "drop-off"
            advice = r.other_information if not pd.isna(r.other_information) else r.no_custom_msg
        keywords = [] if pd.isna(r.keywords) else [clean(k) for k in str(r.keywords).split(",") if clean(k)]
        rows.append({
            "city": "hawkesbury",
            "group": f"HK-{i}",
            "name": clean(r["item"]),
            "display": clean(r["item"]),
            "label": label,
            "detail": {"recycling": "Yellow lid recycling bin", "organics": "Green lid garden organics bin",
                       "garbage": "Red lid general waste bin", "drop-off": "Not in any kerbside bin"}[label],
            "advice": "" if pd.isna(advice) else clean(advice),
            "keywords": keywords,
        })
    return rows


if __name__ == "__main__":
    rows = toronto() + brisbane() + hawkesbury()
    df = pd.DataFrame(rows)
    df["keywords"] = df["keywords"].apply(lambda k: k if isinstance(k, list) else [])
    df.to_json(OUT / "items.jsonl", orient="records", lines=True, force_ascii=False)
    print(df.groupby(["city", "label"]).size().unstack(fill_value=0))
    print(df.groupby("city").group.nunique())
