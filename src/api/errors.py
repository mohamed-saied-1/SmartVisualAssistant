"""Typed, user-safe API errors (technical details are logged, never returned)."""

from __future__ import annotations

from typing import Optional


class ApiError(Exception):
    """An error that can be shown to the browser user as-is."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        hint: Optional[str] = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.hint = hint
