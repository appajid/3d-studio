# Install 3D Studio v0.7.7-rc1

This prerelease is for Apple Silicon Macs. Download the application ZIP and `SHA256SUMS.txt` from the [GitHub release](https://github.com/appajid/3d-studio/releases/tag/v0.7.7-rc1) and put them in the same folder. The tester kit contains a copy of these instructions and the preset setup files.

1. Open Terminal in the folder containing the beta files and run the command below. Each listed file should report `OK`.

   ```sh
   shasum -a 256 -c SHA256SUMS.txt
   ```

2. In Finder, double-click **3D-Studio-v0.7.7-rc1-macOS-arm64.zip** to extract **3D Studio.app**. Keep the extracted beta in its own folder and open it there.
3. The beta should open to an empty **Design** workspace on first launch. This build is ad hoc signed. If macOS blocks the app, record the exact dialog and report it using the feedback guide. [Apple guidance on opening apps](https://support.apple.com/en-us/102445)
4. Open **Design → Guided lessons → Create your first model**. Save the project, reopen it, export the STL and reimport it on a blank plate. The practice box should measure **40 × 24 × 26 mm**. In **Measure a solid**, its volume should be **24,960 mm³**. [Tester feedback instructions](feedback.md)

## Optional offline P1S preview

1. Install **OrcaSlicer 2.5.3** in Applications from the macOS universal DMG. [Official OrcaSlicer 2.5.3 release](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.3)
2. If you already have the verified preset folder, select it in Print Setup. Otherwise, extract the tester kit and run this command from its folder. From a source checkout, run it from the `docs` folder. It requires Python 3 and internet access to fetch and verify the pinned presets.

   ```sh
   python3 preset-setup/stage-orca-profiles.py --output orca-presets-2.5.3
   ```

3. If prompted in **Print Setup**, use **Find OrcaSlicer** and **Choose preset folder**. Select the **Bambu Lab P1S** with a **0.4 mm** nozzle and **PLA**. Use **Generate layer preview**, then **Export G-code** to save locally. The reference box produced **130 layers** with the verified settings. Stop after local export. Do not send the file to a printer or start a print.
