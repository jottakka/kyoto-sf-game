# Kyoto in SF — Golden Gate Run

A playable 2D San Francisco side-scrolling game built in English starring a curly-haired traveler and his real creamy-blonde Golden Retriever **Kyoto**, powered by **Gemini Nano Banana 3 (`gemini-nano-banana-3`)**'s newest image generation and editing features.

## Nano Banana 3 Features Showcased

1. **Master Model Sheets + 4K Native Alpha Transparency (`background: "transparent"`)**: Anchors both characters with 2K orthographic turnaround model sheets (`hero_model_sheet.png`, `kyoto_model_sheet.png`) and generates 7 dedicated 4K RGBA animation sheets (`hero_run_12f`, `hero_idle_8f`, `hero_jump_8f`, `hero_action_8f`, `kyoto_run_12f`, `kyoto_idle_8f`, `kyoto_jump_fetch_8f`) aligned to uniform `320×320` cells.
2. **Alpha-Preserving Multi-Turn Edit (`previous_interaction_id`)**: Upgrades Kyoto's 4K 12-frame gallop and 8-frame leap/fetch sheets with retro aviator sunglasses and a flowing International Orange superhero cape across all 20 frames while preserving alignment and alpha transparency.
3. **Google Search Grounding + Exact HEX Palette**: Grounds San Francisco coastal landmarks (`#C0362C` International Orange Golden Gate Bridge, `#2A6F97` SF Bay, `#F4A261` sunset sky).
4. **Layer Decomposition**: Splits the San Francisco panorama into full-canvas registered parallax layers (inpainted sky/bay + isolated bridge, Painted Ladies hills, and Embarcadero foreground).
5. **Multi-Object Segmentation in One Call**: Extracts 4 transparent RGBA collectibles and hazards (tennis ball, sourdough loaf, cable car bell, fire hydrant) from one scene.
6. **Layered SVG Generation (`task: "svg_layering"`)**: Generates the vector title emblem (`assets/ui/title_logo.svg`) with live editable `<text>` nodes.
7. **Hard Mask-Based Editing**: Applies retro California sunglasses strictly inside a binary PNG mask for the HUD Golden Zoomies portrait.
8. **Camera-Space 3D Surface Normals**: Predicts pixel-aligned 3D surface normals (`assets/ui/portrait_normals.png`) for real-time interactive Canvas relighting on the Title Screen and in the NB3 Feature Lab.
9. **Direct Upsampling (`task: "upscale"`)**: Upscales the 1K avatar portrait directly to 2K (`assets/ui/portrait_2k.png`).

## Controls

- `A` / `D` or `←` / `→`: Run
- `Space` / `W` / `↑`: Jump & Double Jump
- `E` or `Shift`: Throw Tennis Ball (Kyoto sprints to fetch, catches it, and trots back carrying it!)
- `Z`: Activate **Golden Zoomies** (once 3 Cable Car Bells charge the meter)
- `L`: Open the interactive **Nano Banana 3 Feature Lab**
- `M`: Toggle procedural audio

## Running Locally

```bash
python3 -m http.server 8777
# Open http://localhost:8777
```

To regenerate assets (requires `GEMINI_API_KEY` in `.env`):

```bash
.venv/bin/python scripts/generate_assets.py
.venv/bin/python scripts/process_assets.py
```
