"""Deepfake detection model definitions, single/ensemble engine, and checkpoint loader."""

from dataclasses import dataclass
import json
import math
import os
from pathlib import Path
from PIL import Image
import timm
import torch
import torch.nn as nn

from app.config import Settings
from app.preprocessing.transforms import PreprocessConfig, preprocess_batch


class CheckpointLoadError(RuntimeError):
    """Raised when an explicit checkpoint or ensemble manifest is invalid or corrupted."""


def resolve_device(preference: str) -> torch.device:
    if preference == "cuda" and torch.cuda.is_available():
        return torch.device("cuda")
    if preference == "cpu":
        return torch.device("cpu")
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def create_binary_backbone(arch: str, pretrained: bool = True) -> nn.Module:
    """
    Creates a single-logit binary deepfake classifier using `timm`.
    Output shape: [batch_size, 1] (raw logit for class 1 = POTENTIALLY_FAKE).
    """
    if pretrained:
        os.environ.setdefault("HF_HUB_OFFLINE", "1")
    return timm.create_model(arch, pretrained=pretrained, num_classes=1)


@dataclass
class LoadedModelMember:
    model: nn.Module
    architecture: str
    preprocess_config: PreprocessConfig
    weight: float = 1.0
    temperature: float = 1.0


@dataclass
class EngineMetadata:
    model_version: str
    architecture: str
    trained_on_deepfakes: bool
    is_calibrated: bool
    default_threshold: float
    checkpoint_status: str
    use_tta: bool = False


class DeepfakeDetectorEngine:
    """
    Unified inference engine supporting both a single CNN/ViT model and
    multi-backbone weighted ensembles with optional temperature calibration.
    """

    def __init__(
        self,
        members: list[LoadedModelMember],
        metadata: EngineMetadata,
        device: torch.device,
    ) -> None:
        if not members:
            raise CheckpointLoadError("Detector engine requires at least one model member.")
        self.members = members
        self.metadata = metadata
        self.device = device
        for member in self.members:
            member.model.to(self.device)
            member.model.eval()

    @torch.inference_mode()
    def predict_images(self, images: list[Image.Image]) -> list[float]:
        """Returns fake scores in [0, 1] for each cropped RGB image."""
        if not images:
            return []

        total_weight = sum(m.weight for m in self.members)
        if total_weight <= 0:
            total_weight = float(len(self.members))

        blended_probs = torch.zeros(len(images), dtype=torch.float32, device=self.device)

        for member in self.members:
            batch_tensor = preprocess_batch(images, member.preprocess_config).to(self.device)
            logits = member.model(batch_tensor).squeeze(-1)

            if self.metadata.use_tta:
                flipped_tensor = torch.flip(batch_tensor, dims=[3])
                flipped_logits = member.model(flipped_tensor).squeeze(-1)
                logits = 0.5 * (logits + flipped_logits)

            temp = max(0.05, float(member.temperature))
            probs = torch.sigmoid(logits / temp)
            blended_probs += (member.weight / total_weight) * probs

        return [round(float(val), 6) for val in blended_probs.detach().cpu().tolist()]


def load_single_checkpoint(
    checkpoint_path: Path, device: torch.device, default_weight: float = 1.0
) -> tuple[LoadedModelMember, dict]:
    if not checkpoint_path.exists():
        raise CheckpointLoadError(f"Checkpoint file does not exist: {checkpoint_path}")

    try:
        payload = torch.load(checkpoint_path, map_location=device, weights_only=False)
    except Exception as exc:
        raise CheckpointLoadError(f"Failed to deserialize checkpoint '{checkpoint_path.name}': {exc}") from exc

    if not isinstance(payload, dict) or "model_state_dict" not in payload or "architecture" not in payload:
        raise CheckpointLoadError(
            f"Checkpoint '{checkpoint_path.name}' is missing required keys ('architecture', 'model_state_dict')."
        )

    arch = str(payload["architecture"])
    try:
        model = create_binary_backbone(arch, pretrained=False)
        model.load_state_dict(payload["model_state_dict"], strict=True)
    except Exception as exc:
        raise CheckpointLoadError(
            f"Checkpoint '{checkpoint_path.name}' failed architecture '{arch}' state_dict verification: {exc}"
        ) from exc

    preprocess_cfg = PreprocessConfig.from_dict(payload.get("preprocess_config"))
    temperature = float(payload.get("temperature", 1.0))

    member = LoadedModelMember(
        model=model,
        architecture=arch,
        preprocess_config=preprocess_cfg,
        weight=default_weight,
        temperature=temperature,
    )
    return member, payload


def load_ensemble_manifest(
    manifest_path: Path, device: torch.device
) -> DeepfakeDetectorEngine:
    if not manifest_path.exists():
        raise CheckpointLoadError(f"Ensemble manifest not found: {manifest_path}")

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise CheckpointLoadError(f"Failed to parse ensemble manifest JSON: {exc}") from exc

    raw_members = manifest.get("members")
    if not isinstance(raw_members, list) or len(raw_members) == 0:
        raise CheckpointLoadError("Ensemble manifest must define a non-empty 'members' list.")

    loaded_members: list[LoadedModelMember] = []
    arch_names: list[str] = []

    for entry in raw_members:
        rel_path = entry.get("checkpoint_path")
        if not rel_path:
            raise CheckpointLoadError("Each ensemble member must specify 'checkpoint_path'.")
        ckpt_path = Path(rel_path)
        if not ckpt_path.is_absolute():
            ckpt_path = (manifest_path.parent / ckpt_path).resolve()

        weight = float(entry.get("weight", 1.0))
        member, _ = load_single_checkpoint(ckpt_path, device, default_weight=weight)
        if "temperature" in entry:
            member.temperature = float(entry["temperature"])
        loaded_members.append(member)
        arch_names.append(member.architecture)

    metadata = EngineMetadata(
        model_version=str(manifest.get("model_version", "deepguard-ensemble-v1.0")),
        architecture="ensemble(" + " + ".join(arch_names) + ")",
        trained_on_deepfakes=bool(manifest.get("trained_on_deepfakes", True)),
        is_calibrated=bool(manifest.get("is_calibrated", False)),
        default_threshold=float(manifest.get("decision_threshold", 0.5)),
        checkpoint_status="loaded_ensemble",
        use_tta=bool(manifest.get("use_tta", False)),
    )
    return DeepfakeDetectorEngine(loaded_members, metadata, device)


def build_baseline_engine(settings: Settings, device: torch.device) -> DeepfakeDetectorEngine:
    """
    Loads a clean ImageNet-pretrained EfficientNet-B0 backbone with a deterministic
    baseline classification head when no fine-tuned deepfake checkpoint is present.
    """
    torch.manual_seed(42)
    try:
        model = create_binary_backbone(settings.default_arch, pretrained=True)
        arch_label = f"{settings.default_arch} (imagenet-backbone-baseline)"
    except Exception:
        # Clean fallback if pretrained cache is absent in a cold environment
        model = create_binary_backbone(settings.default_arch, pretrained=False)
        arch_label = f"{settings.default_arch} (random-init-baseline)"

    member = LoadedModelMember(
        model=model,
        architecture=settings.default_arch,
        preprocess_config=PreprocessConfig(image_size=settings.image_size),
        weight=1.0,
        temperature=1.0,
    )
    metadata = EngineMetadata(
        model_version=f"baseline-{settings.default_arch}-untrained-head-v0.1",
        architecture=arch_label,
        trained_on_deepfakes=False,
        is_calibrated=False,
        default_threshold=settings.default_threshold,
        checkpoint_status="baseline_untrained_head",
        use_tta=False,
    )
    return DeepfakeDetectorEngine([member], metadata, device)


def load_detector_engine(settings: Settings) -> DeepfakeDetectorEngine:
    device = resolve_device(settings.device)

    # 1. Explicit checkpoint path overrides discovery
    if settings.checkpoint_path is not None:
        ckpt_path = Path(settings.checkpoint_path)
        if ckpt_path.suffix.lower() == ".json":
            return load_ensemble_manifest(ckpt_path, device)
        member, payload = load_single_checkpoint(ckpt_path, device)
        metadata = EngineMetadata(
            model_version=str(payload.get("model_version", ckpt_path.stem)),
            architecture=member.architecture,
            trained_on_deepfakes=bool(payload.get("trained_on_deepfakes", True)),
            is_calibrated=bool(payload.get("is_calibrated", False)),
            default_threshold=float(payload.get("decision_threshold", settings.default_threshold)),
            checkpoint_status="loaded_checkpoint",
            use_tta=bool(payload.get("use_tta", False)),
        )
        return DeepfakeDetectorEngine([member], metadata, device)

    # 2. Check for ensemble manifest in checkpoint_dir
    ensemble_manifest = settings.checkpoint_dir / "ensemble_manifest.json"
    if ensemble_manifest.exists():
        return load_ensemble_manifest(ensemble_manifest, device)

    # 3. Check for single best checkpoint in checkpoint_dir
    best_model = settings.checkpoint_dir / "best_model.pt"
    if best_model.exists():
        member, payload = load_single_checkpoint(best_model, device)
        metadata = EngineMetadata(
            model_version=str(payload.get("model_version", "deepguard-trained-v1.0")),
            architecture=member.architecture,
            trained_on_deepfakes=bool(payload.get("trained_on_deepfakes", True)),
            is_calibrated=bool(payload.get("is_calibrated", False)),
            default_threshold=float(payload.get("decision_threshold", settings.default_threshold)),
            checkpoint_status="loaded_checkpoint",
            use_tta=bool(payload.get("use_tta", False)),
        )
        return DeepfakeDetectorEngine([member], metadata, device)

    # 4. Honest baseline fallback
    return build_baseline_engine(settings, device)


def aggregate_video_scores(
    frame_scores: list[float], face_flags: list[bool]
) -> tuple[float, str]:
    """
    Aggregates frame-level scores into a video-level score.
    Uses the top-40% highest scoring face-detected frames (or all frames if no faces
    were detected) to avoid diluting localized deepfakes while resisting single-frame noise.
    """
    if not frame_scores:
        return 0.0, "empty"

    face_scores = [score for score, has_face in zip(frame_scores, face_flags) if has_face]
    if face_scores:
        target = sorted(face_scores, reverse=True)
        method = "top_40pct_face_frames_mean"
    else:
        target = sorted(frame_scores, reverse=True)
        method = "top_40pct_all_frames_mean"

    top_k = max(1, math.ceil(len(target) * 0.4))
    aggregated = sum(target[:top_k]) / top_k
    return round(float(aggregated), 6), method
