"""Local-only BLIP image captioning."""

from __future__ import annotations

from functools import lru_cache
from typing import TYPE_CHECKING

from src.utils.device_utils import resolve_torch_device

if TYPE_CHECKING:
    from PIL import Image


@lru_cache(maxsize=1)
def _load_caption_components(model_name: str, device: str) -> tuple[object, object]:
    try:
        from transformers import BlipForConditionalGeneration, BlipProcessor
    except ImportError as error:
        raise RuntimeError(
            "Hugging Face Transformers is required for BLIP captioning. "
            "Install the project requirements before running inference."
        ) from error

    try:
        processor = BlipProcessor.from_pretrained(model_name, local_files_only=True)
        model = BlipForConditionalGeneration.from_pretrained(
            model_name,
            local_files_only=True,
        )
    except OSError as error:
        raise RuntimeError(
            f"BLIP model '{model_name}' could not be loaded from local files. "
            "Check that the model files are complete; automatic downloads are disabled. "
            f"Details: {error}"
        ) from error

    model.to(device)
    model.eval()
    return processor, model


class BLIPCaptioner:
    """Generate captions using a locally cached Hugging Face BLIP model.

    ``local_files_only=True`` prevents Transformers from contacting the network
    or silently downloading model weights.
    """

    def __init__(
        self,
        model_name: str = "Salesforce/blip-image-captioning-base",
        device: str = "auto",
        max_new_tokens: int = 50,
    ) -> None:
        if not model_name.strip():
            raise ValueError("Model name or local model path cannot be empty.")
        if (
            isinstance(max_new_tokens, bool)
            or not isinstance(max_new_tokens, int)
            or max_new_tokens < 1
        ):
            raise ValueError("max_new_tokens must be a positive integer.")
        self.model_name = model_name
        self.device = device
        self.max_new_tokens = max_new_tokens

    def generate_caption(self, image: Image.Image) -> str:
        """Return one caption for a Pillow image using local model files only."""
        try:
            import torch
        except ImportError as error:
            raise RuntimeError(
                "PyTorch is required for image captioning. Install the project "
                "requirements before running inference."
            ) from error

        device = resolve_torch_device(self.device)
        processor, model = _load_caption_components(self.model_name, device)
        inputs = processor(images=image.convert("RGB"), return_tensors="pt")
        inputs = {name: tensor.to(device) for name, tensor in inputs.items()}

        with torch.inference_mode():
            output = model.generate(**inputs, max_new_tokens=self.max_new_tokens)
        captions = processor.batch_decode(output, skip_special_tokens=True)
        if not captions or not captions[0].strip():
            raise RuntimeError("BLIP returned an empty caption.")
        return captions[0].strip()
