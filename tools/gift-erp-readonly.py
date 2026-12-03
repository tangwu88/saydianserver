"""Inspect ONE ERP internal order. Never writes to ERP, cards or orders.

Run on the existing website server: sudo python3 gift-erp-readonly.py --order-id 123456
Credentials are read locally and are never printed or copied to the report.
"""
import argparse
import hashlib
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ALLOWED = frozenset(("/open/orders/out/simple/query", "/open/refund/single/query", "/open/jushuitan/skusn/query"))


class ReadOnlyClient:
    def __init__(self, config):
        self.config = config

    def query(self, path, biz):
        if path not in ALLOWED:
            raise ValueError("read-only endpoint not allowed")
        params = dict(app_key=self.config["app_key"], access_token=self.config["access_token"],
                      timestamp=str(int(time.time())), charset="utf-8", version="2",
                      biz=json.dumps(biz, ensure_ascii=False, separators=(",", ":")))
        params["sign"] = hashlib.md5((self.config["app_secret"] + "".join(k + str(params[k]) for k in sorted(params))).encode()).hexdigest()
        request = urllib.request.Request("https://openapi.jushuitan.com" + path,
                                        data=urllib.parse.urlencode(params).encode(),
                                        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"})
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError("response too large")
        result = json.loads(raw)
        if str(result.get("code")) != "0" or result.get("issuccess") is False:
            # Do not expose upstream messages which might echo credentials or PII.
            raise ValueError("ERP error code " + str(result.get("code")))
        return result.get("data")


def collect(client, path, order_id):
    result = []
    for archive in (False, True):
        for page in range(1, 11):
            data = client.query(path, dict(o_ids=[order_id], page_index=page, page_size=50, archive=archive))
            if not isinstance(data, dict) or not isinstance(data.get("datas"), list):
                raise ValueError("invalid list response")
            result += [x for x in data["datas"] if str(x.get("o_id")) == str(order_id)]
            if data.get("has_next") is False:
                break
            if data.get("has_next") is not True:
                raise ValueError("missing pagination")
        else:
            raise ValueError("more than 10 pages; stopped")
    return result


def inspect(client, order_id):
    report = {"readOnly": True, "internalOrderId": order_id, "shipments": [], "serialLinks": [], "afterSales": [], "errors": []}
    shipments, sales = [], []
    for path, target in (("/open/orders/out/simple/query", shipments), ("/open/refund/single/query", sales)):
        try:
            target.extend(collect(client, path, order_id))
        except Exception as error:
            report["errors"].append({"stage": path, "error": str(error) if isinstance(error, ValueError) else "request failed"})
    shipments = list({(str(x.get("shop_id")), str(x.get("io_id"))): x for x in shipments}.values())
    sales = list({(str(x.get("shop_id")), str(x.get("as_id"))): x for x in sales}.values())
    for row in shipments:
        report["shipments"].append({k: row.get(k) for k in ("shop_id", "o_id", "so_id", "io_id", "status", "order_type")})
    serials = {(str(sn.get("sn")), str(sn.get("sku_id")), str(row.get("io_id")), str(row.get("shop_id")))
               for row in shipments for sn in row.get("sns", []) if sn.get("sn") and not sn.get("is_pack_sn")}
    if len(serials) > 100:
        report["errors"].append({"stage": "serials", "error": "more than 100 serials; stopped"})
        return report
    for sn, sku, io_id, shop_id in sorted(serials):
        try:
            raw_rows = client.query("/open/jushuitan/skusn/query", dict(sku_sns=[sn], page_index=1, page_size=50))
            rows = raw_rows if isinstance(raw_rows, list) else raw_rows.get("data", raw_rows.get("datas", [])) if isinstance(raw_rows, dict) else []
            exact = [x for x in rows if str(x.get("sku_sn")) == sn] if isinstance(rows, list) else []
            hit = exact[0] if len(exact) == 1 else {}
            remark = str(hit.get("remark") or "").strip()
            card = re.fullmatch(r"(?:兑换卡号\s*[:：]\s*)?(8\d{7})", remark)
            report["serialLinks"].append({"serialNumber": sn, "skuId": sku, "shipmentId": io_id,
                "responseShape": "array" if isinstance(raw_rows, list) else list(raw_rows) if isinstance(raw_rows, dict) else type(raw_rows).__name__,
                "matchCount": len(exact), "recordType": hit.get("type"), "recordStatus": hit.get("status"),
                "trackingOrderId": hit.get("o_id"), "trackingShipmentId": hit.get("io_id"), "trackingShopId": hit.get("shop_id"),
                "uniqueRecord": len(exact) == 1, "cardNo": card.group(1) if card else None,
                "remarkKind": "card_number" if card else "non_card_or_empty",
                "originalOrderLinkVerified": bool(hit) and hit.get("type") == "SerialNumber" and
                    str(hit.get("o_id")) == str(order_id) and str(hit.get("io_id")) == io_id and str(hit.get("shop_id")) == shop_id and str(hit.get("sku_id")) == sku})
        except Exception as error:
            report["errors"].append({"stage": "serial lookup", "serialNumber": sn, "error": str(error) if isinstance(error, ValueError) else "request failed"})
    for row in sales:
        entry = {k: row.get(k) for k in ("shop_id", "o_id", "so_id", "as_id", "status", "shop_status", "good_status", "type", "ts")}
        entry["items"] = [{k: item.get(k) for k in ("sku_id", "qty", "outer_oi_id")} for item in row.get("items", [])]
        entry["serials"] = [{k: item.get(k) for k in ("sku_id", "sn")} for item in row.get("sns", [])]
        report["afterSales"].append(entry)
    report["writesPerformed"] = False
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--order-id", type=int, required=True)
    parser.add_argument("--config", type=Path, default=Path("/opt/saydian-cn/private/erp.json"))
    args = parser.parse_args()
    if args.order_id <= 0:
        parser.error("order-id must be positive")
    try:
        config = json.loads(args.config.read_text(encoding="utf-8"))
        if not all(config.get(k) for k in ("app_key", "app_secret", "access_token")):
            raise ValueError()
    except Exception:
        raise SystemExit("ERP private configuration unavailable; credentials were not printed.")
    print(json.dumps(inspect(ReadOnlyClient(config), args.order_id), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
