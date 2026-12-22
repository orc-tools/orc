import Foundation
import FluidAudio

// Local FluidAudio speaker diarization helper for Orc Feedback recording.
// Invoked on demand by Orc.app with:
//   orc-fluid-diarizer --audio <path> --profiles <voice-profiles.json>
// Emits JSON with diarized segments and 256-dim speaker embeddings to stdout.
@main
struct OrcFluidDiarizerCLI {
    static func main() async {
        let args = CommandLine.arguments
        guard let audioIdx = args.firstIndex(of: "--audio"), audioIdx + 1 < args.count else {
            fputs("usage: orc-fluid-diarizer --audio <wav-or-m4a> [--profiles <voice-profiles.json>]\n", stderr)
            Foundation.exit(2)
        }
        let audioPath = args[audioIdx + 1]
        let audioURL = URL(fileURLWithPath: audioPath)
        do {
            let models = try await DiarizerModels.downloadIfNeeded()
            let manager = DiarizerManager(config: DiarizerConfig())
            manager.initialize(models: models)
            let samples = try AudioConverter().resampleAudioFile(audioURL)
            let result = try manager.performCompleteDiarization(samples)
            let segments: [[String: Any]] = result.segments.map { seg in
                [
                    "speakerId": seg.speakerId,
                    "start": Double(seg.startTimeSeconds),
                    "end": Double(seg.endTimeSeconds),
                    "embedding": seg.embedding.map { Double($0) },
                ]
            }
            let payload: [String: Any] = ["backend": "fluidaudio", "segments": segments]
            let data = try JSONSerialization.data(withJSONObject: payload)
            FileHandle.standardOutput.write(data)
        } catch {
            fputs("orc-fluid-diarizer failed: \(error.localizedDescription)\n", stderr)
            Foundation.exit(1)
        }
    }
}
