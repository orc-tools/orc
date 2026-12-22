# FluidAudio local diarizer helper

Optional on-device CoreML speaker diarization helper using
[FluidAudio](https://github.com/FluidInference/FluidAudio).

To build and install locally:

```bash
swift build -c release
mkdir -p ~/.orc/feedback/bin
cp .build/release/orc-fluid-diarizer ~/.orc/feedback/bin/orc-fluid-diarizer
```

When installed, Orc invokes `orc-fluid-diarizer` automatically when someone
opts in to voice matching. Without it, Orc falls back to its built-in
`Accelerate` local speaker embedding matcher in `feedback-recorder.swift` so
speaker numbering and opt-in voice matching continue working offline.
