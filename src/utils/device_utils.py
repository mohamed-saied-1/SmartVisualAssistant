"""Shared device selection for optional Torch-backed models."""

from __future__ import annotations


def resolve_torch_device(device: str) -> str:
    """Resolve ``auto`` and verify requested Torch acceleration is available."""
    if not isinstance(device, str) or not device.strip():
        raise ValueError("Device must be 'auto', 'cpu', or a valid Torch device.")
    if device == "cpu":
        return device

    try:
        import torch
    except ImportError as error:
        raise RuntimeError(
            "PyTorch is required for model inference. Install the CPU or CUDA "
            "build from https://pytorch.org/get-started/locally/."
        ) from error

    if device == "auto":
        return "cuda:0" if torch.cuda.is_available() else "cpu"

    try:
        requested_device = torch.device(device)
    except (RuntimeError, ValueError) as error:
        raise ValueError(f"Invalid Torch device: {device!r}.") from error

    if requested_device.type == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError("CUDA was requested, but this PyTorch environment has no CUDA device.")
        if requested_device.index is not None and requested_device.index >= torch.cuda.device_count():
            raise RuntimeError(f"CUDA device index {requested_device.index} is not available.")
    if requested_device.type == "mps":
        mps = getattr(torch.backends, "mps", None)
        if mps is None or not mps.is_available():
            raise RuntimeError("MPS was requested, but this PyTorch environment has no MPS device.")
    return str(requested_device)
