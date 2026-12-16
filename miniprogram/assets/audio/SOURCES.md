<!-- 作者：DBAA-LCT｜Check-in success sound -->
# Check-in success sound

`checkin-success.wav` is Apple's existing `payment_success.caf` (Apple Pay / App Store success cue), converted to a WAV container for mini program playback. It is not synthesized or a recreation.

- Source repository: https://github.com/rob-paprocki/iOS-System-Sounds
- Pinned commit: `7d389913639532e390bf9bbf59f2f933f13f2bd0`
- Source file: https://github.com/rob-paprocki/iOS-System-Sounds/blob/7d389913639532e390bf9bbf59f2f933f13f2bd0/Current/UI%20Sounds/iPhone/Payment%20Success.caf
- Original CAF SHA-256: `ba47bf09170144c5c0b02785a487e43429a6f2008a5f9389a1385f04c2b1c0b9`
- Converted WAV SHA-256: `bd8b3186fd5f34ab9c51d2fca2272cf711d5c51b4e5011c6055e1b87e6e8a2ab`
- Audio: 44,100 Hz, mono, signed 16-bit PCM, 1.40746 seconds. Samples are preserved; no pitch, timing, synthesis or normalization changes.

Conversion: `ffmpeg -i payment_success.caf -map_metadata -1 -c:a pcm_s16le checkin-success.wav`

The mini program bundles the compressed version. Generate it with `ffmpeg -i checkin-success.wav -map_metadata -1 -c:a libmp3lame -q:a 4 checkin-success.mp3`.

The repository's MIT license applies to its scripts, metadata and documentation, **not** the audio. Its [license statement](https://github.com/rob-paprocki/iOS-System-Sounds#licence) identifies the audio as copyrighted by Apple Inc. and grants no audio license. This file is not an open-licensed asset.
