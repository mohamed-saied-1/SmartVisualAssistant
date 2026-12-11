"""Offline tests for validation, image discovery, and scene fusion."""

from __future__ import annotations

import tempfile
import unittest
import json
from contextlib import nullcontext, redirect_stderr
from io import StringIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from src.analysis.scene_analyzer import build_object_inventory, infer_scene_category
from src.analysis.scene_fusion import fuse_scene
from src.analysis.caption_nlp import analyze_caption_nlp
from src.captioning.captioner import BLIPCaptioner
from src.detection.detector import Detection, YOLODetector, validate_confidence_threshold
from scripts.acquire_pexels_images import (
    main as pexels_main,
    parse_photo_ids,
    select_photos,
)
from scripts.download_coco_subset import (
    build_yolo_labels,
    main as coco_main,
    parse_image_ids,
    prepare_subset,
    select_coco_records,
)
from src.utils.image_utils import list_local_images


class DetectorConfigurationTests(unittest.TestCase):
    def test_confidence_threshold_accepts_endpoints(self) -> None:
        self.assertEqual(validate_confidence_threshold(0), 0.0)
        self.assertEqual(validate_confidence_threshold(1), 1.0)

    def test_confidence_threshold_rejects_out_of_range_and_boolean(self) -> None:
        for value in (-0.1, 1.1, True, "0.5"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_confidence_threshold(value)  # type: ignore[arg-type]

    def test_checkpoint_loading_refuses_missing_file_without_downloading(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            detector = YOLODetector(Path(directory) / "missing.pt")
            with self.assertRaisesRegex(FileNotFoundError, "automatic downloads are disabled"):
                detector.load_model()

    def test_detector_maps_model_outputs_and_forwards_threshold(self) -> None:
        class FakeTensor:
            def __init__(self, value):
                self.value = value

            def detach(self):
                return self

            def cpu(self):
                return self

            def tolist(self):
                return self.value

        class FakeBoxes:
            xyxy = FakeTensor([[1, 2, 30, 40]])
            cls = FakeTensor([0])
            conf = FakeTensor([0.87])

            def __len__(self):
                return 1

        class FakeModel:
            def predict(self, **kwargs):
                self.arguments = kwargs
                return [SimpleNamespace(boxes=FakeBoxes(), names={0: "person"})]

        fake_model = FakeModel()
        with tempfile.TemporaryDirectory() as directory:
            weights = Path(directory) / "local.pt"
            weights.touch()
            with patch("src.detection.detector._load_model", return_value=fake_model):
                predictions = YOLODetector(
                    weights,
                    confidence_threshold=0.4,
                    device="cpu",
                ).predict("local.jpg")

        self.assertEqual(predictions, [Detection("person", 0.87, (1.0, 2.0, 30.0, 40.0), 0)])
        self.assertEqual(fake_model.arguments["conf"], 0.4)
        self.assertEqual(fake_model.arguments["device"], "cpu")


class CaptionerConfigurationTests(unittest.TestCase):
    def test_invalid_caption_generation_limits_are_rejected(self) -> None:
        for value in (0, -1, 1.5, True):
            with self.subTest(value=value), self.assertRaises(ValueError):
                BLIPCaptioner(max_new_tokens=value)  # type: ignore[arg-type]

    def test_empty_model_name_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            BLIPCaptioner(model_name=" ")

    def test_captioner_uses_cached_components_and_returns_clean_text(self) -> None:
        class FakeProcessor:
            def __call__(self, **kwargs):
                self.arguments = kwargs
                return {"pixel_values": FakeTensor()}

            def batch_decode(self, output, skip_special_tokens):
                self.decode_arguments = (output, skip_special_tokens)
                return ["  a small room  "]

        class FakeTensor:
            def to(self, device):
                self.device = device
                return self

        class FakeModel:
            def generate(self, **kwargs):
                self.arguments = kwargs
                return ["tokens"]

        processor = FakeProcessor()
        model = FakeModel()
        fake_torch = SimpleNamespace(inference_mode=nullcontext)

        class FakeImage:
            def convert(self, mode):
                self.mode = mode
                return self

        with patch.dict("sys.modules", {"torch": fake_torch}), patch(
            "src.captioning.captioner._load_caption_components",
            return_value=(processor, model),
        ):
            caption = BLIPCaptioner(device="cpu").generate_caption(FakeImage())

        self.assertEqual(caption, "a small room")
        self.assertEqual(processor.arguments["return_tensors"], "pt")
        self.assertEqual(model.arguments["max_new_tokens"], 50)
        self.assertEqual(processor.decode_arguments, (["tokens"], True))


class LocalImageDiscoveryTests(unittest.TestCase):
    def test_lists_only_supported_local_images_with_a_limit(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "b.png").touch()
            (root / "a.JPG").touch()
            (root / "ignored.txt").touch()
            (root / "nested").mkdir()
            (root / "nested" / "c.webp").touch()

            paths = list_local_images(root, max_images=2)

            self.assertEqual([path.name for path in paths], ["a.JPG", "b.png"])

    def test_rejects_missing_directory_and_nonpositive_limit(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(FileNotFoundError):
                list_local_images(Path(directory) / "missing")
            with self.assertRaises(ValueError):
                list_local_images(directory, max_images=0)


class ExplicitDataSelectionTests(unittest.TestCase):
    def test_pexels_selection_requires_known_ids_within_limit(self) -> None:
        photos = [{"id": 20}, {"id": 10}]

        selected = select_photos(photos, [10], limit=2)

        self.assertEqual(selected, [{"id": 10}])
        with self.assertRaises(ValueError):
            select_photos(photos, [30], limit=2)
        with self.assertRaises(ValueError):
            select_photos(photos, [10, 20], limit=1)

    def test_selected_id_parsers_reject_duplicates_and_empty_values(self) -> None:
        self.assertEqual(parse_photo_ids("12, 34"), [12, 34])
        self.assertEqual(parse_image_ids("12, 34"), [12, 34])
        for parser in (parse_photo_ids, parse_image_ids):
            for value in ("", "12,12", "0", "x"):
                with self.subTest(parser=parser.__name__, value=value), self.assertRaises(ValueError):
                    parser(value)

    def test_coco_selection_keeps_only_matching_annotations(self) -> None:
        annotations = {
            "images": [{"id": 1}, {"id": 2}],
            "annotations": [
                {"id": 10, "image_id": 1},
                {"id": 20, "image_id": 2},
            ],
            "categories": [{"id": 1, "name": "person"}],
        }

        selected = select_coco_records(annotations, [2], limit=2)

        self.assertEqual([image["id"] for image in selected["images"]], [2])
        self.assertEqual([item["id"] for item in selected["annotations"]], [20])
        self.assertEqual(selected["categories"], annotations["categories"])

    def test_coco_boxes_convert_to_normalized_yolo_labels(self) -> None:
        subset = {
            "images": [{"id": 1, "file_name": "sample.jpg", "width": 100, "height": 50}],
            "categories": [{"id": 3, "name": "car"}],
            "annotations": [
                {"image_id": 1, "category_id": 3, "bbox": [10, 5, 20, 10]},
                {"image_id": 1, "category_id": 3, "bbox": [0, 0, 10, 10], "iscrowd": 1},
            ],
        }

        labels = build_yolo_labels(subset)

        self.assertEqual(labels["sample.jpg"], "0 0.200000 0.200000 0.200000 0.200000\n")

    def test_selected_downloads_require_confirmation_before_any_request(self) -> None:
        with redirect_stderr(StringIO()), patch(
            "scripts.acquire_pexels_images.search_photos"
        ) as search:
            with self.assertRaises(SystemExit) as pexels_error:
                pexels_main(["--category", "kitchen", "--photo-ids", "123"])
        self.assertEqual(pexels_error.exception.code, 2)
        search.assert_not_called()

        with redirect_stderr(StringIO()), patch(
            "scripts.download_coco_subset._download_coco_image"
        ) as download:
            with self.assertRaises(SystemExit) as coco_error:
                coco_main(["--annotations", "missing.json", "--image-ids", "123"])
        self.assertEqual(coco_error.exception.code, 2)
        download.assert_not_called()

    def test_coco_subset_refuses_nonempty_output_to_prevent_stale_labels(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            annotations = root / "annotations.json"
            annotations.write_text(json.dumps({"images": [], "annotations": [], "categories": []}))
            destination = root / "output"
            destination.mkdir()
            (destination / "old-label.txt").write_text("stale")

            with self.assertRaisesRegex(FileExistsError, "not empty"):
                prepare_subset(annotations, [1], destination, limit=5)


class SceneAnalysisTests(unittest.TestCase):
    def test_object_inventory_counts_each_class(self) -> None:
        detections = [
            Detection("person", 0.91, (0, 0, 10, 10), 0),
            Detection("person", 0.82, (10, 10, 20, 20), 0),
            Detection("bed", 0.77, (20, 20, 30, 30), 1),
        ]

        inventory = build_object_inventory(detections)

        self.assertEqual(inventory.counts, {"bed": 1, "person": 2})
        self.assertEqual(inventory.detections, tuple(detections))

    def test_category_is_inferred_only_from_clear_detector_cues(self) -> None:
        self.assertEqual(infer_scene_category({"bed": 1}), "bedroom")
        self.assertEqual(infer_scene_category({"refrigerator": 1}), "kitchen")
        self.assertIsNone(infer_scene_category({"person": 3, "chair": 1}))
        self.assertIsNone(infer_scene_category({"bed": 1, "refrigerator": 1}))

    def test_fusion_separates_detection_evidence_from_caption_context(self) -> None:
        detections = [
            Detection("bed", 0.9, (0, 0, 10, 10), 1),
            Detection("person", 0.8, (10, 10, 20, 20), 0),
        ]

        result = fuse_scene(detections, "A person sits on a bed.")

        self.assertEqual(result.inferred_category, "bedroom")
        self.assertEqual(result.caption_mentions, ("bed", "person"))
        self.assertIn("Detected objects: 1 bed, 1 person.", result.description)
        self.assertIn("BLIP caption (model-generated, unverified)", result.description)
        self.assertIn("Scene category (inferred from detected objects)", result.description)
        self.assertIn("A person sits on a bed.", result.caption)

    def test_empty_caption_and_detections_are_explicit(self) -> None:
        result = fuse_scene([])

        self.assertIsNone(result.inferred_category)
        self.assertIn("Detected objects: none", result.description)
        self.assertIn("BLIP caption: not provided.", result.description)
        self.assertIn("insufficient detector evidence", result.description)

    def test_unmentioned_detections_are_not_called_caption_errors(self) -> None:
        result = fuse_scene(
            [Detection("refrigerator", 0.9, (0, 0, 10, 10), 1)],
            "A bright indoor scene.",
        )

        self.assertEqual(result.caption_does_not_mention, ("refrigerator",))
        self.assertIn("This is not evidence that the caption is incorrect.", result.description)

    def test_common_person_alias_matches_detector_label(self) -> None:
        result = fuse_scene(
            [Detection("person", 0.9, (0, 0, 10, 10), 0)],
            "A man stands beside a hill.",
        )
        self.assertEqual(result.caption_mentions, ("person",))
        self.assertEqual(result.caption_does_not_mention, ())


class CaptionNLPTests(unittest.TestCase):
    def test_local_fallback_extracts_visual_phrases_and_matches_detections(self) -> None:
        detections = [
            Detection("person", 0.9, (0, 0, 10, 10), 0),
            Detection("bed", 0.8, (10, 10, 20, 20), 1),
        ]

        with patch("src.analysis.caption_nlp._load_spacy_pipeline", return_value=None):
            result = analyze_caption_nlp("A young person sits near a large bed.", detections)

        self.assertEqual(result.nlp_backend, "local heuristic (spaCy model unavailable)")
        self.assertEqual(result.noun_phrases, ("young person", "large bed"))
        self.assertEqual(result.noun_phrases_matching_detections, result.noun_phrases)
        self.assertEqual(result.noun_phrases_without_detection_match, ())
        self.assertEqual(result.mentioned_detected_classes, ("person", "bed"))

    def test_tokenizer_keeps_contractions_as_single_words(self) -> None:
        result = analyze_caption_nlp("It's a person's room.")
        self.assertEqual(result.tokens, ("it's", "a", "person's", "room"))

    def test_spacy_pipeline_returns_noun_chunks_and_typed_entities(self) -> None:
        fake_doc = SimpleNamespace(
            noun_chunks=[SimpleNamespace(text="a person"), SimpleNamespace(text="London")],
            ents=[SimpleNamespace(text="London", label_="GPE")],
        )
        fake_pipeline = lambda text: fake_doc
        with patch(
            "src.analysis.caption_nlp._load_spacy_pipeline",
            return_value=fake_pipeline,
        ):
            result = analyze_caption_nlp(
                "A person visits London.",
                [Detection("person", 0.9, (0, 0, 10, 10), 0)],
            )

        self.assertEqual(result.nlp_backend, "spaCy (en_core_web_sm)")
        self.assertEqual(result.noun_phrases, ("a person", "london"))
        self.assertEqual(result.named_entities, (("London", "GPE"),))
        self.assertEqual(result.noun_phrases_matching_detections, ("a person",))
        self.assertEqual(result.noun_phrases_without_detection_match, ("london",))

    def test_empty_caption_is_safe_and_invalid_settings_are_rejected(self) -> None:
        result = analyze_caption_nlp("")
        self.assertEqual(result.sentences, ())
        self.assertEqual(result.tokens, ())
        self.assertEqual(result.noun_phrases, ())
        with self.assertRaises(ValueError):
            analyze_caption_nlp("caption", spacy_model=" ")


class NotebookPipelineTests(unittest.TestCase):
    def test_notebook_is_populated_and_contains_inference_pipeline(self) -> None:
        path = Path(__file__).resolve().parents[1] / "notebooks" / "Smart_Scene_Analyzer.ipynb"
        notebook = json.loads(path.read_text(encoding="utf-8"))
        self.assertGreater(len(notebook.get("cells", [])), 0)
        source = "\n".join(
            "".join(cell.get("source", []))
            for cell in notebook["cells"]
            if cell.get("cell_type") == "code"
        )
        for stage in (
            "YOLODetector",
            "BLIPCaptioner",
            "analyze_caption_nlp",
            "fuse_scene",
            "RUN_DETECTION_EVALUATION",
            "CAPTION_REFERENCES",
        ):
            with self.subTest(stage=stage):
                self.assertIn(stage, source)


if __name__ == "__main__":
    unittest.main()
