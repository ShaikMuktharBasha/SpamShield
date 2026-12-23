import unittest

from fastapi.testclient import TestClient

from backend.main import MAX_BYTES, app


class ApiTests(unittest.TestCase):
    def test_metrics_and_health(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/health").status_code, 200)
            metrics = client.get("/api/metrics").json()
            self.assertEqual(len(metrics["models"]), 2)
            self.assertEqual(
                metrics["best_model"],
                max(metrics["models"], key=lambda model: model["validation_f1"])["name"],
            )
            for model in metrics["models"]:
                self.assertEqual(sum(map(sum, model["confusion_matrix"])), metrics["test_size"])

    def test_predictions_and_keywords(self):
        with TestClient(app) as client:
            spam = client.post("/api/predict", json={
                "subject": "Congratulations! Claim your cash prize now",
                "body": "You have been selected as the winner of our exclusive cash sweepstakes! "
                        "Claim your free prize today. This special offer expires tonight. "
                        "Click here to register: https://example.com/claim",
            }).json()
            ham = client.post("/api/predict", json={
                "subject": "Notes from this morning's project sync",
                "body": "Hi Maya, thanks for the update this morning. I will review the draft this "
                        "afternoon and bring my notes to our planning meeting on Thursday.",
            }).json()
            self.assertEqual((spam["label"], ham["label"]), ("spam", "not_spam"))
            self.assertTrue(0 <= ham["spam_probability"] < 0.5 < spam["spam_probability"] <= 1)
            self.assertTrue(spam["keywords"])
            self.assertTrue(all(item["weight"] > 0 for item in spam["keywords"]))

    def test_scanner_validation(self):
        with TestClient(app) as client:
            for data in ({"body": " \t "}, {"subject": "a" * 301}, {"body": "a" * 20001}):
                self.assertEqual(client.post("/api/predict", json=data).status_code, 422)

    def test_batch_bom_multiline_and_column_order(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/batch", headers={"Content-Type": "text/csv"},
                content='\ufeffbody,subject\r\n"First line\nsecond line",Résumé\r\n,Hello\r\n'.encode(),
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row["subject"] for row in response.json()["results"]], ["Résumé", "Hello"])

    def test_batch_validation(self):
        with TestClient(app) as client:
            headers = {"Content-Type": "text/csv"}
            for content in (
                b"subject,body\n", b"subject,wrong\na,b", b"subject,body\na,b,c",
                b"subject,body\n,", b"subject,body\n\xff,b", b'subject,body\n"broken,b',
                b"subject,body\n" + 501 * b"a,b\n",
            ):
                self.assertEqual(client.post("/api/batch", headers=headers, content=content).status_code, 422)
            self.assertEqual(client.post("/api/batch", headers=headers, content=b"a" * (MAX_BYTES + 1)).status_code, 413)
            self.assertEqual(client.post("/api/batch", content=b"subject,body\na,b").status_code, 415)
