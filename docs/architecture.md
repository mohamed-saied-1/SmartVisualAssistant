# Architecture and inference flow

## Runtime components

```mermaid
flowchart TB
    subgraph Client[Browser client]
        Camera[Camera permission and MediaStream]
        UI[React + TypeScript UI]
        Overlay[Detection overlay and result panels]
        Speech[Browser speech synthesis]
    end
    subgraph Local[Local machine]
        API[FastAPI on loopback]
        Validate[Image decoding, validation, limits]
        Service[InferenceService]
        YOLO[YOLO11n local checkpoint]
        BLIP[BLIP local checkpoint - optional]
        NLP[Caption NLP / local heuristic fallback]
        Fusion[Scene inventory and evidence-aware fusion]
    end
    Camera --> UI
    UI -->|JPEG frame or uploaded image| API
    API --> Validate --> Service
    Service --> YOLO
    Service -->|when caption requested| BLIP --> NLP
    YOLO --> Fusion
    NLP --> Fusion
    Fusion -->|typed JSON response| API --> UI
    UI --> Overlay
    UI --> Speech
```

## Live frame sequence

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as React frontend
    participant Media as Browser MediaStream
    participant API as FastAPI
    participant Inference as InferenceService
    participant Detector as YOLO11n
    User->>UI: Select Live Camera and press Start
    UI->>Media: getUserMedia permission request
    Media-->>UI: Video stream
    loop Active session
        UI->>UI: Capture frame only if previous request settled
        UI->>API: POST /api/live/analyze (JPEG)
        API->>Inference: Decode and analyze
        Inference->>Detector: Predict at configured confidence
        Detector-->>Inference: Labels, confidence, pixel boxes
        Inference-->>API: Structured analysis result
        API-->>UI: JSON response or busy/error envelope
        UI->>UI: Refresh overlay and object list
    end
    User->>UI: Stop / navigate away
    UI->>Media: Stop every media track
```

## Evidence model

| Signal | Source | Meaning |
|---|---|---|
| Object label, confidence, bounding box | YOLO11n | Detector output for the submitted frame/image |
| Caption | BLIP | Model-generated natural-language context; unverified |
| Noun phrases and entities | spaCy when installed | Linguistic features extracted from the caption |
| Fallback noun phrases | Local visual-vocabulary heuristic | Lightweight NLP fallback when spaCy is unavailable |
| Object inventory | Detector labels | Counts grouped by detected class |
| Scene category | Conservative detector-label rules | Only inferred when available label evidence is sufficiently strong |
| Fused description | Scene fusion module | Keeps detector evidence and caption context distinct |

A caption that does not mention a detected class is not automatically considered false. A generated caption must not be presented as verified ground truth.

## API boundaries

The browser sends only individual image frames or selected image files to the loopback API. API request validation applies file type, byte-size, image decoding, and confidence-threshold checks. The live endpoint responds with a busy status instead of intentionally building an inference queue.

## Performance considerations

- Model construction is lazy and cached by the existing detector/captioner implementations.
- BLIP is optional and should not be run for every live frame.
- The first inference may include model loading and should be reported separately from steady-state timings.
- A 4 GB laptop GPU may require conservative frame dimensions and avoiding concurrent heavy workloads.
- The browser should skip stale frames rather than accumulate a backlog.
