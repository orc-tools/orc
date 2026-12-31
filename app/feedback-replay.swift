import AppKit
import AVFoundation
import ScreenCaptureKit
import VideoToolbox

// One independent, video-only history per opted-in executable. No writer or
// feedback session exists until the user asks for a particular window's replay.
struct ReplayBuffer {
    static let fps = 60
    static let lengths = [15, 30, 60, 120, 300]
    let seconds: Int
    private struct Group {
        let start: TimeInterval
        var samples: [CMSampleBuffer] = []
        var bytes = 0
    }
    private var groups: [Group] = []
    private(set) var bytes = 0
    private(set) var count = 0

    init(seconds: Int) { self.seconds = seconds }

    mutating func append(_ sample: CMSampleBuffer, at time: TimeInterval) {
        let flags = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
        if flags?.first?[kCMSampleAttachmentKey_NotSync] as? Bool != true { groups.append(Group(start: time)) }
        guard !groups.isEmpty else { return }
        let size = sample.totalSampleSize
        groups[groups.count - 1].samples.append(sample)
        groups[groups.count - 1].bytes += size
        bytes += size
        count += 1
        trim(at: time)
    }

    // Evict through the next sync picture. A byte cap alone could leave an
    // arbitrarily old still or a clip whose first frames can't be decoded.
    mutating func trim(at time: TimeInterval) {
        while let first = groups.first, time - first.start >= Double(seconds)
                || count > seconds * Self.fps || bytes > seconds * 2 * 1024 * 1024 {
            count -= first.samples.count
            bytes -= first.bytes
            groups.removeFirst()
        }
    }

    var duration: Double { Double(count) / Double(Self.fps) }

    func save(app: String, ended: Date) async throws -> String {
        guard let first = groups.first?.samples.first else { throw FeedbackFailure("No replay yet. Try again in a moment.") }
        let root = FeedbackStorage.root
        let fm = FileManager.default
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        if let free = FeedbackStorage.freeSpace(at: root), free < FeedbackStorage.minimumFreeSpace + Int64(bytes) {
            throw FeedbackFailure("Make room for the replay and 2 GB of free space, then try again.")
        }
        let id = FeedbackStorage.newSessionID(at: ended)
        let folder = root.appendingPathComponent(".\(id).partial", isDirectory: true)
        try fm.createDirectory(at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: folder) }
        let movie = folder.appendingPathComponent("recording.mp4")
        let writer = try AVAssetWriter(outputURL: movie, fileType: .mp4)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: first.formatDescription)
        let failed = FeedbackFailure("Couldn’t save this replay. Check the available space and try again.")
        guard writer.canAdd(input) else { throw failed }
        writer.add(input)
        guard writer.startWriting() else { throw failed }
        writer.startSession(atSourceTime: first.presentationTimeStamp)
        defer { if writer.status == .writing { writer.cancelWriting() } }
        for group in groups {
            for sample in group.samples {
                while !input.isReadyForMoreMediaData {
                    guard writer.status == .writing else { throw failed }
                    try await Task.sleep(nanoseconds: 2_000_000)
                }
                guard input.append(sample) else { throw failed }
            }
        }
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw failed }
        let info: [String: Any] = [
            "id": id, "kind": "replay", "app": app, "fps": Self.fps, "elapsedSeconds": duration,
            "startedAt": FeedbackStorage.timestamp(ended.addingTimeInterval(-duration)),
            "endedAt": FeedbackStorage.timestamp(ended), "bytes": FeedbackStorage.fileSize(movie),
            "state": "saved", "stopReason": "replay", "sources": ["video": true, "mic": false, "appAudio": false],
        ]
        try JSONSerialization.data(withJSONObject: info, options: [.prettyPrinted, .sortedKeys])
            .write(to: folder.appendingPathComponent("session.json"))
        try fm.moveItem(at: folder, to: root.appendingPathComponent(id))
        return id
    }
}

@available(macOS 13.0, *)
final class ReplayEncoder: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    let queue = DispatchQueue(label: "orc.feedback.replay", qos: .utility)
    private let session: VTCompressionSession
    private var buffer: ReplayBuffer
    private var latest: CVPixelBuffer?
    private var timer: DispatchSourceTimer?
    private var frame: Int64 = 0
    private var inFlight = 0
    private var stopped = false
    private(set) var error: String?

    init(width: Int, height: Int, seconds: Int) throws {
        buffer = ReplayBuffer(seconds: seconds)
        let failed = FeedbackFailure("The Mac video encoder is unavailable. Try fewer apps.")
        var encoder: VTCompressionSession?
        let spec = [kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder: true] as CFDictionary
        let status = VTCompressionSessionCreate(allocator: nil, width: Int32(width), height: Int32(height),
            codecType: kCMVideoCodecType_H264, encoderSpecification: spec, imageBufferAttributes: nil,
            compressedDataAllocator: nil, outputCallback: nil, refcon: nil, compressionSessionOut: &encoder)
        guard status == noErr, let encoder else { throw failed }
        session = encoder
        let properties: [CFString: Any] = [
            kVTCompressionPropertyKey_RealTime: true,
            kVTCompressionPropertyKey_AllowFrameReordering: false,
            kVTCompressionPropertyKey_MaxKeyFrameInterval: ReplayBuffer.fps,
            kVTCompressionPropertyKey_ExpectedFrameRate: ReplayBuffer.fps,
            kVTCompressionPropertyKey_AverageBitRate: 12_000_000,
            kVTCompressionPropertyKey_ProfileLevel: kVTProfileLevel_H264_Main_AutoLevel,
        ]
        guard VTSessionSetProperties(encoder, propertyDictionary: properties as CFDictionary) == noErr else { throw failed }
    }

    static func configuration(for size: CGSize) -> SCStreamConfiguration {
        let scale = min(2, 1920 / max(1, size.width), 1080 / max(1, size.height))
        let config = SCStreamConfiguration()
        config.width = max(2, Int(size.width * scale / 2) * 2)
        config.height = max(2, Int(size.height * scale / 2) * 2)
        config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(ReplayBuffer.fps))
        config.pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        config.showsCursor = true
        config.capturesAudio = false
        config.queueDepth = 4
        if #available(macOS 14.0, *) { config.scalesToFit = true; config.ignoreShadowsSingleWindow = true }
        return config
    }

    // ScreenCaptureKit can go idle on a still window. Sample the latest
    // surface at a fixed cadence so pauses and single-frame seeks stay exact.
    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard !stopped, type == .screen, sample.isValid,
              let fields = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
              let status = fields.first?[.status] as? Int, SCFrameStatus(rawValue: status) == .complete,
              let image = sample.imageBuffer else { return }
        latest = image
        guard timer == nil else { return }
        let source = DispatchSource.makeTimerSource(queue: queue)
        source.setEventHandler { [weak self] in
            if let self, let image = self.latest { self.encode(image) }
        }
        source.schedule(deadline: .now(), repeating: 1.0 / Double(ReplayBuffer.fps))
        timer = source
        source.resume()
    }

    func encode(_ image: CVPixelBuffer) {
        guard !stopped, inFlight < 8 else { return }
        let time = ProcessInfo.processInfo.systemUptime
        let fps = CMTimeScale(ReplayBuffer.fps)
        let pts = CMTime(value: frame, timescale: fps)
        frame += 1
        inFlight += 1
        let result = VTCompressionSessionEncodeFrame(session, imageBuffer: image, presentationTimeStamp: pts,
            duration: CMTime(value: 1, timescale: fps), frameProperties: nil, infoFlagsOut: nil) { [weak self] status, _, sample in
            self?.queue.async { [weak self] in
                guard let self, !self.stopped else { return }
                self.inFlight -= 1
                guard status == noErr, let sample else { return self.fail() }
                self.buffer.append(sample, at: time)
            }
        }
        if result != noErr { fail() }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        queue.async { self.fail() }
    }

    private func fail() {
        guard !stopped else { return }
        error = "Capture stopped. Check Screen Recording access or reopen the window."
        stop()
    }

    func snapshot() -> ReplayBuffer {
        queue.sync {
            buffer.trim(at: ProcessInfo.processInfo.systemUptime)
            return buffer
        }
    }

    func stop() {
        guard !stopped else { return }
        stopped = true
        timer?.cancel()
        timer = nil
        latest = nil
        buffer = ReplayBuffer(seconds: buffer.seconds)
        VTCompressionSessionInvalidate(session)
    }
}

@available(macOS 13.0, *)
@MainActor
private final class ReplayWindow {
    let pid: pid_t
    let number: CGWindowID
    private var stream: SCStream?
    private(set) var encoder: ReplayEncoder?
    private(set) var error: String?
    private var stopped = false

    init(pid: pid_t, number: CGWindowID, seconds: Int) {
        self.pid = pid
        self.number = number
        Task {
            do {
                let available = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
                guard !stopped else { return }
                guard let window = available.windows.first(where: {
                    $0.windowID == number && $0.owningApplication?.processID == pid && $0.windowLayer == 0 && $0.isOnScreen
                }) else { throw FeedbackFailure("This window can’t be captured. Reopen it to try again.") }
                let config = ReplayEncoder.configuration(for: window.frame.size)
                let output = try ReplayEncoder(width: config.width, height: config.height, seconds: seconds)
                encoder = output
                let capture = SCStream(filter: SCContentFilter(desktopIndependentWindow: window), configuration: config, delegate: output)
                stream = capture
                try capture.addStreamOutput(output, type: .screen, sampleHandlerQueue: output.queue)
                try await capture.startCapture()
                if stopped { try? await capture.stopCapture() }
            } catch {
                self.error = (error as? FeedbackFailure)?.message ?? "Couldn’t capture this window. Check Screen Recording access."
                stop()
            }
        }
    }

    func check() {
        if let encoder, let message = encoder.queue.sync(execute: { encoder.error }) {
            error = message
            stop()
        }
    }

    func stop() {
        stopped = true
        if let encoder { encoder.queue.sync { encoder.stop() } }
        encoder = nil
        stream?.stopCapture(completionHandler: nil)
        stream = nil
    }
}

@available(macOS 13.0, *)
@MainActor
final class FeedbackReplay {
    private static let preference = "OrcFeedbackReplay"
    private let send: ([String: Any]) -> Void
    private let bind: ([String: Any]?) -> Bool
    private var shortcut: [String: Any]?
    private var shortcutError: String?
    private var enabled = false
    private var seconds = 120
    private var apps: [[String: String]] = []
    private var windows: [String: ReplayWindow] = [:]
    private var timer: Timer?
    private var saving = false

    init(send: @escaping ([String: Any]) -> Void, bind: @escaping ([String: Any]?) -> Bool) {
        self.send = send
        self.bind = bind
        guard let prefs = UserDefaults.standard.dictionary(forKey: Self.preference),
              let length = prefs["seconds"] as? Int, ReplayBuffer.lengths.contains(length),
              let apps = prefs["apps"] as? [[String: String]], apps.count <= 3,
              apps.allSatisfy({ $0["id"]?.hasPrefix("/") == true && $0["name"] != nil }) else { return }
        self.apps = apps
        seconds = length
        enabled = !apps.isEmpty && prefs["enabled"] as? Bool == true
    }

    func configure(pluginEnabled: Bool, shortcut: [String: Any]?) {
        self.shortcut = shortcut
        if !pluginEnabled && enabled {
            enabled = false
            remember()
        }
        apply()
    }

    func receive(_ type: String, _ body: [String: Any]) {
        switch type {
        case "replayList":
            send(["type": "replay-apps", "apps": Self.openApps().map { ["id": $0.key, "name": $0.value] }])
        case "setReplay":
            guard let on = body["enabled"] as? Bool, let length = body["seconds"] as? Int,
                  ReplayBuffer.lengths.contains(length), let ids = body["apps"] as? [String],
                  ids.count <= 3, Set(ids).count == ids.count, !on || !ids.isEmpty else {
                return report(error: "Choose up to three apps and a replay length.")
            }
            var names = Self.openApps()
            for app in apps { if let id = app["id"] { names[id] = app["name"] } }
            guard ids.allSatisfy({ names[$0] != nil }) else { return report(error: "Open that app and refresh the list.") }
            if seconds != length { clear() }
            apps = ids.map { ["id": $0, "name": names[$0]!] }
            seconds = length
            enabled = on
            if enabled && !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
            remember()
            apply()
        case "saveReplay":
            if let id = body["id"] as? String { save(id: id) }
        default: break
        }
    }

    private func remember() {
        UserDefaults.standard.set(["enabled": enabled, "seconds": seconds, "apps": apps], forKey: Self.preference)
    }

    private func apply() {
        shortcutError = nil
        guard enabled else { stop(); report(); return }
        if !bind(shortcut) { shortcutError = "Choose another replay shortcut. This one is in use." }
        if timer == nil {
            let watch = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.refresh() }
            }
            RunLoop.main.add(watch, forMode: .common)
            timer = watch
        }
        refresh()
    }

    // Never use titles for identification, persistence or the picker. An app
    // with the same display name at a different path is a different opt-in.
    private static func openApps() -> [String: String] {
        var result: [String: String] = [:]
        for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular {
            guard let path = app.executableURL?.path, let name = app.localizedName else { continue }
            result[path] = name
        }
        return result
    }

    private func refresh() {
        guard enabled else { return }
        guard CGPreflightScreenCaptureAccess() else {
            enabled = false
            remember()
            stop()
            return report(error: "Allow Orc in System Settings → Privacy & Security → Screen Recording. Reopen Orc and turn on replay.")
        }
        let session = CGSessionCopyCurrentDictionary() as? [String: Any]
        guard session?[kCGSessionOnConsoleKey as String] as? Bool == true,
              session?["CGSSessionScreenIsLocked"] as? Bool != true, CGDisplayIsAsleep(CGMainDisplayID()) == 0 else {
            clear()
            return report()
        }
        let selected = Set(apps.compactMap { $0["id"] })
        var pids: [pid_t: String] = [:]
        for app in NSWorkspace.shared.runningApplications where !app.isHidden && app.activationPolicy == .regular {
            guard let path = app.executableURL?.path, selected.contains(path) else { continue }
            pids[app.processIdentifier] = path
        }
        // WindowServer can still list the previous window for one turn after
        // Orc switches. Don't save that window or any of Orc's floating panels.
        let ownPID = ProcessInfo.processInfo.processIdentifier
        let ownWindow = pids[ownPID] == nil ? nil : NSApp.orderedWindows.first {
            $0.tabbingIdentifier == "OrcWindow" && $0.isVisible && !$0.isMiniaturized
        }?.windowNumber
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        var seen = Set<String>()
        for entry in list {
            guard let pid = entry[kCGWindowOwnerPID as String] as? pid_t, let id = pids[pid], !seen.contains(id),
                  entry[kCGWindowLayer as String] as? Int == 0,
                  let number = entry[kCGWindowNumber as String] as? CGWindowID,
                  let rect = entry[kCGWindowBounds as String] as? [String: Double],
                  (rect["Width"] ?? 0) > 40, (rect["Height"] ?? 0) > 40 else { continue }
            if pid == ownPID && ownWindow != Int(number) { continue }
            seen.insert(id)
            if entry[kCGWindowSharingState as String] as? UInt32 == CGWindowSharingType.none.rawValue {
                windows.removeValue(forKey: id)?.stop()
                continue
            }
            if let current = windows[id], current.pid == pid, current.number == number {
                current.check()
            } else {
                windows[id]?.stop()
                windows[id] = ReplayWindow(pid: pid, number: number, seconds: seconds)
            }
        }
        for id in windows.keys where !seen.contains(id) { windows.removeValue(forKey: id)?.stop() }
        report()
    }

    func saveFrontWindow() {
        guard enabled else { return }
        guard let front = NSWorkspace.shared.frontmostApplication, let id = front.executableURL?.path,
              windows[id]?.pid == front.processIdentifier else { return unavailable() }
        save(id: id)
    }

    private func unavailable() {
        send(["type": "notice", "message": "No replay for this window yet. Choose an app in Instant replay first."])
    }

    private func save(id: String) {
        guard enabled, !saving else { return }
        let current = windows[id]
        let ended = Date()
        let snapshot = current?.encoder?.snapshot()
        refresh()
        guard let current, windows[id] === current, current.error == nil, let snapshot, snapshot.count > 0,
              let name = apps.first(where: { $0["id"] == id })?["name"] else { return unavailable() }
        saving = true
        report()
        Task {
            do {
                let saved = try await snapshot.save(app: name, ended: ended)
                send(["type": "saved", "sessionId": saved, "stopReason": "replay"])
            } catch {
                send(["type": "notice", "message": (error as? FeedbackFailure)?.message ?? "Couldn’t save the replay on this Mac."])
            }
            saving = false
            report()
        }
    }

    private func report(error: String? = nil) {
        let rows: [[String: Any]] = apps.map { app in
            let source = windows[app["id"] ?? ""]
            let buffer = source?.encoder?.snapshot()
            var row: [String: Any] = app
            row["seconds"] = buffer?.duration ?? 0
            row["bytes"] = buffer?.bytes ?? 0
            row["error"] = source?.error
            row["state"] = !enabled ? "off" : source == nil ? "waiting" : source?.error != nil ? "error"
                : (buffer?.count ?? 0) > 0 ? "buffering" : "starting"
            return row
        }
        var state: [String: Any] = ["type": "replay-state", "enabled": enabled, "seconds": seconds, "apps": rows, "saving": saving]
        state["error"] = error
        state["shortcutError"] = shortcutError
        send(state)
    }

    private func clear() {
        for source in windows.values { source.stop() }
        windows.removeAll()
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        _ = bind(nil)
        clear()
    }
}
