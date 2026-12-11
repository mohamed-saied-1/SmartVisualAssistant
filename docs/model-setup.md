# Local model setup

Model weights are intentionally not stored in Git. This keeps the public repository lightweight and avoids redistributing third-party model files without reviewing their terms.

## YOLO11n

1. Review the upstream Ultralytics model and licensing information.
2. Obtain the YOLO11n checkpoint from the official Ultralytics assets release.
3. Place the checkpoint at `models/yolo11n.pt`, or update `models.detector` in your local `config.yaml`.
4. The application checks for the local checkpoint and does not download it during startup or inference.

Official assets: <https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.pt>

## BLIP image captioning (optional)

The captioner is configured to use a local model directory and local-only loading. Obtain the Salesforce BLIP image-captioning model files separately, review the model card and usage terms, and store them under `models/blip-image-captioning-base` (or update `models.captioner` in local `config.yaml`).

Model card: <https://huggingface.co/Salesforce/blip-image-captioning-base>

A controlled download example for the pinned revision used by the project documentation:

```powershell
python -c "from huggingface_hub import snapshot_download; snapshot_download(repo_id='Salesforce/blip-image-captioning-base', revision='82a37760796d32b1411fe092ab5d4e227313294b', local_dir='models/blip-image-captioning-base', allow_patterns=['config.json','preprocessor_config.json','pytorch_model.bin','special_tokens_map.json','tokenizer.json','tokenizer_config.json','vocab.txt'])"
```

This checkpoint is approximately 990 MB. The TensorFlow checkpoint is not required by this application. Do not run this command if you already have the local model directory.

## spaCy (optional)

The project can use a local heuristic if the English spaCy pipeline is unavailable. To enable spaCy noun chunks and named entities, install the package and its English pipeline into the same project environment:

```powershell
python -m pip install spacy
python -m spacy download en_core_web_sm
```

The runtime does not download NLP model files automatically.
