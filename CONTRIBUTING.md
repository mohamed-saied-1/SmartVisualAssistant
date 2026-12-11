# Contributing

Thank you for helping improve Smart Visual Assistant.

## Before opening a pull request

1. Open an issue for substantial changes so the scope can be discussed.
2. Keep changes focused and preserve the local-first inference model.
3. Do not commit model weights, private datasets, API keys, credentials, local configuration, or generated outputs.
4. Preserve the evidence boundary: YOLO detections and BLIP captions must remain distinguishable in the UI and API.
5. Add or update tests for behavior changes.

## Local checks

Backend:

```powershell
python -m unittest tests.test_api_service tests.test_model_independent_core -v
```

Frontend:

```powershell
cd frontend
npm ci
npm test
npm run typecheck
npm run build
```

Repository hooks:

```powershell
python -m pip install pre-commit
pre-commit install
pre-commit run --all-files
```

## Pull requests

Include the problem, the implementation summary, test results, screenshots for UI changes, and any model/configuration implications. Never include screenshots containing personal or copyrighted material unless you have permission to publish them.
