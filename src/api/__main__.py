"""``python -m src.api`` -- start the API on 127.0.0.1 only."""

import argparse

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Smart Visual Assistant API (local only)")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    uvicorn.run("src.api.api:app", host="127.0.0.1", port=args.port, log_level="info")


if __name__ == "__main__":
    main()
