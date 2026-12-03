import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("gift_erp_readonly", Path(__file__).with_name("gift-erp-readonly.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ReadOnlyDiagnosticTests(unittest.TestCase):
    def test_non_query_endpoint_is_rejected_before_any_request(self):
        with patch.object(module.urllib.request, "urlopen") as request:
            with self.assertRaisesRegex(ValueError, "not allowed"):
                module.ReadOnlyClient({}).query("/open/aftersale/upload", {})
            request.assert_not_called()

    def test_flow_is_reconstructed_without_returning_credentials_or_customer_fields(self):
        calls = []

        class Client:
            def query(self, path, biz):
                calls.append(path)
                if path.endswith("skusn/query"):
                    return [{"sku_sn": "SYNTHETIC-SN", "sku_id": "SKU", "o_id": 123456, "io_id": 9, "shop_id": 3, "remark": "兑换卡号：80100611", "type": "SerialNumber"}]
                if biz["archive"]:
                    return {"datas": [], "has_next": False}
                if path.endswith("out/simple/query"):
                    return {"datas": [{"o_id": 123456, "io_id": 9, "shop_id": 3, "receiver_name": "private", "sns": [{"sn": "SYNTHETIC-SN", "sku_id": "SKU"}]}], "has_next": False}
                return {"datas": [{"o_id": 123456, "as_id": 10, "shop_status": "SUCCESS", "receiver_mobile": "private", "items": [{"sku_id": "SKU", "qty": 1}]}], "has_next": False}

        result = module.inspect(Client(), 123456)
        self.assertEqual(result["serialLinks"][0]["cardNo"], "80100611")
        self.assertTrue(result["serialLinks"][0]["originalOrderLinkVerified"])
        self.assertEqual(result["afterSales"][0]["shop_status"], "SUCCESS")
        self.assertFalse(result["writesPerformed"])
        self.assertNotIn("private", module.json.dumps(result))
        self.assertLessEqual(set(calls), module.ALLOWED)

    def test_pagination_must_be_explicit(self):
        class Client:
            def query(self, path, biz):
                return {"datas": []}
        result = module.inspect(Client(), 123456)
        self.assertTrue(result["errors"])
        self.assertFalse(result["writesPerformed"])


if __name__ == "__main__":
    unittest.main()
