"""Local caption NLP: lexical features, noun phrases, entities, and YOLO matches.

Uses an installed spaCy pipeline when available and a small transparent
heuristic when no local language model is installed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Iterable

from src.detection.detector import Detection

_TOKEN_RE = re.compile(r"[\w]+(?:['\u2019][\w]+)?", re.UNICODE)
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+|\n+")
_STOPWORDS = frozenset(
    "a an and are as at be been being by for from has have he her his in is it "
    "its of on or that the their this to was were with while"
    .split()
)
_VISUAL_NOUNS = frozenset("""
 person people man woman boy girl child dog cat bird horse sheep cow elephant bear
 zebra giraffe backpack umbrella handbag tie suitcase frisbee skis snowboard ball
 kite bat glove skateboard surfboard racket bottle glass cup fork knife spoon bowl
 banana apple sandwich orange broccoli carrot hotdog pizza donut cake chair couch
 sofa potted plant bed dining table toilet tv television laptop mouse remote keyboard
 cellphone phone microwave oven toaster sink refrigerator book clock vase scissors
 teddy bear hair drier toothbrush traffic light fire hydrant stop sign parking meter
 bench car automobile truck bus train motorcycle bicycle boat airplane bike
 monitor desk computer screen room kitchen bedroom office street sidewalk road field
 beach mountain sky tree grass water building floor wall door window food plate
 shirt jacket shoe
""".split())
_VISUAL_ADJECTIVES = frozenset("""
 small large big little young old red blue green black white brown gray grey yellow
 orange pink purple golden wooden metal bright dark light sunny cloudy snowy busy
 empty crowded indoor outdoor beautiful colorful tall short sitting standing
""".split())
_LABEL_ALIASES = {
    "person": ("person", "people", "man", "men", "woman", "women", "boy", "boys", "girl", "girls", "child", "children", "human"),
    "bicycle": ("bicycle", "bike"),
    "motorcycle": ("motorcycle", "motorbike"),
    "airplane": ("airplane", "plane"),
    "couch": ("couch", "sofa"),
    "tv": ("tv", "television"),
    "cell phone": ("cell phone", "cellphone", "mobile phone", "phone"),
    "refrigerator": ("refrigerator", "fridge"),
}


@dataclass(frozen=True)
class CaptionNLP:
    """Inspectable linguistic features from a caption, not factual validation."""

    sentences: tuple[str, ...]
    tokens: tuple[str, ...]
    keywords: tuple[str, ...]
    mentioned_detected_classes: tuple[str, ...]
    keywords_not_matching_detected_classes: tuple[str, ...]
    noun_phrases: tuple[str, ...]
    named_entities: tuple[tuple[str, str], ...]
    noun_phrases_matching_detections: tuple[str, ...]
    noun_phrases_without_detection_match: tuple[str, ...]
    nlp_backend: str


@lru_cache(maxsize=2)
def _load_spacy_pipeline(model_name: str) -> object | None:
    """Load an already-installed spaCy pipeline; never download model files."""
    try:
        import spacy
        return spacy.load(model_name)
    except (ImportError, OSError):
        return None


def _heuristic_noun_phrases(text: str) -> tuple[str, ...]:
    """Find common visual noun phrases when no local parser is installed."""
    words = [token.casefold() for token in _TOKEN_RE.findall(text)]
    phrases: list[str] = []
    for index, token in enumerate(words):
        if token not in _VISUAL_NOUNS:
            continue
        start = index
        while start > 0 and index - start < 2 and words[start - 1] in _VISUAL_ADJECTIVES:
            start -= 1
        phrase = " ".join(words[start:index + 1])
        if phrase not in phrases:
            phrases.append(phrase)
    return tuple(phrases)


def _contains_phrase(text: str, phrase: str) -> bool:
    """Match a class phrase on word boundaries, including simple plurals."""
    words = [re.escape(token) for token in _TOKEN_RE.findall(phrase.casefold())]
    if not words:
        return False
    last = words[-1] + r"(?:s|es)?"
    pattern = r"\b" + r"\s+".join([*words[:-1], last]) + r"\b"
    return re.search(pattern, text, flags=re.IGNORECASE) is not None


def caption_mentions_label(caption: str, label: str) -> bool:
    """Match a detector label against its common caption synonyms."""
    normalized_label = label.casefold().strip()
    aliases = _LABEL_ALIASES.get(normalized_label, (normalized_label,))
    return any(_contains_phrase(caption, alias) for alias in aliases)


def analyze_caption_nlp(
    caption: str,
    detections: Iterable[Detection] = (),
    *,
    max_keywords: int = 8,
    spacy_model: str = "en_core_web_sm",
) -> CaptionNLP:
    """Extract sentence/token counts, frequent keywords, and label mentions.

    This small local baseline needs no downloads. It does not infer entities,
    relations, or truth from the caption.
    """
    if not isinstance(caption, str):
        raise ValueError("Caption must be text.")
    if isinstance(max_keywords, bool) or not isinstance(max_keywords, int) or max_keywords < 1:
        raise ValueError("max_keywords must be a positive integer.")
    if not isinstance(spacy_model, str) or not spacy_model.strip():
        raise ValueError("spaCy model name cannot be empty.")

    text = caption.strip()
    sentences = tuple(part.strip() for part in _SENTENCE_RE.split(text) if part.strip())
    tokens = tuple(token.casefold() for token in _TOKEN_RE.findall(text))
    frequencies: dict[str, int] = {}
    for token in tokens:
        if token not in _STOPWORDS and len(token) > 1 and not token.isnumeric():
            frequencies[token] = frequencies.get(token, 0) + 1
    keywords = tuple(
        token for token, _ in sorted(frequencies.items(), key=lambda item: (-item[1], item[0]))[:max_keywords]
    )

    labels = tuple(dict.fromkeys(item.label.strip() for item in detections if item.label.strip()))
    mentioned = tuple(label for label in labels if caption_mentions_label(text, label))
    grounded_terms = {
        token
        for label in mentioned
        for alias in _LABEL_ALIASES.get(label.casefold(), (label,))
        for token in _TOKEN_RE.findall(alias.casefold())
    }
    unmatched = tuple(keyword for keyword in keywords if keyword not in grounded_terms)

    pipeline = _load_spacy_pipeline(spacy_model)
    try:
        if pipeline is None or not text:
            raise ValueError("No local spaCy pipeline is available.")
        doc = pipeline(text)
        noun_phrases = tuple(dict.fromkeys(chunk.text.strip().casefold() for chunk in doc.noun_chunks))
        named_entities = tuple(dict.fromkeys((entity.text.strip(), entity.label_) for entity in doc.ents))
        backend = f"spaCy ({spacy_model})"
    except ValueError:
        noun_phrases = _heuristic_noun_phrases(text)
        named_entities = ()
        backend = "local heuristic (spaCy model unavailable)"

    matched_phrases = tuple(
        phrase for phrase in noun_phrases
        if any(caption_mentions_label(phrase, label) for label in labels)
    )
    unmatched_phrases = tuple(phrase for phrase in noun_phrases if phrase not in matched_phrases)
    return CaptionNLP(
        sentences, tokens, keywords, mentioned, unmatched, noun_phrases,
        named_entities, matched_phrases, unmatched_phrases, backend,
    )
