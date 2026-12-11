"""Offline tests for the Smart Visual Assistant API.

No model weights, network access or webcam are needed: detector and captioner
are replaced by small fakes injected into the shared ``InferenceService``.
Run:  python -m unittest tests.test_api_service
"""

from __future__ import annotations

import io
import tempfile
import threading
import unittest
from pathlib import Path
from typing import Any, Optional

from fastapi.testclient import TestClient
from PIL import Image

from src.api.api import create_app
from src.api.errors import ApiError
from src.api.images import decode_image
from src.api.inference_service import InferenceService, summarize_counts
from src.api.settings import load_api_settings
from src.detection.detector import Detection

LOCAL = "http://127.0.0.1:8000"


def image_bytes(fmt: str = "PNG", size: tuple[int, int] = (64, 48)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (30, 90, 160)).save(buffer, format=fmt)
    return buffer.getvalue()


class FakeDetector:
    def __init__(self) -> None:
        self.calls: list[Optional[float]] = []

    def predict(self, image: Any, confidence_threshold: Optional[float] = None) -> list[Detection]:
        self.calls.append(confidence_threshold)
        return [
            Detection("laptop", 0.91, (4.0, 5.0, 40.0, 30.0), 63),
            Detection("cup", 0.55, (1.0, 1.0, 9.0, 9.0), 41),
            Detection("cup", 0.45, (10.0, 1.0, 19.0, 9.0), 41),
        ]


class FakeCaptioner:
    def generate_caption(self, image: Any) -> str:
        return "a laptop on a desk"


class ServiceTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / "models").mkdir()
        (self.root / "models" / "yolo11n.pt").write_bytes(b"fake")  # existence only
        self.settings = load_api_settings(project_root=self.root)
        self.detector = FakeDetector()
        self.detector_builds = 0
        self.caption_builds = 0

    def detector_factory(self) -> FakeDetector:
        self.detector_builds += 1
        return self.detector

    def captioner_factory(self) -> FakeCaptioner:
        self.caption_builds += 1
        return FakeCaptioner()

    def make_service(self, **overrides: Any) -> InferenceService:
        return InferenceService(
            self.settings,
            detector_factory=overrides.get("detector_factory", self.detector_factory),
            captioner_factory=overrides.get("captioner_factory", self.captioner_factory),
        )

    def client(self, service: Optional[InferenceService] = None) -> TestClient:
        return TestClient(create_app(service=service or self.make_service()), base_url=LOCAL)


class ImageValidationTests(unittest.TestCase):
    def assertApiError(self, status: int, code: str, data: bytes, **kw: Any) -> None:
        with self.assertRaises(ApiError) as caught:
            decode_image(data, **kw)
        self.assertEqual((caught.exception.status_code, caught.exception.code), (status, code))

    def test_valid_png_jpeg_webp_decode_to_rgb(self) -> None:
        for fmt in ("PNG", "JPEG", "WEBP"):
            with self.subTest(fmt=fmt):
                image = decode_image(image_bytes(fmt))
                self.assertEqual((image.mode, image.size), ("RGB", (64, 48)))

    def test_rejects_empty_oversized_unreadable_and_unsupported(self) -> None:
        self.assertApiError(400, "empty_upload", b"")
        self.assertApiError(413, "image_too_large", image_bytes(), max_bytes=10)
        self.assertApiError(400, "invalid_image", b"definitely not an image")
        self.assertApiError(415, "unsupported_image_type", image_bytes("GIF"))

    def test_exif_orientation_is_applied_so_boxes_match_the_displayed_image(self) -> None:
        source = Image.new("RGB", (40, 20))
        exif = Image.Exif()
        exif[0x0112] = 6  # rotate 90 degrees when displayed
        buffer = io.BytesIO()
        source.save(buffer, format="JPEG", exif=exif)
        self.assertEqual(decode_image(buffer.getvalue()).size, (20, 40))


class SettingsTests(unittest.TestCase):
    def test_missing_config_uses_defaults_without_creating_a_file(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            settings = load_api_settings(project_root=root)
            self.assertFalse(settings.config_found)
            self.assertIn("not found", settings.config_note or "")
            self.assertEqual(settings.detector_path, (root / "models" / "yolo11n.pt").resolve())
            self.assertFalse((root / "config.yaml").exists())

    def test_valid_config_is_used_and_relative_paths_resolve_against_project_root(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.yaml").write_text(
                "models:\n  detector: weights/custom.pt\ninference:\n  confidence_threshold: 0.4\n  device: cpu\n",
                encoding="utf-8",
            )
            settings = load_api_settings(project_root=root)
            self.assertTrue(settings.config_found)
            self.assertEqual(settings.detector_path, (root / "weights" / "custom.pt").resolve())
            self.assertEqual((settings.confidence_default, settings.device), (0.4, "cpu"))

    def test_invalid_config_falls_back_to_defaults_with_a_note(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.yaml").write_text("- just\n- a list\n", encoding="utf-8")
            settings = load_api_settings(project_root=root)
            self.assertFalse(settings.config_found)
            self.assertIn("mapping", settings.config_note or "")


class ApiContractTests(ServiceTestCase):
    def test_still_analysis_returns_the_documented_schema_from_fake_model_output(self) -> None:
        response = self.client().post(
            "/api/analyze",
            files={"image": ("a.png", image_bytes(), "image/png")},
            data={"confidence": "0.3", "caption": "true"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        for key in (
            "success", "detections", "object_counts", "inferred_category", "caption",
            "description", "image_width", "image_height", "inference_ms", "device", "warnings",
        ):
            self.assertIn(key, body)
        self.assertTrue(body["success"])
        self.assertEqual(body["detections"][0], {
            "label": "laptop", "confidence": 0.91, "class_id": 63, "bbox": [4.0, 5.0, 40.0, 30.0],
        })
        self.assertEqual(body["object_counts"], {"cup": 2, "laptop": 1})
        self.assertEqual((body["image_width"], body["image_height"]), (64, 48))
        self.assertEqual(body["caption"], "a laptop on a desk")
        self.assertEqual(body["caption_status"], "generated")
        self.assertEqual(body["description_source"], "detection_and_blip_caption")
        self.assertIn("model-generated, unverified", body["description"])
        self.assertIn("keywords", body["caption_nlp"])
        self.assertTrue(body["includes_model_load"])
        self.assertGreaterEqual(body["inference_ms"], 0)
        self.assertEqual(self.detector.calls, [0.3])

    def test_live_frame_skips_caption_unless_requested_and_labels_description_as_detection_only(self) -> None:
        client = self.client()
        frame = {"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")}
        body = client.post("/api/live/analyze", files=frame).json()
        self.assertEqual(body["caption_status"], "not_requested")
        self.assertIsNone(body["caption"])
        self.assertEqual(body["description_source"], "detection_only")
        self.assertEqual(self.caption_builds, 0)
        self.assertEqual(body["detection_summary"], "Detected objects: 2 cups, 1 laptop.")
        with_caption = client.post("/api/live/analyze", files=frame, data={"caption": "true"}).json()
        self.assertEqual(with_caption["caption"], "a laptop on a desk")

    def test_no_detections_report_an_empty_list_not_stale_data(self) -> None:
        self.detector.predict = lambda *a, **k: []  # type: ignore[method-assign]
        body = self.client().post(
            "/api/live/analyze", files={"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")}
        ).json()
        self.assertEqual((body["detections"], body["object_counts"]), ([], {}))
        self.assertEqual(body["detection_summary"], summarize_counts({}))

    def test_invalid_inputs_return_safe_error_envelopes(self) -> None:
        client = self.client()
        cases = [
            ({"image": ("a.png", b"", "image/png")}, {}, 400, "empty_upload"),
            ({"image": ("a.txt", b"hello", "text/plain")}, {}, 400, "invalid_image"),
            ({"image": ("a.gif", image_bytes("GIF"), "image/gif")}, {}, 415, "unsupported_image_type"),
            ({"image": ("a.png", image_bytes(), "image/png")}, {"confidence": "1.5"}, 422, "invalid_request"),
        ]
        for files, data, status, code in cases:
            with self.subTest(code=code):
                response = client.post("/api/analyze", files=files, data=data)
                self.assertEqual(response.status_code, status)
                body = response.json()
                self.assertFalse(body["success"])
                self.assertEqual(body["error"]["code"], code)
                self.assertNotIn("Traceback", response.text)

    def test_upload_over_20_mib_is_rejected_with_413(self) -> None:
        big = b"\x00" * (20 * 1024 * 1024 + 1)
        response = self.client().post("/api/analyze", files={"image": ("big.png", big, "image/png")})
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json()["error"]["code"], "image_too_large")


class MissingModelTests(ServiceTestCase):
    def missing_checkpoint_service(self) -> InferenceService:
        (self.root / "models" / "yolo11n.pt").unlink()
        return InferenceService(load_api_settings(project_root=self.root))  # real default factories

    def test_health_reports_missing_checkpoint_with_expected_path_and_loads_nothing(self) -> None:
        body = self.client(self.missing_checkpoint_service()).get("/api/health").json()
        self.assertEqual(body["status"], "degraded")
        self.assertFalse(body["detector"]["available"])
        self.assertEqual(body["detector"]["state"], "missing")
        self.assertIn(str(self.root / "models" / "yolo11n.pt"), body["detector"]["message"])
        self.assertEqual(body["models_loaded"], {"detector": False, "captioner": False})

    def test_analysis_with_missing_checkpoint_is_503_and_never_downloads(self) -> None:
        response = self.client(self.missing_checkpoint_service()).post(
            "/api/live/analyze", files={"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")}
        )
        self.assertEqual(response.status_code, 503)
        error = response.json()["error"]
        self.assertEqual(error["code"], "detector_missing")
        self.assertIn("yolo11n.pt", error["message"])
        self.assertIn("downloads are disabled", error["hint"])

    def test_health_with_injected_models_reports_them_ready_to_load(self) -> None:
        body = self.client().get("/api/health").json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual((body["detector"]["state"], body["captioner"]["state"]), ("available", "available"))

    def test_health_does_not_build_any_model(self) -> None:
        self.client().get("/api/health")
        self.assertEqual((self.detector_builds, self.caption_builds), (0, 0))


class CaptionFallbackTests(ServiceTestCase):
    def test_blip_unavailable_keeps_detection_working_and_never_invents_a_caption(self) -> None:
        attempts = {"n": 0}

        def broken_captioner() -> FakeCaptioner:
            attempts["n"] += 1
            raise RuntimeError("BLIP model 'x' could not be loaded from local files.")

        client = self.client(self.make_service(captioner_factory=broken_captioner))
        files = {"image": ("a.png", image_bytes(), "image/png")}
        body = client.post("/api/analyze", files=files, data={"caption": "true"}).json()
        self.assertTrue(body["success"])
        self.assertEqual(len(body["detections"]), 3)
        self.assertIsNone(body["caption"])
        self.assertEqual(body["caption_status"], "unavailable")
        self.assertEqual(body["description_source"], "detection_only")
        self.assertIsNone(body["caption_nlp"])
        self.assertTrue(any("BLIP" in w for w in body["warnings"]))
        # A second request inside the retry window must not hammer the loader.
        client.post("/api/analyze", files=files, data={"caption": "true"})
        self.assertEqual(attempts["n"], 1)
        self.assertEqual(client.get("/api/health").json()["captioner"]["state"], "unavailable")


class SharedServiceTests(ServiceTestCase):
    def test_still_and_live_endpoints_share_one_cached_detector(self) -> None:
        client = self.client()
        client.post("/api/analyze", files={"image": ("a.png", image_bytes(), "image/png")}, data={"caption": "false"})
        for _ in range(3):
            client.post("/api/live/analyze", files={"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")})
        self.assertEqual(self.detector_builds, 1)
        self.assertEqual(len(self.detector.calls), 4)
        self.assertFalse(client.get("/api/health").json()["detector"]["state"] == "missing")

    def test_only_the_first_call_is_flagged_as_including_model_load(self) -> None:
        client = self.client()
        frame = {"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")}
        flags = [client.post("/api/live/analyze", files=frame).json()["includes_model_load"] for _ in range(3)]
        self.assertEqual(flags, [True, False, False])

    def test_busy_detector_rejects_a_live_frame_immediately_instead_of_queueing(self) -> None:
        service = self.make_service()
        client = self.client(service)
        service._detector_lock.acquire()
        try:
            result: dict[str, Any] = {}
            thread = threading.Thread(
                target=lambda: result.update(
                    response=client.post("/api/live/analyze", files={"frame": ("f.jpg", image_bytes("JPEG"), "image/jpeg")})
                )
            )
            thread.start()
            thread.join(timeout=5)
            self.assertFalse(thread.is_alive(), "live request must not wait for the busy detector")
            self.assertEqual(result["response"].status_code, 429)
            self.assertEqual(result["response"].json()["error"]["code"], "busy")
        finally:
            service._detector_lock.release()


class SecurityAndSamplesTests(ServiceTestCase):
    def test_cors_allows_only_local_dev_origins(self) -> None:
        client = self.client()
        ok = client.options(
            "/api/analyze",
            headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
        )
        self.assertEqual(ok.headers.get("access-control-allow-origin"), "http://localhost:5173")
        bad = client.options(
            "/api/analyze",
            headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
        )
        self.assertIsNone(bad.headers.get("access-control-allow-origin"))

    def test_non_local_host_header_is_rejected(self) -> None:
        client = TestClient(create_app(service=self.make_service()), base_url="http://evil.example")
        self.assertEqual(client.get("/api/health").status_code, 400)

    def test_samples_are_listed_by_index_and_traversal_is_impossible(self) -> None:
        sample_dir = self.root / "data" / "sample_images"
        sample_dir.mkdir(parents=True)
        (sample_dir / "desk.png").write_bytes(image_bytes())
        client = self.client()
        listing = client.get("/api/samples").json()
        self.assertEqual(listing, {"available": True, "samples": [{"id": 0, "name": "desk.png"}]})
        self.assertEqual(client.get("/api/samples/0/image").status_code, 200)
        self.assertEqual(client.get("/api/samples/1/image").status_code, 404)
        self.assertEqual(client.get("/api/samples/-1/image").status_code, 404)
        self.assertEqual(client.get("/api/samples/abc/image").status_code, 422)
        self.assertIn(client.get("/api/samples/..%2F..%2Fconfig.yaml/image").status_code, (404, 422))

    def test_config_endpoint_exposes_only_safe_ui_defaults(self) -> None:
        body = self.client().get("/api/config").json()
        self.assertEqual(body["max_upload_bytes"], 20 * 1024 * 1024)
        self.assertNotIn(str(self.root), str(body))


if __name__ == "__main__":
    unittest.main()
