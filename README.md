# Backroom Dub Machine

A four-track dub sampler for overlapping loops, sparse events and long echoes. No build step, account or sample upload. Open index.html locally, or serve the repository root with GitHub Pages (main, /).

## Play

1. Load a short audio file into a track. Choose Stack before loading multiple layers. Replace keeps the last file. Play auditions the selected slot.
2. Click steps to toggle them and edit their velocity and probability. Start runs all tracks together. Try lengths of 15, 16, 17 and 19.
3. Choose an IR or load your own. Pre processing colors the sends. Post processing affects the dry path. Dub Burst raises feedback to 0.97 for 1.5 seconds.
4. Stop releases the sources and lets the effects decay. Use Out Vol for silence. Keep monitoring levels low when layering samples.

SyncStretch changes playback speed and pitch to fit the sequence. Each track has 24 voices with a short release on stealing. A new Start resets the probability sequence. Randomize (same) regenerates the pattern for the current seed and track lengths. The seed does not save samples or IRs.

## Export

Offline WAV renders 16-bit stereo from step one for the selected bars, including effects up to the cut. Maximum 64 bars and 24 million stereo frames. The LFO starts from a fresh phase. Use Start Rec and Stop Rec for live gestures and tails. Recording format depends on the browser. Samples, recordings and settings stay in memory until downloaded or the tab is closed.

Keep the page active for reliable playback. A suspended browser or locked device can interrupt audio. Press Resume if prompted.

## Implementation

- engine.js builds one effects graph per track and shares source buffers across voices.
- transport.js schedules events against the audio clock with 100 ms lookahead.
- export.js reuses the same mixer and step decisions for offline rendering.
- ui.js manages files, step editing, waveform and EQ controls.
