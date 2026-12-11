"""Download explicitly selected COCO val2017 images and matching annotations."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Sequence
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

MAX_IMAGE_BYTES = 30 * 1024 * 1024
MAX_SUBSET_IMAGES = 100


def parse_image_ids(value: str) -> list[int]:
    """Parse distinct positive COCO image IDs."""
    try:
        identifiers = [int(item.strip()) for item in value.split(",") if item.strip()]
    except ValueError as error:
        raise ValueError("COCO image IDs must be comma-separated positive integers.") from error
    if not identifiers or any(identifier <= 0 for identifier in identifiers):
        raise ValueError("Provide at least one positive COCO image ID.")
    if len(identifiers) != len(set(identifiers)):
        raise ValueError("COCO image IDs must not contain duplicates.")
    return identifiers


def select_coco_records(
    annotations: dict[str, Any],
    image_ids: Sequence[int],
    limit: int,
) -> dict[str, Any]:
    """Select images and retain only their matching ground-truth annotations."""
    if (
        isinstance(limit, bool)
        or not isinstance(limit, int)
        or not 1 <= limit <= MAX_SUBSET_IMAGES
    ):
        raise ValueError(f"Subset limit must be between 1 and {MAX_SUBSET_IMAGES}.")
    if len(image_ids) > limit:
        raise ValueError(f"{len(image_ids)} IDs exceed the configured limit of {limit}.")
    images_by_id = {int(image["id"]): image for image in annotations.get("images", [])}
    missing = [image_id for image_id in image_ids if image_id not in images_by_id]
    if missing:
        raise ValueError(f"Image IDs are missing from the local COCO annotations: {missing}")
    selected = set(image_ids)
    output = dict(annotations)
    output["images"] = [images_by_id[image_id] for image_id in image_ids]
    output["annotations"] = [
        annotation
        for annotation in annotations.get("annotations", [])
        if int(annotation["image_id"]) in selected
    ]
    return output


def build_yolo_labels(subset: dict[str, Any]) -> dict[str, str]:
    """Convert selected COCO boxes to normalized YOLO rows by image filename."""
    categories = subset.get("categories", [])
    category_to_class = {
        int(category["id"]): index for index, category in enumerate(categories)
    }
    image_by_id = {int(image["id"]): image for image in subset.get("images", [])}
    label_rows: dict[str, list[str]] = {image["file_name"]: [] for image in image_by_id.values()}

    for annotation in subset.get("annotations", []):
        image_id = int(annotation["image_id"])
        category_id = int(annotation["category_id"])
        image = image_by_id[image_id]
        if category_id not in category_to_class or annotation.get("iscrowd", 0):
            continue
        image_width = float(image["width"])
        image_height = float(image["height"])
        x, y, box_width, box_height = map(float, annotation["bbox"])
        x1 = max(0.0, x)
        y1 = max(0.0, y)
        x2 = min(image_width, x + box_width)
        y2 = min(image_height, y + box_height)
        if image_width <= 0 or image_height <= 0 or x2 <= x1 or y2 <= y1:
            continue

        center_x = ((x1 + x2) / 2) / image_width
        center_y = ((y1 + y2) / 2) / image_height
        normalized_width = (x2 - x1) / image_width
        normalized_height = (y2 - y1) / image_height
        label_rows[image["file_name"]].append(
            f"{category_to_class[category_id]} {center_x:.6f} {center_y:.6f} "
            f"{normalized_width:.6f} {normalized_height:.6f}"
        )

    return {
        filename: "\n".join(rows) + ("\n" if rows else "")
        for filename, rows in label_rows.items()
    }


def _write_yolo_dataset_files(subset: dict[str, Any], destination: Path) -> None:
    labels_root = destination / "labels" / "val2017"
    labels_root.mkdir(parents=True, exist_ok=True)
    for filename, rows in build_yolo_labels(subset).items():
        label_path = labels_root / f"{Path(filename).stem}.txt"
        label_path.write_text(rows, encoding="utf-8")

    dataset_root = destination.resolve().as_posix()
    yaml_lines = [
        f"path: {json.dumps(dataset_root)}",
        "val: images/val2017",
        "names:",
    ]
    for class_index, category in enumerate(subset.get("categories", [])):
        yaml_lines.append(f"  {class_index}: {json.dumps(str(category['name']) , ensure_ascii=False)}")
    (destination / "subset.yaml").write_text("\n".join(yaml_lines) + "\n", encoding="utf-8")


def _download_coco_image(url: str, destination: Path) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or parsed.hostname != "images.cocodataset.org":
        raise ValueError("COCO image URL must be an official images.cocodataset.org URL.")
    if parsed.scheme == "http":
        url = parsed._replace(scheme="https").geturl()
    request = Request(url, headers={"User-Agent": "SmartSceneAnalyzer/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            if not response.headers.get_content_type().startswith("image/"):
                raise RuntimeError(f"Expected an image response for {url}.")
            content = response.read(MAX_IMAGE_BYTES + 1)
    except (HTTPError, URLError, TimeoutError) as error:
        raise RuntimeError(f"COCO image download failed: {error}") from error
    if not content or len(content) > MAX_IMAGE_BYTES:
        raise RuntimeError(f"COCO image is empty or exceeds {MAX_IMAGE_BYTES // (1024 * 1024)} MiB.")
    destination.write_bytes(content)


def prepare_subset(
    annotations_path: Path,
    image_ids: Sequence[int],
    destination: Path,
    limit: int,
) -> tuple[Path, list[Path]]:
    """Save filtered COCO ground truth and fetch only its explicitly selected images."""
    if destination.exists() and any(destination.iterdir()):
        raise FileExistsError(
            f"Output directory is not empty: {destination}. Choose a new empty directory "
            "to avoid mixing this selection with stale images or labels."
        )
    if not annotations_path.is_file():
        raise FileNotFoundError(f"Local COCO annotations not found: {annotations_path}")
    source = json.loads(annotations_path.read_text(encoding="utf-8"))
    subset = select_coco_records(source, image_ids, limit)
    image_directory = destination / "images" / "val2017"
    image_directory.mkdir(parents=True, exist_ok=True)
    annotation_output = destination / "instances_selected.json"
    annotation_output.write_text(
        json.dumps(subset, indent=2) + "\n",
        encoding="utf-8",
    )

    image_paths: list[Path] = []
    for image in subset["images"]:
        filename = Path(image["file_name"]).name
        image_path = image_directory / filename
        if not image_path.is_file():
            image_url = image.get("coco_url")
            if not image_url:
                raise ValueError(f"COCO image {image['id']} has no coco_url.")
            _download_coco_image(str(image_url), image_path)
        image_paths.append(image_path)
    _write_yolo_dataset_files(subset, destination)
    return annotation_output, image_paths


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--annotations", type=Path, required=True, help="Path to a locally obtained COCO val2017 JSON.")
    parser.add_argument("--image-ids", required=True, help="Explicit comma-separated image IDs from that JSON.")
    parser.add_argument("--limit", type=int, default=30, help="Hard maximum number of selected images.")
    parser.add_argument(
        "--confirm-download",
        action="store_true",
        help="Required before any selected image is downloaded.",
    )
    parser.add_argument("--output", type=Path, default=Path("data/coco/selected_subset"))
    arguments = parser.parse_args(argv)
    if not 1 <= arguments.limit <= MAX_SUBSET_IMAGES:
        parser.error(f"--limit must be between 1 and {MAX_SUBSET_IMAGES}.")
    if not arguments.confirm_download:
        parser.error("No files were downloaded. Rerun with --confirm-download to proceed.")
    try:
        image_ids = parse_image_ids(arguments.image_ids)
        annotation_path, image_paths = prepare_subset(
            arguments.annotations,
            image_ids,
            arguments.output,
            arguments.limit,
        )
    except (OSError, ValueError, RuntimeError, json.JSONDecodeError) as error:
        parser.error(str(error))
    print(f"Saved {len(image_paths)} selected images, YOLO labels, and matching annotations to {annotation_path}.")
    print(f"Evaluation dataset configuration: {arguments.output / 'subset.yaml'}")
    print("Respect COCO terms; this subset is for evaluation, not automatic model training.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
