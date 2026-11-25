#!/usr/bin/env python3
"""Generate a styled, multi-sheet XLSX business analytics workbook from snapshot JSON."""

import json
import sys
import zipfile
from html import escape
from pathlib import Path

SNAPSHOT_DEFAULT = Path(
    "/home/asus/.gemini/antigravity/brain/7aeb5289-0e3b-4d1a-9999-8d3c7d63b053/scratch/analytics_snapshot.json"
)
OUTPUT_DEFAULT = Path("/home/asus/Desktop/MY_Projects/Gigabyte-shop/Gigabayte_Biznes_Hisobot.xlsx")


def col_letter(idx: int) -> str:
    s = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        s = chr(65 + rem) + s
    return s


def safe_str(val: object) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        s = "'" + s
    return escape(s)


def build_styles_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="13"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5C242"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E40AF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>"""


def make_sheet_xml(
    title: str,
    headers: list[str],
    rows: list[list[object]],
    col_types: list[str],
    sum_cols: list[int] | None = None,
    freeze_header: bool = True,
) -> str:
    # style 0=text, 1=title, 2=header, 3=int, 4=dec, 5=total_int, 6=total_dec
    widths = [max(len(h) + 4, 12) for h in headers]
    for r in rows[:200]:
        for i, v in enumerate(r):
            widths[i] = min(max(widths[i], len(str(v or "")) + 3), 44)

    cols_xml = "".join(
        f'<col min="{i+1}" max="{i+1}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(widths)
    )

    xml_rows = []
    # Row 1: Title banner
    xml_rows.append(
        f'<row r="1" ht="24" customHeight="1">'
        f'<c r="A1" t="inlineStr" s="1"><is><t>{safe_str(title)}</t></is></c>'
        f"</row>"
    )
    # Row 2: Blank spacer
    xml_rows.append('<row r="2"/>')
    # Row 3: Headers
    hdr_cells = "".join(
        f'<c r="{col_letter(c)}3" t="inlineStr" s="2"><is><t>{safe_str(h)}</t></is></c>'
        for c, h in enumerate(headers)
    )
    xml_rows.append(f'<row r="3" ht="22" customHeight="1">{hdr_cells}</row>')

    data_start = 4
    for r_idx, row in enumerate(rows):
        r_num = data_start + r_idx
        cells = []
        for c_idx, val in enumerate(row):
            ref = f"{col_letter(c_idx)}{r_num}"
            ctype = col_types[c_idx]
            if ctype in ("int", "dec") and isinstance(val, (int, float)):
                style = 3 if ctype == "int" else 4
                cells.append(f'<c r="{ref}" t="n" s="{style}"><v>{val}</v></c>')
            elif isinstance(val, str) and val.startswith("="):
                style = 3 if ctype == "int" else 4 if ctype == "dec" else 0
                cells.append(f'<c r="{ref}" s="{style}"><f>{escape(val[1:])}</f></c>')
            else:
                cells.append(f'<c r="{ref}" t="inlineStr" s="0"><is><t>{safe_str(val)}</t></is></c>')
        xml_rows.append(f'<row r="{r_num}">{"".join(cells)}</row>')

    if sum_cols and rows:
        tot_row = data_start + len(rows)
        tot_cells = []
        for c_idx in range(len(headers)):
            ref = f"{col_letter(c_idx)}{tot_row}"
            if c_idx == 0:
                tot_cells.append(
                    f'<c r="{ref}" t="inlineStr" s="5"><is><t>JAMI</t></is></c>'
                )
            elif c_idx in sum_cols:
                col_l = col_letter(c_idx)
                style = 5 if col_types[c_idx] == "int" else 6
                tot_cells.append(
                    f'<c r="{ref}" s="{style}"><f>SUM({col_l}{data_start}:{col_l}{tot_row-1})</f></c>'
                )
            else:
                tot_cells.append(f'<c r="{ref}" t="inlineStr" s="5"><is><t></t></is></c>')
        xml_rows.append(f'<row r="{tot_row}">{"".join(tot_cells)}</row>')

    sheet_views = (
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/>'
        "</sheetView></sheetViews>"
        if freeze_header
        else '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
    )
    merge_end = col_letter(max(0, len(headers) - 1))
    merge_xml = f'<mergeCells count="1"><mergeCell ref="A1:{merge_end}1"/></mergeCells>'

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"{sheet_views}"
        f"<cols>{cols_xml}</cols>"
        f'<sheetData>{"".join(xml_rows)}</sheetData>'
        f"{merge_xml}"
        "</worksheet>"
    )


def generate_xlsx(snapshot_path: Path, output_path: Path) -> None:
    data = json.loads(snapshot_path.read_text(encoding="utf-8"))

    sales = data.get("sales", [])
    products = data.get("products", [])
    stocks = data.get("stocks", [])
    customers = data.get("customers", [])
    movements = data.get("movements", [])
    shifts = data.get("shifts", [])

    completed = [s for s in sales if s["status"] == "COMPLETED"]
    open_shifts = [sh for sh in shifts if sh["status"] == "OPEN"]

    kpi_rows = [
        ["Joriy do'kon kursi (1 USD -> UZS)", data.get("rate_uzs", 0), "Oxirgi kiritilgan do'kon kursi"],
        ["Yakunlangan savdolar soni", len(completed), "Savdolar varag'idan"],
        [
            "Yakunlangan savdolar jami (UZS)",
            sum(s["total_uzs"] for s in completed),
            "Savdolar varag'i yig'indisi",
        ],
        [
            "O'rtacha chek (UZS)",
            round(sum(s["total_uzs"] for s in completed) / len(completed), 0) if completed else 0,
            "Jami savdo / Cheklar soni",
        ],
        ["Ombordagi jami tovarlar (dona)", sum(st["qty"] for st in stocks), "Ombor Qoldigi varag'idan"],
        [
            "Ombor tannarxi bahosi ($)",
            round(sum(st["total_cost_usd"] for st in stocks), 2),
            "Qoldiq * Tannarx ($)",
        ],
        [
            "Ombor sotuv bahosi ($)",
            round(sum(st["total_sell_usd"] for st in stocks), 2),
            "Qoldiq * Sotuv narxi ($)",
        ],
        [
            "Mijozlar jami qarzdorligi (UZS)",
            sum(c["debt_uzs"] for c in customers),
            "Mijozlar Qarzdorligi varag'idan",
        ],
        ["Ochiq kassa smenalari soni", len(open_shifts), "Faol smenalar"],
    ]

    sales_rows = [
        [
            s["receipt"],
            s["date"],
            s["warehouse"],
            s["customer"],
            s["cashier"],
            s["status"],
            s["total_uzs"],
            s["discount_uzs"],
            s["paid_cash_uzs"],
            s["paid_card_uzs"],
            s["paid_transfer_uzs"],
            s["debt_uzs"],
        ]
        for s in sales
    ]

    prod_rows = [
        [
            p["sku"],
            p["name"],
            p["qty"],
            p["cost_usd"],
            p["revenue_usd"],
            p["profit_usd"],
            p["margin_pct"],
            p["revenue_uzs"],
        ]
        for p in products
    ]

    stock_rows = [
        [
            st["warehouse"],
            st["sku"],
            st["name"],
            st["qty"],
            st["cost_usd"],
            st["total_cost_usd"],
            st["sell_usd"],
            st["total_sell_usd"],
        ]
        for st in stocks
    ]

    cust_rows = [[c["name"], c["phone"], c["debt_uzs"]] for c in customers]
    mv_rows = [
        [m["date"], m["shift_id"], m["type"], m["amount_uzs"], m["amount_usd"], m["note"], m["user"]]
        for m in movements
    ]

    sheets = [
        (
            "Umumiy KPI",
            make_sheet_xml(
                "Gigabayte ERP & POS — Umumiy Biznes KPI Hisoboti",
                ["Ko'rsatkich", "Qiymat", "Izoh"],
                kpi_rows,
                ["text", "dec", "text"],
                sum_cols=None,
                freeze_header=False,
            ),
        ),
        (
            "Savdolar",
            make_sheet_xml(
                "Savdo Cheklari Tafsiloti",
                ["Chek", "Sana", "Ombor", "Mijoz", "Kassir", "Holat", "Jami (UZS)", "Chegirma (UZS)", "Naqd (UZS)", "Karta (UZS)", "O'tkazma (UZS)", "Nasiya (UZS)"],
                sales_rows,
                ["text", "text", "text", "text", "text", "text", "int", "int", "int", "int", "int", "int"],
                sum_cols=[6, 7, 8, 9, 10, 11],
            ),
        ),
        (
            "Tovar Foyda",
            make_sheet_xml(
                "Tovarlar Kesimida Savdo va Foyda Tahlili",
                ["Artikul (SKU)", "Tovar nomi", "Sotilgan (dona)", "Tannarx ($)", "Tushum ($)", "Foyda ($)", "Marja (%)", "Tushum (UZS)"],
                prod_rows,
                ["text", "text", "int", "dec", "dec", "dec", "dec", "int"],
                sum_cols=[2, 3, 4, 5, 7],
            ),
        ),
        (
            "Ombor Qoldigi",
            make_sheet_xml(
                "Ombor Qoldiqlari va Baholash",
                ["Ombor", "Artikul (SKU)", "Tovar nomi", "Qoldiq", "Tannarx ($)", "Jami Tannarx ($)", "Sotuv ($)", "Jami Sotuv ($)"],
                stock_rows,
                ["text", "text", "text", "int", "dec", "dec", "dec", "dec"],
                sum_cols=[3, 5, 7],
            ),
        ),
        (
            "Mijozlar Qarzdorligi",
            make_sheet_xml(
                "Mijozlar Nasiya Qarzdorligi",
                ["Mijoz", "Telefon", "Qarzdorlik (UZS)"],
                cust_rows,
                ["text", "text", "int"],
                sum_cols=[2],
            ),
        ),
        (
            "Kassa Harakati",
            make_sheet_xml(
                "Kassa Kirim va Chiqim Harakatlari",
                ["Sana", "Smena #", "Turi", "Summa (UZS)", "Summa ($)", "Izoh", "Foydalanuvchi"],
                mv_rows,
                ["text", "int", "text", "int", "dec", "text", "text"],
                sum_cols=[3, 4],
            ),
        ),
    ]

    content_types_overrides = "".join(
        f'<Override PartName="/xl/worksheets/sheet{i+1}.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        for i in range(len(sheets))
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        f"{content_types_overrides}"
        "</Types>"
    )

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )

    wb_sheets = "".join(
        f'<sheet name="{escape(name)}" sheetId="{i+1}" r:id="rId{i+1}"/>'
        for i, (name, _) in enumerate(sheets)
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{wb_sheets}</sheets>"
        "</workbook>"
    )

    wb_rels_items = "".join(
        f'<Relationship Id="rId{i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i+1}.xml"/>'
        for i in range(len(sheets))
    ) + f'<Relationship Id="rId{len(sheets)+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f"{wb_rels_items}"
        "</Relationships>"
    )

    with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/styles.xml", build_styles_xml())
        for i, (_, xml) in enumerate(sheets):
            zf.writestr(f"xl/worksheets/sheet{i+1}.xml", xml)


if __name__ == "__main__":
    snap = Path(sys.argv[1]) if len(sys.argv) > 1 else SNAPSHOT_DEFAULT
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else OUTPUT_DEFAULT
    generate_xlsx(snap, out)
    print(f"Generated {out} ({out.stat().st_size} bytes)")
