<div align="center">
  <h1>Smart Visual Assistant</h1>
  <p><strong>See · Understand · Describe</strong></p>
  <p>An AI-powered, local-first computer-vision assistant for live camera analysis and image understanding.</p>

  <p>
    <a href="https://github.com/mohamed-saied-1/SmartVisualAssistant/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mohamed-saied-1/SmartVisualAssistant/actions/workflows/ci.yml/badge.svg"></a>
    <a href="https://github.com/mohamed-saied-1/SmartVisualAssistant/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/mohamed-saied-1/SmartVisualAssistant/actions/workflows/codeql.yml/badge.svg"></a>
    <img alt="Python 3.13" src="https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white">
    <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=111827">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white">
    <img alt="FastAPI" src="https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white">
    <img alt="Vite" src="https://img.shields.io/badge/Frontend-Vite-646CFF?logo=vite&logoColor=white">
    <img alt="Computer Vision" src="https://img.shields.io/badge/AI-Computer%20Vision-8B5CF6">
  </p>
</div>

<p align="center">
  <img src="docs/assets/dashboard-camera-idle.png" alt="Smart Visual Assistant dashboard with the camera idle" width="100%">
</p>

<p align="center"><em>Live camera dashboard — camera access is opt-in and starts only after the user presses Start Camera.</em></p>

<p align="center">
  <img src="docs/assets/dashboard-image-analysis.png" alt="Smart Visual Assistant image-analysis dashboard showing detection boxes and scene description" width="100%">
</p>

<p align="center"><em>Image analysis — YOLO detections, confidence scores, and BLIP caption context are presented separately.</em></p>

---

## Overview

Smart Visual Assistant combines object detection, image captioning, caption NLP, and evidence-aware scene fusion in a local web application. It supports two primary ways to analyze a scene:

- **Live camera:** the browser captures individual frames after explicit user permission and sends them to a local FastAPI service for analysis.
- **Image analysis:** a user selects a local JPG, PNG, or WebP image for object detection and optional caption generation.

The current application uses **React + TypeScript + Vite** for the frontend and **FastAPI** for the local API. The existing computer-vision pipeline is reused rather than reimplemented in the UI layer.

> **Evidence boundary:** YOLO detections are detector outputs. BLIP captions are model-generated, unverified context. A caption is not treated as ground truth, and a missing mention is not evidence that an object is absent.

## Highlights

| Area | Capability |
|---|---|
| Object detection | Local YOLO11n checkpoint, class labels, confidence scores, pixel-space bounding boxes |
| Image captioning | Optional local BLIP image captioning; disabled when local model files are unavailable |
| Scene understanding | Object inventory, conservative scene-category inference, and evidence-aware fusion |
| Caption NLP | Sentence/token features, keywords, noun phrases, and optional spaCy entities; local heuristic fallback |
| Live camera | Explicit browser permission, one frame in flight, frame skipping instead of request queuing |
| Image analysis | JPG/PNG/WebP upload with validation and a 20 MiB upload limit |
| Speech | Browser-native read-aloud for the description shown on screen |
| Privacy | Localhost API; frames are processed locally and are not recorded by the application |

## Product architecture

<p align="center"><img src="docs/assets/architecture.svg" alt="Smart Visual Assistant system architecture" width="100%"></p>

```mermaid
flowchart LR
    U[User] --> FE[React + TypeScript + Vite]
    FE -->|Live JPEG frame / selected image| API[FastAPI on 127.0.0.1]
    API --> VAL[Image validation and normalization]
    VAL --> YOLO[YOLO11n detector]
    VAL -->|Optional caption request| BLIP[BLIP captioner]
    YOLO --> INV[Object inventory and scene inference]
    BLIP --> NLP[Caption NLP]
    INV --> FUSE[Evidence-aware scene fusion]
    NLP --> FUSE
    FUSE --> RES[Structured analysis response]
    RES --> FE
    FE --> UI[Bounding boxes, detections, scene text, speech]
```

### Live-frame request lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as React frontend
    participant Camera as Browser camera
    participant API as Local FastAPI
    participant YOLO as YOLO11n
    User->>Browser: Press Start Camera
    Browser->>Camera: Request camera permission
    Camera-->>Browser: Video stream
    loop While camera is active
        Browser->>Browser: Capture one frame when no request is in flight
        Browser->>API: POST /api/live/analyze
        API->>YOLO: Detect objects
        YOLO-->>API: Labels, scores, boxes
        API-->>Browser: Structured detections
        Browser->>Browser: Update overlay and object panels
    end
    User->>Browser: Stop Camera / leave page
    Browser->>Camera: Stop media tracks
```

### Analysis and evidence flow

```mermaid
flowchart TD
    IMG[RGB image] --> DET[YOLO object detections]
    IMG --> CAP{Caption requested?}
    CAP -->|Yes| BLIP[BLIP caption]
    CAP -->|No| NONE[No caption]
    DET --> COUNTS[Object counts and detector evidence]
    BLIP --> NLP[Caption NLP features]
    NONE --> FUSION[Scene fusion]
    COUNTS --> FUSION
    NLP --> FUSION
    FUSION --> OUT[Description with evidence provenance]
```

More detail: [Architecture notes](docs/architecture.md) · [Model setup](docs/model-setup.md).

## Repository layout

```text
.
├── .github/                 # CI, CodeQL, dependency review, issue templates
├── data/                    # Local datasets; large/private data is not committed
├── docs/                    # Architecture, model setup, screenshots
├── frontend/                # React + TypeScript + Vite application
├── models/                  # Local model files (weights are intentionally not tracked)
├── notebooks/               # Combined research / experiment notebook
├── scripts/                 # Windows setup and start scripts; explicit data helpers
├── src/
│   ├── analysis/            # Caption NLP, scene analysis, evidence-aware fusion
│   ├── api/                 # FastAPI routes, schemas, settings, inference service
│   ├── captioning/           # Local BLIP captioner
│   ├── detection/            # Lazy local-checkpoint YOLO detector
│   └── utils/                # Device, image, and visualization helpers
├── tests/                   # Offline unit and API tests
├── config.example.yaml      # Safe starter configuration
└── requirements-ui.txt      # Additive FastAPI/UI requirements
```

The public package focuses on the supported **React + FastAPI** application. The legacy Streamlit demo is deliberately omitted from the public source bundle to keep the documented runtime unambiguous.

## Quick start — Windows 11

### 1. Prerequisites

- Python 3.13 (64-bit).
- Node.js 24 or another supported current LTS release.
- Git.
- A modern browser (Chrome, Edge, or Firefox).
- For GPU inference: a compatible NVIDIA driver and a PyTorch build selected for the machine's CUDA/runtime combination. CPU inference is also supported.

### 2. Create and prepare the Python environment

Create a virtual environment from the repository root:

```powershell
py -3.13 -m venv .venv_sva
.\.venv_sva\Scripts\Activate.ps1
python -m pip install --upgrade pip
```

Install a suitable PyTorch/TorchVision build using the [official PyTorch selector](https://pytorch.org/get-started/locally/) **before** installing the remaining ML packages. Then install the project's core and UI/API dependencies:

```powershell
python -m pip install -r requirements.txt
python -m pip install -r requirements-ui.txt
```

If you are setting up a minimal environment manually, ensure the matching PyTorch/TorchVision build, Ultralytics, Transformers, Pillow, and PyYAML are installed. Do not copy a virtual environment between machines; create it locally.

### 3. Prepare local model files

Model weights are not committed to this repository. Follow [docs/model-setup.md](docs/model-setup.md) to obtain the YOLO checkpoint and the optional BLIP files, then place them in the paths referenced by your local configuration.

Create a local config from the tracked example:

```powershell
Copy-Item config.example.yaml config.yaml
```

`config.yaml` is ignored by Git so machine-specific paths and settings remain local.

### 4. Install frontend dependencies

```powershell
Push-Location .\frontend
npm ci
Pop-Location
```

### 5. Start the application

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start_smart_visual_assistant.ps1 -Python "$PWD\.venv_sva\Scripts\python.exe"
```

The launcher starts:

- Frontend: <http://127.0.0.1:5173>
- Local API: <http://127.0.0.1:8000>
- Interactive API documentation: <http://127.0.0.1:8000/docs>

The API binds to localhost. Camera access requires opening the UI through `127.0.0.1` or `localhost`, then explicitly granting browser camera permission.

### Manual start

Terminal 1 — API:

```powershell
.\.venv_sva\Scripts\python.exe -m src.api
```

Terminal 2 — frontend:

```powershell
cd frontend
npm run dev
```

## API surface

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Reports detector, captioner, NLP, device, config, and sample status without forcing model loading |
| `GET` | `/api/config` | Safe UI defaults, upload limit, accepted image types, and live settings |
| `POST` | `/api/analyze` | Analyze a still image; optional BLIP caption |
| `POST` | `/api/live/analyze` | Analyze one camera frame; returns a busy response rather than queueing overlapping inference |
| `GET` | `/api/samples` | List the configured local sample bank by index |
| `GET` | `/api/samples/{index}/image` | Retrieve a sample by index; arbitrary filesystem paths are not accepted |

See the generated API docs at <http://127.0.0.1:8000/docs> while the backend is running.

## Testing and quality gates

Run the backend tests with the selected project environment:

```powershell
.\.venv_sva\Scripts\python.exe -m unittest tests.test_api_service tests.test_model_independent_core -v
```

Run frontend checks:

```powershell
Push-Location .\frontend
npm ci
npm test
npm run typecheck
npm run build
Pop-Location
```

The offline backend tests use fake detector/captioner implementations; they do not require model weights, a webcam, or a GPU. The frontend suite covers camera lifecycle, frame-loop behavior, geometry, scene utilities, speech state, and UI components. CI runs these checks without downloading ML weights.

## GitHub automation and developer hooks

This repository is configured with multiple guardrails:

- **CI workflow:** backend unit tests plus frontend tests, typecheck, and production build on pushes and pull requests.
- **CodeQL:** static security analysis for Python and JavaScript/TypeScript.
- **Dependency Review:** checks dependency changes introduced by pull requests.
- **Dependabot:** scheduled updates for Python, npm, and GitHub Actions dependencies.
- **pre-commit:** whitespace, YAML/JSON syntax, merge-conflict markers, private-key detection, large-file checks, and other repository hygiene checks.

Install the local hooks after cloning:

```powershell
python -m pip install pre-commit
pre-commit install
pre-commit run --all-files
```

Recommended repository settings after the first push: protect `main`, require the `CI / backend` and `CI / frontend` checks, require pull requests, and enable dependency graph/security alerts.

## Privacy, safety, and limitations

- Camera access begins only after explicit user action and browser permission.
- Camera frames are sent to the local API on `127.0.0.1`; the application does not record a video stream.
- Still-image uploads are validated and limited to 20 MiB by the API.
- Live requests are not intentionally queued; a busy detector returns a busy response so the browser can skip a frame.
- Model loading is lazy. First inference can take longer than subsequent requests.
- BLIP captioning is optional and may be unavailable if local model files are missing. Detection remains usable without it.
- Scene categories are conservative and only inferred when detector evidence is sufficiently clear.
- Inference speed and memory use depend on the device, model files, image size, and concurrent applications.

## Screenshots and third-party assets

The screenshots above show the application interface. The image-analysis screenshot contains a third-party entertainment image as test content; verify you have permission to redistribute that depicted image in a public repository. The YOLO/BLIP model weights are also governed by their upstream terms and are not redistributed here.

## License

No license has been added yet. Public visibility does not automatically grant permission to reuse this code, screenshots, or third-party model assets. Add a license only after confirming the rights for the project code and bundled visual assets.

---

<div align="center">
  <sub>Built as an academic computer-vision project · Local-first inference · Evidence-aware scene understanding</sub>
</div>
