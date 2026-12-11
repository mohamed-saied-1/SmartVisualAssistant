"""Search Pexels and download only explicitly selected, attributed photos."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Sequence
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT)) if str(PROJECT_ROOT) not in sys.path else None

PEXELS_API_URL = "https://api.pexels.com/v1/search"
PEXELS_LICENSE_URL = "https://www.pexels.com/license/"
VALID_CATEGORIES = (
    "office",
    "kitchen",
    "bedroom",
    "street",
    "living_room",
    "outdoor",
)
MAX_IMAGE_BYTES = 20 * 1024 * 1024


def parse_photo_ids(value: str) -> list[int]:
    """Parse distinct positive Pexels photo IDs from a comma-separated string."""
    try:
        identifiers = [int(item.strip()) for item in value.split(",") if item.strip()]
    except ValueError as error:
        raise ValueError("Photo IDs must be comma-separated positive integers.") from error
    if not identifiers or any(identifier <= 0 for identifier in identifiers):
        raise ValueError("Provide at least one positive photo ID.")
    if len(identifiers) != len(set(identifiers)):
        raise ValueError("Photo IDs must not contain duplicates.")
    return identifiers


def search_photos(query: str, limit: int) -> list[dict[str, Any]]:
    """Search the Pexels API; callers must opt in by invoking this function."""
    api_key = os.environ.get("PEXELS_API_KEY")
    if not api_key:
        raise RuntimeError("Set the PEXELS_API_KEY environment variable before searching.")
    if not query.strip():
        raise ValueError("Search query cannot be empty.")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 80:
        raise ValueError("Pexels search limit must be between 1 and 80.")

    url = f"{PEXELS_API_URL}?{urlencode({'query': query, 'per_page': limit})}"
    request = Request(url, headers={"Authorization": api_key, "User-Agent": "SmartSceneAnalyzer/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Pexels search failed: {error}") from error

    photos = payload.get("photos")
    if not isinstance(photos, list):
        raise RuntimeError("Pexels returned an unexpected response without a photos list.")
    return photos


def select_photos(
    photos: Sequence[dict[str, Any]],
    photo_ids: Sequence[int],
    limit: int,
) -> list[dict[str, Any]]:
    """Return only requested search results, preserving the user's ID order."""
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise ValueError("Download limit must be a positive integer.")
    if len(photo_ids) > limit:
        raise ValueError(f"{len(photo_ids)} IDs exceed the configured limit of {limit}.")
    by_id = {int(photo["id"]): photo for photo in photos if "id" in photo}
    missing = [photo_id for photo_id in photo_ids if photo_id not in by_id]
    if missing:
        raise ValueError(f"Selected photo IDs were not in the search results: {missing}")
    return [by_id[photo_id] for photo_id in photo_ids]


def _safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "-", value).strip("-_").lower()
    return cleaned or "pexels-photo"


def _download_image(url: str, destination: Path) -> None:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != "images.pexels.com":
        raise ValueError("Pexels image URL must use HTTPS on images.pexels.com.")
    request = Request(url, headers={"User-Agent": "SmartSceneAnalyzer/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            content_type = response.headers.get_content_type()
            if not content_type.startswith("image/"):
                raise RuntimeError(f"Expected an image response, received {content_type}.")
            content = response.read(MAX_IMAGE_BYTES + 1)
    except (HTTPError, URLError, TimeoutError) as error:
        raise RuntimeError(f"Image download failed: {error}") from error
    if len(content) > MAX_IMAGE_BYTES:
        raise RuntimeError(f"Image exceeds the {MAX_IMAGE_BYTES // (1024 * 1024)} MiB download limit.")
    if not content:
        raise RuntimeError("Pexels returned an empty image.")
    destination.write_bytes(content)


def download_selected_photos(
    photos: Sequence[dict[str, Any]],
    category: str,
    destination_root: str | Path,
) -> list[Path]:
    """Download selected photos and append attribution metadata without duplicates."""
    if category not in VALID_CATEGORIES:
        raise ValueError(f"Category must be one of: {', '.join(VALID_CATEGORIES)}.")
    root = Path(destination_root)
    category_dir = root / category
    metadata_path = root / "metadata" / "image_metadata.json"
    metadata_path.parent.mkdir(parents=True, exist_ok=True)
    category_dir.mkdir(parents=True, exist_ok=True)

    if metadata_path.exists():
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        records = metadata.get("images")
        if not isinstance(records, list):
            raise ValueError(f"Invalid image metadata format: {metadata_path}")
    else:
        metadata = {"images": []}
        records = metadata["images"]

    existing_ids = {
        record.get("attribution", {}).get("pexels_photo_id")
        for record in records
    }
    downloaded: list[Path] = []
    for photo in photos:
        photo_id = int(photo["id"])
        if photo_id in existing_ids:
            continue
        image_url = photo.get("src", {}).get("original")
        photographer = str(photo.get("photographer", "Unknown photographer"))
        if not image_url:
            raise ValueError(f"Pexels photo {photo_id} has no original image URL.")
        filename = f"pexels-{_safe_filename(photographer)}-{photo_id}.jpg"
        image_path = category_dir / filename
        if image_path.exists():
            raise FileExistsError(
                f"Image already exists without matching metadata: {image_path}; "
                "review it manually instead of overwriting."
            )

        _download_image(str(image_url), image_path)
        records.append(
            {
                "filename": f"{category}/{filename}",
                "source": "Pexels",
                "category": category,
                "category_reviewed": False,
                "expected_objects": [],
                "labels_verified": False,
                "reference_caption": None,
                "attribution": {
                    "photographer": photographer,
                    "photographer_url": photo.get("photographer_url"),
                    "photo_url": photo.get("url"),
                    "license_url": PEXELS_LICENSE_URL,
                    "pexels_photo_id": photo_id,
                },
            }
        )
        existing_ids.add(photo_id)
        downloaded.append(image_path)

    metadata_path.write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return downloaded


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--category", required=True, choices=VALID_CATEGORIES)
    parser.add_argument("--query", help="Pexels search query; defaults to the category name.")
    parser.add_argument("--limit", type=int, default=5, help="Maximum selected downloads (1–80).")
    parser.add_argument(
        "--photo-ids",
        help="Comma-separated IDs selected from the search results. Omit to search only.",
    )
    parser.add_argument("--confirm-download", action="store_true", help="Required to download selected photos.")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "data" / "sample_images")
    arguments = parser.parse_args(argv)

    if not 1 <= arguments.limit <= 80:
        parser.error("--limit must be between 1 and 80.")
    if arguments.photo_ids and not arguments.confirm_download:
        parser.error("Selected downloads require the explicit --confirm-download flag.")
    query = arguments.query or arguments.category.replace("_", " ")
    photos = search_photos(query, arguments.limit)
    if not arguments.photo_ids:
        for photo in photos:
            print(
                f"{photo.get('id')}: {photo.get('photographer')} — "
                f"{photo.get('alt') or '(no alt text)'}"
            )
        print("Review results, then rerun with --photo-ids and --confirm-download.")
        return 0
    try:
        selected_ids = parse_photo_ids(arguments.photo_ids)
        selected = select_photos(photos, selected_ids, arguments.limit)
        paths = download_selected_photos(selected, arguments.category, arguments.output)
    except (RuntimeError, ValueError, OSError, json.JSONDecodeError) as error:
        parser.error(str(error))
    print(f"Downloaded {len(paths)} selected image(s); inspect and manually label metadata.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
