from collections import Counter
from pathlib import Path
from argparse import ArgumentParser
import json
import re
from openpyxl import load_workbook


def text(value):
    return str(value).strip() if value is not None else ""


def invoices(workbook, period):
    branches = []
    for sheet in workbook:
        for column in range(2, sheet.max_column - 2, 4):
            header = text(sheet.cell(2, column).value)
            if not header.endswith("세금계산서 목록"):
                continue
            key = header.removesuffix("세금계산서 목록").strip()
            rows = []
            for index in range(4, sheet.max_row + 1):
                name, raw, note = (text(sheet.cell(index, column + offset).value) for offset in range(1, 4))
                if not name:
                    continue
                statuses = {"0": "issued", "O": "issued", "○": "issued", "발급": "issued",
                            "대기": "waiting", "분기": "quarter", "계약종료": "ended", "": "unknown"}
                status = statuses.get(raw, "review")
                if status == "review":
                    note = "\n".join(part for part in [raw, note] if part)
                section = ("vendor" if index < 26 else
                           "advertising" if sheet.title == "덕정" and index > 32 else "recurring")
                rows.append({"id": f"iin-{column}-{index}", "name": name, "status": status, "section": section, "note": note})
            branches.append({"id": f"branch-{len(branches)+1}", "name": key + ("" if key.endswith("점") else "점"),
                             "type": "karis" if key == "성수" else "direct" if sheet.title == "직영" else "franchise",
                             "rows": rows})
    if not branches:
        raise ValueError("세금계산서 목록을 찾을 수 없습니다.")
    return {"kind": "invoice", "periods": [{"id": period, "branches": branches}]}


def margins(formulas, values):
    vendors = []
    for sheet in formulas:
        cached = values[sheet.title]
        with_quantity = text(sheet["D3"].value) == "수량"
        cost_column = 5 if with_quantity else 4
        items = []
        for index in range(4, sheet.max_row + 1):
            name, cost = text(sheet.cell(index, 2).value), cached.cell(index, cost_column).value
            if not name or not isinstance(cost, (int, float)):
                continue
            rule = text(sheet.cell(index, cost_column + 1).value)
            multiple = re.fullmatch(r"(\d+(?:\.\d+)?)배", rule)
            markup = re.fullmatch(r"=[A-Z]+\d+\*(\d+(?:\.\d+)?)", rule)
            if multiple:
                mode, rate = "multiplier", float(multiple[1])
            elif markup:
                mode, rate = "markup", float(markup[1]) * 100
            else:
                mode, rate = "price", cached.cell(index, cost_column + 2).value
                if not isinstance(rate, (int, float)):
                    raise ValueError(f"알 수 없는 출고단가: {sheet.title} {index}")
            vat_rule = text(sheet.cell(index, cost_column + 3).value)
            vat = re.fullmatch(r"=[A-Z]+\d+\*(\d+(?:\.\d+)?)", vat_rule)
            if not vat:
                raise ValueError(f"알 수 없는 부가세 수식: {sheet.title} {index}")
            tax = float(vat[1]) * 100
            notes = [text(sheet.cell(index, col).value) for col in range(cost_column+5, sheet.max_column+1)]
            items.append({"id": f"item-{index}", "name": name, "spec": text(sheet.cell(index, 3).value),
                          "quantity": text(sheet.cell(index, 4).value) if with_quantity else "",
                          "cost": cost, "mode": mode, "rate": round(rate, 9), "tax": tax,
                          "note": " · ".join(note for note in notes if note)})
        if items:
            vendors.append({"id": f"supplier-{len(vendors)+1}", "name": sheet.title.strip(), "items": items})
    if not vendors:
        raise ValueError("업체 품목을 찾을 수 없습니다.")
    return {"kind": "margin", "vendors": vendors}


if __name__ == "__main__":
    cli = ArgumentParser(description="엑셀 원본을 앱의 JSON 형식으로 변환합니다.")
    cli.add_argument("kind", choices=["invoice", "margin"])
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--period", default="2026-11")
    options = cli.parse_args()
    source = load_workbook(options.source, data_only=False)
    data = (invoices(source, options.period) if options.kind == "invoice"
            else margins(source, load_workbook(options.source, data_only=True)))
    options.output.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    groups = data["periods"][0]["branches"] if options.kind == "invoice" else data["vendors"]
    print(f"{len(groups)} groups, {sum(len(g.get('rows',g.get('items',[]))) for g in groups)} rows")
