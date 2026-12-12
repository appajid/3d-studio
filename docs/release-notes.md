# 3D Studio v0.7.7-rc1

Public prerelease for Apple Silicon Macs · December 13, 2026

This build gives early testers a local workflow for designing a part, inspecting it, saving an editable project and preparing it for printing.

- **Design** includes editable shape presets, face-aligned sketching with exact dimensions, linked Assets components and editable linear and circular patterns.
- **Guided lessons** cover creating and measuring a solid, saving and reopening the project, and checking dimensions after STL reimport.
- **Print Setup** supports offline P1S layer preview and local G-code export with the separate OrcaSlicer 2.5.3 installation and pinned presets.

## Verified for this beta

First launch reached Design from a fresh macOS account on an Apple Silicon Mac mini running macOS 27.0.1. The guided VoiceOver checks passed, including the next Tab destination after the save and inspection transitions. The practice box and its STL measured **40 × 24 × 26 mm**, and Inspect reported **24,960 mm³**. The offline P1S workflow produced a **130-layer** preview and a local G-code export.

Hardware verification for the P2S, X2D and H2 family, and cross-brand connection and monitoring, remain open. This prerelease’s P1S test covers local preparation through export. The app is ad hoc signed, so macOS may block a downloaded copy.

[Install steps](install.md) · [Feedback instructions](feedback.md)
