# Pharmafind Standard CSV Format

The one format accepted for CSV uploads **and** for automatic feeds (a feed pull returns exactly this
text). Feed Import validates it and rejects anything else; it never corrects, converts or translates
(constitution "Feed contract", research R-02). This page is also shown in the portal, with a downloadable
template.

## File

- Plain UTF-8 text without a byte-order mark. "CSV UTF-8" or "CSV (comma delimited)" exports are fine.
- At most **4 MB** and at most **10,000 data rows**. File name ends in `.csv`.
- Line ends `\n` or `\r\n`. A final empty line is allowed. No other empty lines.
- Comma separated. There is no quoting: a value containing a comma or a quote is not allowed.

## Header (first line, exact names, any order)

| Column | Required | Meaning |
|---|---|---|
| `catalog_id` | yes | Pharmafind catalog ID, for example `PF-000123` (find it in the portal catalog search) |
| `stock` | yes | Whole number from `0` to `1000000`. `0` means out of stock |
| `price` | yes | US dollars, digits with an optional dot and one or two decimals, greater than `0`, at most `99999.99`. Examples: `5`, `0.10`, `19.99`. Not allowed: `$5`, `1,000.00`, `5.`, `.5`, `3.999`, `1e3`, a leading zero such as `05` |
| `pharmacy_id` | no | The portal shows your pharmacy's ID. If the column is present, **every** row must carry your pharmacy's ID, otherwise the whole file is rejected |

Any other column name, a missing required column or a repeated column rejects the whole file.

## Rows

One product per line. Values are used exactly as written: no spaces around values, no changes of case,
no rounding. A row is rejected (and the rest still saved) when: it has the wrong number of values; a
required value is empty; `catalog_id` is not a known active product (unknown or discontinued); `stock`
or `price` does not follow the rules above; or the same `catalog_id` appears more than once in the file
(all of its rows are rejected).

## Example

```csv
catalog_id,stock,price
PF-000101,24,12.50
PF-000102,0,5
PF-000208,7,0.10
```

## Whole-file rejection reasons shown to staff

Unreadable or not UTF-8; not a CSV file; larger than 4 MB; empty or no data rows; header missing a
required column or with an unknown column; more than 10,000 rows; a `pharmacy_id` that is not yours.
Nothing is saved and the last successful update does not move.

## Summary after an import

Rows accepted, rows rejected, and for each rejected row: its row number (the first data row is row 1),
the column at fault and the reason in plain text. Accepted rows whose values match what is already saved
count as accepted.
