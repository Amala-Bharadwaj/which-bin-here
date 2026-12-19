# Which Bin Here

Live tool: https://amala-bharadwaj.github.io/which-bin-here/

How well it works: https://amala-bharadwaj.github.io/which-bin-here/proof.html

Recycling rules change at the city line. Toronto's official sorting list puts juice boxes and shredded paper in the Blue Bin, while Hawkesbury City Council in New South Wales puts both in the red general waste bin. Which Bin Here tells you the bin your own city wants for anything you type, and it says "not sure" instead of guessing when it cannot tell.

## How it answers

You pick a city and type the item in your hand. If the city's own list has that item (plurals and bracketed notes are ignored when matching), the tool shows the city's answer and the city's instructions. If the list does not have it, a text model trained on the three cities' lists predicts which of four places it belongs in: recycling, organics, garbage, or not a curbside bin. The tool shows that prediction only when the model is at least 75 percent sure. Below that it says "not sure", gives its best guess, and lists the closest items the city does list. Every answer is also checked against the other two cities, and the tool marks the cities where the same item goes somewhere else.

The model is a logistic regression on character n-grams (2 to 4 characters, TF-IDF weighted). Each feature has one shared weight and one extra weight per city, the feature augmentation method from Daume III, "Frustratingly Easy Domain Adaptation" (ACL 2007). This lets a city with a short list borrow from the longer lists for items it does not name, while still following its own rules where they differ. The trained weights are exported to JSON and the model runs in the browser, so there is no server.

## Data

All three answer keys are the cities' own open data.

- Toronto: Waste Wizard lookup table, City of Toronto Open Data, 2,206 items (file dated November 27, 2023). https://open.toronto.ca/dataset/waste-wizard-lookup-table/
- Hawkesbury, New South Wales: Waste Guide Material Search, Hawkesbury City Council, 444 items. https://data.hawkesbury.nsw.gov.au/explore/dataset/hccwastematerialsearch/
- Brisbane, Queensland: What goes in my bins, Brisbane City Council, 294 items. https://data.brisbane.qld.gov.au/explore/dataset/what-goes-in-my-bin/

Each city's categories are mapped to the four places in `model/prepare.py`. For Brisbane, where an item can have several allowed routes, the label is the first kerbside bin the city lists for it. For Hawkesbury, the label is recycling if the city allows the yellow lid bin, then garden organics, then general waste. In both, an item with no kerbside bin is "not a curbside bin".

## Results

Every number below comes from `model/evaluate.py` and is saved in `data/results.json`. The test is five-fold cross-validation grouped by item, so each item is predicted by a model that never saw it or any of its alternate names. This measures the case the model exists for: an item the city does not list.

| City | Items | Most common answer | Other two cities' rules | Closest listed name | Which Bin Here |
|---|---|---|---|---|---|
| Toronto | 2,206 | 42% | 52% | 61% | 69% |
| Hawkesbury | 444 | 53% | 68% | 67% | 74% |
| Brisbane | 294 | 37% | 71% | 53% | 72% |

When the tool answers only at 75 percent confidence or more, it is right on 81 percent of the Toronto items it answers (61 percent of them), 85 percent in Hawkesbury (59 percent answered) and 86 percent in Brisbane (52 percent answered).

Of 132 items that two of the three cities list under the same words, 30 go to a different place in the two cities' own lists.

## Limitations

Toronto's open table was exported in November 2023, so any rule the city changed later is not reflected until the table is updated. On items no city lists, about one in five answers the tool does give is still wrong. The four-way mapping hides some detail, such as Brisbane's container refund points, which the city's own instruction text still shows.

## Run it yourself

```
pip install pandas scikit-learn
cd model
python prepare.py
python evaluate.py
python export.py
```

`prepare.py` builds `data/items.jsonl` from the raw city files in `data/raw`, `evaluate.py` writes `data/results.json`, and `export.py` trains the final model on all items and writes the browser files to `docs/data`. Serve the `docs` folder with any static web server to use the tool locally.
