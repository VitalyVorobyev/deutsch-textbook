---
name: create-listening-scene
description: Create a complete Deutsch-Atlas listening dialogue with a CEFR-valid script, stable catalog cast, reviewed environmental sounds, Qwen synthesis and automatic QA. Use when adding a listening scene, drafting a listening-plan artifact, recasting a dialogue, or preparing audio for human review in Tonwerk.
---

# Create a listening scene

Create the first complete version with Tonwerk's engine (`apps/tonwerk/engine`, CLI `atlas-listening`). A scene that passes automatic QA may be published; a person's approval is optional ([ADR 0013](../../../docs/adrs/0013-designed-voices-and-automatic-publishing.md)).

## Workflow

1. Read `CLAUDE.md`, `apps/tonwerk/CLAUDE.md`, `docs/overview.md`, the matching unit in `data/listening-plan.yaml`, `data/listening-characters.yaml`, and the available source list from `atlas-listening sources list`.
2. Preserve the planned level, outcomes, vocabulary, duration window, register and speaker count. Keep every German turn inside that CEFR level.
   For a scene a task set is built on, write the script by [the recording-script rules](../../../docs/authoring/item-authoring.md#the-recordings-script).
3. Select versioned characters by role, register and usage balance. Reject every pair named in `incompatible_with`; never use a Research/private voice.
4. Write a complete structured draft. Use one identity profile per character; vary only delivery, pronunciation, pace and pause per line.
5. Select a reviewed `bed` and any necessary `event`. Store `placement_authoring: ai-assisted` and a concrete editorial reason. A context sound must not reveal a correct answer.
6. Import through the engine's CLI or API, validate, synthesize with each character's voice profile (designed voices, `qwen_tts_designed`) and run dry/final Whisper, protected-token, pace/silence, soundscape and WavLM QA.
7. Repair pronunciation through synthesis text or pronunciation overrides. Do not reroll one line's seed. If a profile seed changes, regenerate every line belonging to that character.
8. A scene that passes QA is `automatically_checked`. When the task asks for published audio, publish it with `atlas-listening scene publish <slug> --yes`. Return the local Tonwerk link, cast, sources, QA warnings and anything the editor must hear closely.

## Hard boundaries

- Never mark a human checklist or approval complete.
- Never upload source, generated or private audio.
- Never use VoiceDesign, and never clone a voice except through a consent record the engine checks: one recording, one scope, publication consent ([`docs/authoring/product-protection.md`](../../../docs/authoring/product-protection.md#consent-gated-voice-cloning)). Never add reference audio or a consent document to the repository.
- Never overwrite a published artifact directly; republish only through `scene publish` of a revision that passed automatic QA (or was approved), which backs up the bytes it replaces.
- Keep the private child clone outside casting. Use only the fictional synthetic child profile when a child is pedagogically necessary.

Read [references/handoff.md](references/handoff.md) before handing the scene to the editor.

