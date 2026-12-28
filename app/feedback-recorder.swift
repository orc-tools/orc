import Accelerate
import AppKit
import AVFoundation
import Carbon.HIToolbox
import CoreAudio
import CoreMedia
import ScreenCaptureKit
import Speech
import WebKit

// MARK: - Feedback recording
//
// The native half of app-plugins/feedback-recording: a global shortcut that
// records the front window of the app in front (or isolated Zoom/Slack call
// audio on macOS 14.2+), its sound and the microphone into
// ~/.orc/feedback/<id>/, with a live transcript. The page talks to it through
// the `orcFeedback` message handler and hears back through `orc-feedback`
// events; app-plugins/feedback-recording/README.md is the contract for both and
// for the files on disk.

struct FeedbackSources {
    var video = true
    var appAudio = true
    var mic = true

    init() {}

    init(_ value: Any?) {
        guard let value = value as? [String: Any] else { return }
        video = value["video"] as? Bool ?? true
        appAudio = value["appAudio"] as? Bool ?? true
        mic = value["mic"] as? Bool ?? true
    }

    var json: [String: Any] { ["video": video, "appAudio": appAudio, "mic": mic] }
    var any: Bool { video || appAudio || mic }
    var needsWindow: Bool { video || appAudio }
}

enum FeedbackCallApp: String {
    case zoom
    case slack

    var displayName: String {
        switch self {
        case .zoom: return "Zoom"
        case .slack: return "Slack"
        }
    }

    var bundlePrefixes: [String] {
        switch self {
        case .zoom: return ["us.zoom.xos"]
        case .slack: return ["com.tinyspeck.slackmacgap"]
        }
    }

    func matches(bundleID: String?) -> Bool {
        guard let bundleID else { return false }
        return bundlePrefixes.contains { prefix in
            bundleID == prefix || bundleID.hasPrefix(prefix + ".")
        }
    }
}

enum FeedbackStorage {
    static let sizeLimit: Int64 = 20_000_000_000
    static let minimumFreeSpace: Int64 = 2_000_000_000
    private static let tempSuffixes = [".tmp", ".part", ".partial"]

    static var root: URL {
        let env = ProcessInfo.processInfo.environment["ORC_HOME"] ?? ""
        let home = env.isEmpty ? "\(NSHomeDirectory())/.orc" : env
        return URL(fileURLWithPath: home, isDirectory: true).appendingPathComponent("feedback", isDirectory: true)
    }

    static var voiceProfilesURL: URL {
        root.appendingPathComponent("voice-profiles.json")
    }

    static var fluidDiarizerURL: URL {
        root.appendingPathComponent("bin/orc-fluid-diarizer")
    }

    static var fluidDiarizerAvailable: Bool {
        FileManager.default.isExecutableFile(atPath: fluidDiarizerURL.path)
    }

    static var callAudioSupported: Bool {
        if #available(macOS 14.2, *) { return true }
        return false
    }

    static func newSessionID(at date: Date = Date()) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        return "\(formatter.string(from: date))-\(String(format: "%06x", UInt32.random(in: 0...0xFFFFFF)))"
    }

    static func timestamp(_ date: Date) -> String {
        ISO8601DateFormatter().string(from: date)
    }

    static func fileSize(_ url: URL) -> Int64 {
        let size = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber
        return size?.int64Value ?? 0
    }

    static func freeSpace(at url: URL) -> Int64? {
        let values = try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        return values?.volumeAvailableCapacityForImportantUsage
    }

    static func readSession(_ folder: URL) -> [String: Any]? {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("session.json")) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    static func writeSession(_ info: [String: Any], to folder: URL) {
        guard let data = try? JSONSerialization.data(withJSONObject: info, options: [.prettyPrinted, .sortedKeys]) else { return }
        try? data.write(to: folder.appendingPathComponent("session.json"), options: .atomic)
    }

    static func loadVoiceProfiles() -> [(id: String, label: String, embedding: [Double])] {
        guard let data = try? Data(contentsOf: voiceProfilesURL),
              let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let list = json["profiles"] as? [[String: Any]] else { return [] }
        return list.compactMap { row in
            guard let id = row["id"] as? String, !id.isEmpty,
                  let label = row["label"] as? String, !label.isEmpty,
                  let raw = row["embedding"] as? [NSNumber] else { return nil }
            let vec = raw.map { $0.doubleValue }
            guard !vec.isEmpty else { return nil }
            return (id: id, label: label, embedding: vec)
        }
    }

    static func writeEmbeddings(_ embeddings: [String: [Double]], to folder: URL) {
        guard !embeddings.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: embeddings, options: [.sortedKeys]) else { return }
        try? data.write(to: folder.appendingPathComponent("speaker-embeddings.json"), options: .atomic)
    }

    static func isTempFile(_ url: URL) -> Bool {
        let name = url.lastPathComponent.lowercased()
        return tempSuffixes.contains { name.hasSuffix($0) }
    }

    // Removes disposable temporary files while never touching media, transcripts,
    // session metadata, reviews, or speaker embeddings.
    static func cleanupTempFiles(in folder: URL) {
        let fm = FileManager.default
        guard let entries = try? fm.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: [.isRegularFileKey], options: []
        ) else { return }
        for url in entries where isTempFile(url) {
            let isFile = (try? url.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile ?? false
            if isFile { try? fm.removeItem(at: url) }
        }
    }

    // A session still `recording`, `call-stopped`, or `paused` when Orc.app
    // starts was cut short: keep what was written and clear abandoned temp files.
    static func markInterruptedSessions() {
        cleanupTempFiles(in: root)
        guard let folders = try? FileManager.default.contentsOfDirectory(
            at: root, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles]
        ) else { return }
        for folder in folders {
            let info = readSession(folder)
            if info?["origin"] as? String == "browser" { continue }
            cleanupTempFiles(in: folder)
            guard var info,
                  let state = info["state"] as? String,
                  state == "recording" || state == "call-stopped" || state == "paused" else { continue }
            let movie = folder.appendingPathComponent("recording.mov")
            let callAudio = folder.appendingPathComponent("call.m4a")
            let media = FileManager.default.fileExists(atPath: callAudio.path) ? callAudio : movie
            info["state"] = "interrupted"
            info["bytes"] = fileSize(media)
            info["pausedAt"] = NSNull()
            info["pauseReason"] = NSNull()
            if info["endedAt"] == nil || info["endedAt"] is NSNull,
               let modified = (try? FileManager.default.attributesOfItem(atPath: media.path))?[.modificationDate] as? Date {
                info["endedAt"] = timestamp(modified)
            }
            writeSession(info, to: folder)
        }
    }

    static func microphones() -> [[String: Any]] {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &ids) == noErr else { return [] }
        return ids.compactMap { id in
            guard inputChannels(id) > 0, let uid = stringProperty(id, kAudioDevicePropertyDeviceUID),
                  let name = stringProperty(id, kAudioObjectPropertyName) else { return nil }
            return ["id": uid, "name": name]
        }
    }

    private static func inputChannels(_ id: AudioDeviceID) -> Int {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreamConfiguration,
            mScope: kAudioObjectPropertyScopeInput,
            mElement: kAudioObjectPropertyElementMain
        )
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(id, &address, 0, nil, &size) == noErr, size > 0 else { return 0 }
        let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { raw.deallocate() }
        guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, raw) == noErr else { return 0 }
        let list = UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self))
        return list.reduce(0) { $0 + Int($1.mNumberChannels) }
    }

    private static func stringProperty(_ id: AudioDeviceID, _ selector: AudioObjectPropertySelector) -> String? {
        var address = AudioObjectPropertyAddress(
            mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain
        )
        var value: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &value) == noErr,
              let string = value?.takeRetainedValue() else { return nil }
        return string as String
    }

    static func deviceID(forUID uid: String) -> AudioDeviceID? {
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyTranslateUIDToDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var cfUID = uid as CFString
        var device = AudioDeviceID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        let status = withUnsafeMutablePointer(to: &cfUID) { qualifier in
            AudioObjectGetPropertyData(
                AudioObjectID(kAudioObjectSystemObject), &address,
                UInt32(MemoryLayout<CFString>.size), qualifier, &size, &device
            )
        }
        return status == noErr && device != kAudioObjectUnknown ? device : nil
    }
}

// MARK: Global shortcut

private let feedbackHotKeySignature: OSType = 0x4F524346 // "ORCF"

private let feedbackKeyCodes: [String: Int] = [
    "KeyA": kVK_ANSI_A, "KeyB": kVK_ANSI_B, "KeyC": kVK_ANSI_C, "KeyD": kVK_ANSI_D,
    "KeyE": kVK_ANSI_E, "KeyF": kVK_ANSI_F, "KeyG": kVK_ANSI_G, "KeyH": kVK_ANSI_H,
    "KeyI": kVK_ANSI_I, "KeyJ": kVK_ANSI_J, "KeyK": kVK_ANSI_K, "KeyL": kVK_ANSI_L,
    "KeyM": kVK_ANSI_M, "KeyN": kVK_ANSI_N, "KeyO": kVK_ANSI_O, "KeyP": kVK_ANSI_P,
    "KeyQ": kVK_ANSI_Q, "KeyR": kVK_ANSI_R, "KeyS": kVK_ANSI_S, "KeyT": kVK_ANSI_T,
    "KeyU": kVK_ANSI_U, "KeyV": kVK_ANSI_V, "KeyW": kVK_ANSI_W, "KeyX": kVK_ANSI_X,
    "KeyY": kVK_ANSI_Y, "KeyZ": kVK_ANSI_Z,
    "Digit0": kVK_ANSI_0, "Digit1": kVK_ANSI_1, "Digit2": kVK_ANSI_2, "Digit3": kVK_ANSI_3,
    "Digit4": kVK_ANSI_4, "Digit5": kVK_ANSI_5, "Digit6": kVK_ANSI_6, "Digit7": kVK_ANSI_7,
    "Digit8": kVK_ANSI_8, "Digit9": kVK_ANSI_9,
    "Space": kVK_Space, "Enter": kVK_Return, "Tab": kVK_Tab,
    "Minus": kVK_ANSI_Minus, "Equal": kVK_ANSI_Equal,
    "BracketLeft": kVK_ANSI_LeftBracket, "BracketRight": kVK_ANSI_RightBracket,
    "Semicolon": kVK_ANSI_Semicolon, "Quote": kVK_ANSI_Quote,
    "Comma": kVK_ANSI_Comma, "Period": kVK_ANSI_Period, "Slash": kVK_ANSI_Slash,
    "Backslash": kVK_ANSI_Backslash, "Backquote": kVK_ANSI_Grave,
    "F1": kVK_F1, "F2": kVK_F2, "F3": kVK_F3, "F4": kVK_F4, "F5": kVK_F5, "F6": kVK_F6,
    "F7": kVK_F7, "F8": kVK_F8, "F9": kVK_F9, "F10": kVK_F10, "F11": kVK_F11, "F12": kVK_F12,
]

private let feedbackModifierMasks: [String: Int] = [
    "control": controlKey,
    "option": optionKey,
    "shift": shiftKey,
    "command": cmdKey,
]

// MARK: - Recorder

@MainActor
final class FeedbackRecorder: NSObject {
    enum State: String {
        case idle
        case starting
        case recording
        case paused
        case callStopped = "call-stopped"
        case stopping
    }

    nonisolated static let messageName = "orcFeedback"
    nonisolated static let eventName = "orc-feedback"
    nonisolated static let badgePath = "/api/feedback-recording/badge.html"
    static let orcInFront = "Switch to the app you want to record, then press the shortcut."

    private static weak var active: FeedbackRecorder?

    private let sendToMain: ([String: Any]) -> Void
    private var enabled = false
    private var sources = FeedbackSources()
    private var micDeviceID: String?
    private var state: State = .idle
    private var pauseInfo: [String: Any]?
    private var pausing = false
    private var resuming = false
    private var current: AnyObject?
    private var badge: FeedbackBadgePanel?
    private var idleBadgeRequested = false
    private var monitor: Timer?
    private var hotKey: EventHotKeyRef?
    private var replayHotKey: EventHotKeyRef?
    private var replay: AnyObject?
    private var hotKeyHandler: EventHandlerRef?

    init(sendToMain: @escaping ([String: Any]) -> Void) {
        self.sendToMain = sendToMain
        super.init()
        Self.active = self
    }

    func receive(_ body: [String: Any], fromBadge: Bool) {
        guard let type = body["type"] as? String else { return }
        switch type {
        case "configure" where !fromBadge:
            configure(body)
        case "replayList", "setReplay", "saveReplay":
            guard !fromBadge, enabled, #available(macOS 13.0, *), let replay = replay as? FeedbackReplay else { return }
            replay.receive(type, body)
        case "start":
            start()
        case "startCall":
            startCall(body)
        case "stop":
            stop(reason: "stopped")
        case "stopCallAudio":
            stopCallAudio()
        case "resume":
            resume()
        case "finishCallLocally":
            finishCallLocally()
        case "startMicOnly":
            startMicOnly()
        case "openRecorder" where !fromBadge:
            guard enabled else { return }
            idleBadgeRequested = true
            syncIdleBadge()
        case "hideRecorder":
            idleBadgeRequested = false
            if state == .idle { badge?.hide() }
        case "openCallDialog" where fromBadge:
            emit(["type": "open-call-dialog"])
        case "openSetup" where fromBadge:
            emit(["type": "open-setup"])
        case "status":
            emitState()
        case "devices":
            emit(["type": "devices", "devices": FeedbackStorage.microphones()])
        case "capabilities":
            emit(capabilitiesPayload())
        case "resize" where fromBadge:
            if let width = (body["width"] as? NSNumber)?.doubleValue,
               let height = (body["height"] as? NSNumber)?.doubleValue {
                badge?.resize(to: NSSize(width: width, height: height))
            }
        case "transcript" where fromBadge:
            badge?.transcriptOpen = body["open"] as? Bool ?? false
        default:
            break
        }
    }

    private func configure(_ body: [String: Any]) {
        enabled = body["enabled"] as? Bool ?? false
        sources = FeedbackSources(body["sources"])
        let device = body["micDeviceId"] as? String ?? ""
        micDeviceID = device.isEmpty ? nil : device
        if let replayHotKey { UnregisterEventHotKey(replayHotKey); self.replayHotKey = nil }
        if let hotKey { UnregisterEventHotKey(hotKey); self.hotKey = nil }
        if enabled, let shortcut = body["shortcut"] as? [String: Any] {
            hotKey = registerHotKey(shortcut, id: 1)
            if hotKey == nil { emitState(error: "That shortcut is already used by another app. Choose a different one.") }
        }
        if #available(macOS 13.0, *) {
            if replay == nil {
                replay = FeedbackReplay(send: sendToMain) { [weak self] shortcut in
                    guard let self else { return false }
                    if let key = self.replayHotKey { UnregisterEventHotKey(key); self.replayHotKey = nil }
                    guard let shortcut else { return true }
                    self.replayHotKey = self.registerHotKey(shortcut, id: 2)
                    return self.replayHotKey != nil
                }
            }
            (replay as? FeedbackReplay)?.configure(pluginEnabled: enabled, shortcut: body["replayShortcut"] as? [String: Any])
        }
        syncIdleBadge()
    }

    private func syncIdleBadge() {
        if !enabled {
            idleBadgeRequested = false
            if state == .idle { badge?.hide() }
            return
        }
        if state == .recording || state == .callStopped || state == .paused {
            if #available(macOS 13.0, *), let session = current as? FeedbackSession {
                showBadgePanel(for: session)
            }
            return
        }
        guard state == .idle else { return }
        if idleBadgeRequested {
            showIdleBadgePanel()
        } else {
            badge?.hide()
        }
    }

    // MARK: Events

    private func emit(_ payload: [String: Any]) {
        sendToMain(payload)
        badge?.send(payload)
    }

    private func emitState(error: String? = nil) {
        emit(statePayload(error: error))
    }

    private func capabilitiesPayload() -> [String: Any] {
        [
            "type": "capabilities",
            "callAudioSupported": FeedbackStorage.callAudioSupported,
            "fluidAudioAvailable": FeedbackStorage.fluidDiarizerAvailable,
        ]
    }

    private func statePayload(error: String? = nil) -> [String: Any] {
        var payload: [String: Any] = [
            "type": "state",
            "state": state.rawValue,
            "session": NSNull(),
            "callAudioSupported": FeedbackStorage.callAudioSupported,
            "fluidAudioAvailable": FeedbackStorage.fluidDiarizerAvailable,
        ]
        if #available(macOS 13.0, *), let session = current as? FeedbackSession {
            payload["session"] = session.summary
        }
        if let pauseInfo { payload["pause"] = pauseInfo }
        if let error { payload["error"] = error }
        return payload
    }

    // MARK: Shortcut

    private func registerHotKey(_ shortcut: [String: Any], id: UInt32) -> EventHotKeyRef? {
        guard let code = shortcut["code"] as? String, let keyCode = feedbackKeyCodes[code] else { return nil }
        let names = shortcut["modifiers"] as? [String] ?? []
        let modifiers = names.reduce(0) { $0 | (feedbackModifierMasks[$1] ?? 0) }
        installHotKeyHandler()
        var ref: EventHotKeyRef?
        let keyID = EventHotKeyID(signature: feedbackHotKeySignature, id: id)
        let status = RegisterEventHotKey(UInt32(keyCode), UInt32(modifiers), keyID, GetApplicationEventTarget(), 0, &ref)
        return status == noErr ? ref : nil
    }

    private func installHotKeyHandler() {
        guard hotKeyHandler == nil else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var id = EventHotKeyID()
            let status = GetEventParameter(
                event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                nil, MemoryLayout<EventHotKeyID>.size, nil, &id
            )
            guard status == noErr, id.signature == feedbackHotKeySignature else { return OSStatus(eventNotHandledErr) }
            let key = id.id
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard let recorder = FeedbackRecorder.active else { return }
                    if key == 1 { recorder.toggle() }
                    if key == 2, #available(macOS 13.0, *) { (recorder.replay as? FeedbackReplay)?.saveFrontWindow() }
                }
            }
            return noErr
        }, 1, &spec, nil, &hotKeyHandler)
    }

    func toggle() {
        switch state {
        case .idle: start()
        case .recording, .paused: stop(reason: "stopped")
        case .callStopped: finishCallLocally()
        case .starting, .stopping: break
        }
    }

    // MARK: Start

    func start() {
        guard state == .idle else { return }
        guard #available(macOS 13.0, *) else {
            emitState(error: "Recording needs macOS 13 or later.")
            return
        }
        guard let app = NSWorkspace.shared.frontmostApplication,
              app.processIdentifier != ProcessInfo.processInfo.processIdentifier,
              app.bundleIdentifier != Bundle.main.bundleIdentifier else {
            emitState(error: Self.orcInFront)
            return
        }
        guard sources.any else {
            emitState(error: "Turn on the window, the app’s sound or the microphone, then try again.")
            return
        }
        let root = FeedbackStorage.root
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        if let free = FeedbackStorage.freeSpace(at: root), free < FeedbackStorage.minimumFreeSpace {
            emitState(error: "This device has under 2 GB free. Make some room, then try again.")
            return
        }
        state = .starting
        emitState()
        let sources = self.sources
        let micDeviceID = self.micDeviceID
        Task { [weak self] in
            do {
                let session = try await FeedbackSession.begin(
                    app: app, sources: sources, micDeviceID: micDeviceID, root: root,
                    onLine: { [weak self] line in self?.emit(line) },
                    onFailure: { [weak self] message in self?.fail(message) }
                )
                guard let self else { return await session.finish(reason: "stopped") }
                current = session
                pauseInfo = nil
                state = .recording
                emitState()
                showBadgePanel(for: session)
                startMonitor(session)
                // A failure while it was still starting stops it now.
                if let message = pendingFailure {
                    pendingFailure = nil
                    stop(reason: "error", error: message)
                }
            } catch {
                guard let self else { return }
                state = .idle
                emitState(error: (error as? FeedbackFailure)?.message
                    ?? "Recording could not start. \(error.localizedDescription)")
                syncIdleBadge()
            }
        }
    }

    private func startCall(_ body: [String: Any]) {
        guard state == .idle else {
            emitState(error: "Stop the current recording before recording a call.")
            return
        }
        guard #available(macOS 14.2, *) else {
            emitState(error: "Recording call audio requires macOS 14.2 or later.")
            return
        }
        guard let rawApp = body["callApp"] as? String, let callApp = FeedbackCallApp(rawValue: rawApp) else {
            emitState(error: "Choose Zoom or Slack before starting call audio.")
            return
        }
        let recordingAgreed = body["recordingAgreed"] as? Bool ?? false
        let suggestOnStop = body["suggestOnStop"] as? Bool ?? false
        let sharingAgreed = body["sharingAgreed"] as? Bool ?? false
        guard recordingAgreed else {
            emitState(error: "Confirm that everyone on the call agrees to recording before starting.")
            return
        }
        if suggestOnStop && !sharingAgreed {
            emitState(error: "Confirm that everyone on the call agrees to sharing excerpts before starting.")
            return
        }
        let includeMic = body["includeMic"] as? Bool ?? false
        let root = FeedbackStorage.root
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        if let free = FeedbackStorage.freeSpace(at: root), free < FeedbackStorage.minimumFreeSpace {
            emitState(error: "This device has under 2 GB free. Make some room, then try again.")
            return
        }
        state = .starting
        emitState()
        let micDeviceID = self.micDeviceID
        Task { [weak self] in
            do {
                let session = try await FeedbackSession.beginCall(
                    callApp: callApp,
                    includeMic: includeMic,
                    suggestOnStop: suggestOnStop,
                    sharingAgreed: sharingAgreed,
                    micDeviceID: micDeviceID,
                    root: root,
                    onEvent: { [weak self] payload in self?.emit(payload) },
                    onIsolationLost: { [weak self] message in self?.handleCallIsolationLost(message) },
                    onFailure: { [weak self] message in self?.fail(message) }
                )
                guard let self else { return await session.finish(reason: "stopped") }
                current = session
                pauseInfo = nil
                state = .recording
                emitState()
                showBadgePanel(for: session)
                startMonitor(session)
                if let message = pendingFailure {
                    pendingFailure = nil
                    stop(reason: "error", error: message)
                }
            } catch {
                guard let self else { return }
                state = .idle
                emitState(error: (error as? FeedbackFailure)?.message
                    ?? "Call recording could not start. \(error.localizedDescription)")
                syncIdleBadge()
            }
        }
    }

    private func handleCallIsolationLost(_ message: String) {
        guard #available(macOS 13.0, *), let session = current as? FeedbackSession, session.isCall else { return }
        if state == .recording {
            session.stopCallAudioImmediately()
            state = .callStopped
            emitState(error: message)
        } else if state == .paused {
            session.stopCallAudioImmediately(stayPaused: true)
            emitState(error: message)
        } else {
            emit(["type": "notice", "sessionId": session.id, "message": message])
        }
    }

    private func stopCallAudio() {
        guard (state == .recording || state == .paused), #available(macOS 13.0, *),
              let session = current as? FeedbackSession, session.isCall else { return }
        // Immediately sever call tap + microphone + automatic sharing.
        if state == .paused {
            session.stopCallAudioImmediately(stayPaused: true)
            let reason = (pauseInfo?["reason"] as? String) ?? "low-disk"
            pauseInfo = buildPauseInfo(
                reason: reason,
                freeBytes: FeedbackStorage.freeSpace(at: session.folder),
                recordedBytes: FeedbackStorage.fileSize(session.mediaURL),
                limitBytes: session.nextSizeLimit
            )
            emitState()
            return
        }
        session.stopCallAudioImmediately()
        state = .callStopped
        emitState()
    }

    private func finishCallLocally() {
        guard state == .callStopped || state == .recording || state == .paused else { return }
        stop(reason: "stopped")
    }

    private func startMicOnly() {
        guard state == .callStopped, #available(macOS 13.0, *),
              let session = current as? FeedbackSession, session.isCall else { return }
        if let free = FeedbackStorage.freeSpace(at: session.folder), free < FeedbackStorage.minimumFreeSpace {
            pause(reason: "low-disk", freeBytes: free, recordedBytes: FeedbackStorage.fileSize(session.mediaURL))
            return
        }
        let micDeviceID = self.micDeviceID
        Task { [weak self] in
            do {
                try await session.resumeMicOnly(micDeviceID: micDeviceID) { [weak self] payload in
                    self?.emit(payload)
                }
                guard let self else { return }
                pauseInfo = nil
                state = .recording
                emitState()
            } catch {
                guard let self else { return }
                emitState(error: (error as? FeedbackFailure)?.message
                    ?? "Could not start the microphone. \(error.localizedDescription)")
            }
        }
    }

    private func ensureBadgePanel() {
        if badge == nil {
            badge = FeedbackBadgePanel(
                receive: { [weak self] body in self?.receive(body, fromBadge: true) },
                loaded: { [weak self] in
                    guard let self else { return }
                    self.badge?.send(self.statePayload())
                }
            )
        }
    }

    private func showIdleBadgePanel() {
        ensureBadgePanel()
        badge?.show(on: NSScreen.main)
        badge?.send(statePayload())
    }

    @available(macOS 13.0, *)
    private func showBadgePanel(for session: FeedbackSession) {
        ensureBadgePanel()
        badge?.show(on: session.screen)
        badge?.send(statePayload())
    }

    @available(macOS 13.0, *)
    private func buildPauseInfo(
        reason: String,
        freeBytes: Int64?,
        recordedBytes: Int64,
        limitBytes: Int64
    ) -> [String: Any] {
        let required = FeedbackStorage.minimumFreeSpace
        let enoughSpace = freeBytes.map { $0 >= required } ?? (reason != "low-disk")
        let hasActiveSource: Bool = {
            guard let session = current as? FeedbackSession else { return true }
            return !session.isCall || !session.callAudioOff || session.hasMic
        }()
        let nextLimit = FeedbackSession.nextMilestone(after: recordedBytes, currentLimit: limitBytes)
        return [
            "reason": reason,
            "freeBytes": freeBytes ?? NSNull(),
            "requiredFreeBytes": required,
            "recordedBytes": recordedBytes,
            "limitBytes": limitBytes,
            "nextLimitBytes": nextLimit,
            "canResume": enoughSpace && hasActiveSource,
        ]
    }

    @available(macOS 13.0, *)
    private func pause(reason: String, freeBytes: Int64?, recordedBytes: Int64) {
        guard (state == .recording || state == .callStopped), !pausing,
              let session = current as? FeedbackSession else { return }
        pausing = true
        state = .paused
        pauseInfo = buildPauseInfo(
            reason: reason,
            freeBytes: freeBytes,
            recordedBytes: recordedBytes,
            limitBytes: session.nextSizeLimit
        )
        emitState()
        Task { [weak self] in
            await session.pause(reason: reason)
            guard let self else { return }
            pausing = false
            if self.state == .paused, self.current === session {
                let latestFree = FeedbackStorage.freeSpace(at: session.folder)
                let latestSize = FeedbackStorage.fileSize(session.mediaURL)
                self.pauseInfo = self.buildPauseInfo(
                    reason: reason,
                    freeBytes: latestFree,
                    recordedBytes: latestSize,
                    limitBytes: session.nextSizeLimit
                )
                self.emitState()
            }
        }
    }

    private func resume() {
        guard state == .paused, !pausing, !resuming, #available(macOS 13.0, *),
              let session = current as? FeedbackSession else { return }
        let free = FeedbackStorage.freeSpace(at: session.folder)
        let recorded = FeedbackStorage.fileSize(session.mediaURL)
        if let free, free < FeedbackStorage.minimumFreeSpace {
            session.updatePauseReason("low-disk")
            pauseInfo = buildPauseInfo(
                reason: "low-disk",
                freeBytes: free,
                recordedBytes: recorded,
                limitBytes: session.nextSizeLimit
            )
            emitState()
            return
        }
        if session.isCall && session.callAudioOff && !session.hasMic {
            emitState(error: "Call audio is off. Finish and save your recording to keep what was captured.")
            return
        }
        let reason = (pauseInfo?["reason"] as? String) ?? "size-limit"
        if reason == "size-limit" || recorded >= session.nextSizeLimit {
            session.advanceSizeLimit(currentBytes: recorded)
        }
        resuming = true
        let micDeviceID = self.micDeviceID
        Task { [weak self] in
            do {
                try await session.resume(
                    micDeviceID: micDeviceID,
                    onEvent: { [weak self] payload in self?.emit(payload) },
                    onIsolationLost: { [weak self] message in self?.handleCallIsolationLost(message) }
                )
                guard let self else { return }
                self.resuming = false
                if self.current === session && self.state == .paused {
                    self.pauseInfo = nil
                    self.state = .recording
                    self.emitState()
                }
            } catch {
                guard let self else { return }
                self.resuming = false
                let latestFree = FeedbackStorage.freeSpace(at: session.folder)
                let latestSize = FeedbackStorage.fileSize(session.mediaURL)
                self.pauseInfo = self.buildPauseInfo(
                    reason: reason,
                    freeBytes: latestFree,
                    recordedBytes: latestSize,
                    limitBytes: session.nextSizeLimit
                )
                self.emitState(error: (error as? FeedbackFailure)?.message
                    ?? "Could not resume recording. \(error.localizedDescription)")
            }
        }
    }

    @available(macOS 13.0, *)
    private func startMonitor(_ session: FeedbackSession) {
        monitor?.invalidate()
        let timer = Timer(timeInterval: 2, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, self.current === session else { return }
                let recorded = FeedbackStorage.fileSize(session.mediaURL)
                let free = FeedbackStorage.freeSpace(at: session.folder)
                if self.state == .recording {
                    if let free, free < FeedbackStorage.minimumFreeSpace {
                        self.pause(reason: "low-disk", freeBytes: free, recordedBytes: recorded)
                    } else if recorded >= session.nextSizeLimit {
                        self.pause(reason: "size-limit", freeBytes: free, recordedBytes: recorded)
                    }
                } else if self.state == .paused, let existing = self.pauseInfo {
                    let oldReason = existing["reason"] as? String ?? "low-disk"
                    let oldFree = existing["freeBytes"] as? Int64
                    let oldCanResume = existing["canResume"] as? Bool ?? false
                    // If free space dropped below 2 GB while paused at a size milestone, upgrade to low-disk.
                    let effectiveReason = (free.map { $0 < FeedbackStorage.minimumFreeSpace } ?? false) ? "low-disk" : oldReason
                    let next = self.buildPauseInfo(
                        reason: effectiveReason,
                        freeBytes: free,
                        recordedBytes: recorded,
                        limitBytes: session.nextSizeLimit
                    )
                    let nextCanResume = next["canResume"] as? Bool ?? false
                    let freeChanged: Bool = {
                        switch (oldFree, free) {
                        case (nil, nil): return false
                        case (let a?, let b?): return abs(a - b) >= 50_000_000
                        default: return true
                        }
                    }()
                    if effectiveReason != oldReason {
                        session.updatePauseReason(effectiveReason)
                    }
                    if effectiveReason != oldReason || nextCanResume != oldCanResume || freeChanged {
                        self.pauseInfo = next
                        self.emitState()
                    }
                }
            }
        }
        timer.tolerance = 0.5
        RunLoop.main.add(timer, forMode: .common)
        monitor = timer
    }

    // MARK: Stop

    private var pendingFailure: String?

    private func fail(_ message: String) {
        if state == .starting { pendingFailure = message } else { stop(reason: "error", error: message) }
    }

    func stop(reason: String, error: String? = nil) {
        guard (state == .recording || state == .callStopped || state == .paused), #available(macOS 13.0, *),
              let session = current as? FeedbackSession else { return }
        monitor?.invalidate()
        monitor = nil
        pauseInfo = nil
        pausing = false
        resuming = false
        state = .stopping
        emitState()
        Task { [weak self] in
            await session.finish(reason: reason)
            guard let self else { return }
            current = nil
            state = .idle
            idleBadgeRequested = false
            badge?.hide()
            emit(["type": "saved", "sessionId": session.id, "stopReason": reason])
            emitState(error: error)
        }
    }

    func shutdown() {
        if #available(macOS 13.0, *) { (replay as? FeedbackReplay)?.stop() }
        if let replayHotKey { UnregisterEventHotKey(replayHotKey); self.replayHotKey = nil }
        if let hotKey { UnregisterEventHotKey(hotKey); self.hotKey = nil }
        if let hotKeyHandler { RemoveEventHandler(hotKeyHandler); self.hotKeyHandler = nil }
        monitor?.invalidate()
        monitor = nil
        if #available(macOS 13.0, *), let session = current as? FeedbackSession {
            session.finishBeforeQuitting()
            current = nil
        }
    }
}

struct FeedbackFailure: Error {
    let message: String
    init(_ message: String) { self.message = message }
}

// MARK: - Speaker diarization & voice matching

// Computes normalized spectral acoustic embeddings from call audio windows using
// Accelerate/vDSP, clusters remote speakers as Speaker 1, Speaker 2, ... and
// matches against opted-in local profiles in voice-profiles.json only when the
// match is unambiguous (threshold >= 0.78 and margin >= 0.08).
final class FeedbackSpeakerMatcher: @unchecked Sendable {
    static let clearMatchThreshold: Double = 0.78
    static let clearMatchMargin: Double = 0.08
    static let clusterThreshold: Double = 0.72
    static let embeddingDim = 24

    private struct Cluster {
        let key: String
        let number: Int
        var centroid: [Double]
        var count: Int
        var matchedVoiceID: String?
        var matchedLabel: String?
        var matchStatus: String
    }

    private let lock = NSLock()
    private var clusters: [Cluster] = []
    private var profiles: [(id: String, label: String, embedding: [Double])]
    private var rollingBuffers: [Float] = []
    private var lastSampleRate: Double = 48_000
    private var timeline: [(start: Double, end: Double, key: String, label: String, matchStatus: String)] = []
    private var sessionStartTime: Date = Date()

    init(profiles: [(id: String, label: String, embedding: [Double])]) {
        self.profiles = profiles
    }

    func ingestAudio(_ buffer: AVAudioPCMBuffer, at elapsedSeconds: Double) {
        guard let channel = buffer.floatChannelData?[0] else { return }
        let frameCount = Int(buffer.frameLength)
        guard frameCount > 0 else { return }

        lock.lock()
        defer { lock.unlock() }
        lastSampleRate = buffer.format.sampleRate
        let slice = UnsafeBufferPointer(start: channel, count: frameCount)
        rollingBuffers.append(contentsOf: slice)
        let windowSamples = Int(lastSampleRate * 1.2)
        guard rollingBuffers.count >= windowSamples else { return }
        let chunk = Array(rollingBuffers.prefix(windowSamples))
        rollingBuffers.removeFirst(windowSamples / 2)

        guard let embedding = Self.extractEmbedding(from: chunk, sampleRate: lastSampleRate) else { return }
        let assignment = assignLocked(embedding: embedding)
        let windowDur = Double(chunk.count) / lastSampleRate
        let start = max(0, elapsedSeconds - windowDur)
        timeline.append((start: start, end: elapsedSeconds, key: assignment.key, label: assignment.label, matchStatus: assignment.matchStatus))
        if timeline.count > 200 {
            timeline.removeFirst(timeline.count - 200)
        }
    }

    func resolve(start: Double, end: Double) -> (speaker: String, label: String, matchStatus: String, speakersSnapshot: [String: Any]) {
        lock.lock()
        defer { lock.unlock() }
        let overlapping = timeline.filter { $0.end >= start - 0.5 && $0.start <= end + 0.5 }
        let chosen: (key: String, label: String, matchStatus: String)
        if let best = overlapping.last {
            chosen = (best.key, best.label, best.matchStatus)
        } else if let first = clusters.first {
            chosen = (first.key, first.matchedLabel ?? "Speaker \(first.number)", first.matchStatus)
        } else {
            let created = assignLocked(embedding: Self.fallbackUnitVector(dim: Self.embeddingDim))
            chosen = created
        }
        return (chosen.key, chosen.label, chosen.matchStatus, speakersDictionaryLocked())
    }

    func speakersDictionary() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        return speakersDictionaryLocked()
    }

    func embeddingsDictionary() -> [String: [Double]] {
        lock.lock()
        defer { lock.unlock() }
        var out: [String: [Double]] = [:]
        for c in clusters {
            out[c.key] = c.centroid
        }
        return out
    }

    private func speakersDictionaryLocked() -> [String: Any] {
        var dict: [String: Any] = [:]
        for c in clusters {
            dict[c.key] = [
                "key": c.key,
                "number": c.number,
                "label": c.matchedLabel ?? "Speaker \(c.number)",
                "source": c.matchedLabel != nil ? "matched" : "numbered",
                "voiceId": c.matchedVoiceID ?? NSNull() as Any,
                "voiceConsent": false,
            ]
        }
        return dict
    }

    private func assignLocked(embedding: [Double]) -> (key: String, label: String, matchStatus: String) {
        var bestIdx: Int?
        var bestSim = -1.0
        for (idx, cluster) in clusters.enumerated() {
            let sim = Self.cosine(cluster.centroid, embedding)
            if sim > bestSim {
                bestSim = sim
                bestIdx = idx
            }
        }
        if let idx = bestIdx, bestSim >= Self.clusterThreshold {
            let old = clusters[idx]
            let n = Double(old.count)
            let blended = zip(old.centroid, embedding).map { ($0 * n + $1) / (n + 1.0) }
            if let norm = Self.normalize(blended) {
                clusters[idx].centroid = norm
            }
            clusters[idx].count += 1
            let match = matchProfileLocked(embedding: clusters[idx].centroid)
            if let matched = match {
                clusters[idx].matchedVoiceID = matched.id
                clusters[idx].matchedLabel = matched.label
                clusters[idx].matchStatus = "matched"
            } else if !profiles.isEmpty && clusters[idx].matchedVoiceID == nil {
                clusters[idx].matchStatus = "uncertain"
            }
            let c = clusters[idx]
            return (c.key, c.matchedLabel ?? "Speaker \(c.number)", c.matchStatus)
        }
        let number = clusters.count + 1
        let key = "speaker-\(number)"
        let match = matchProfileLocked(embedding: embedding)
        let status = match != nil ? "matched" : (profiles.isEmpty ? "numbered" : "uncertain")
        let cluster = Cluster(
            key: key,
            number: number,
            centroid: embedding,
            count: 1,
            matchedVoiceID: match?.id,
            matchedLabel: match?.label,
            matchStatus: status
        )
        clusters.append(cluster)
        return (key, match?.label ?? "Speaker \(number)", status)
    }

    private func matchProfileLocked(embedding: [Double]) -> (id: String, label: String)? {
        guard !profiles.isEmpty else { return nil }
        var scored: [(score: Double, id: String, label: String)] = []
        for p in profiles where p.embedding.count == embedding.count {
            scored.append((Self.cosine(embedding, p.embedding), p.id, p.label))
        }
        guard !scored.isEmpty else { return nil }
        scored.sort { $0.score > $1.score }
        let best = scored[0]
        let second = scored.count > 1 ? scored[1].score : -1.0
        guard best.score >= Self.clearMatchThreshold,
              scored.count == 1 || (best.score - second) >= Self.clearMatchMargin else {
            return nil
        }
        return (best.id, best.label)
    }

    static func extractEmbedding(from samples: [Float], sampleRate: Double) -> [Double]? {
        var rms: Float = 0
        vDSP_rmsqv(samples, 1, &rms, vDSP_Length(samples.count))
        guard rms > 0.008 else { return nil } // skip silence

        let fftSize = 1024
        let hop = 512
        let log2n = vDSP_Length(10)
        guard let fftSetup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2)) else { return nil }
        defer { vDSP_destroy_fftsetup(fftSetup) }

        var window = [Float](repeating: 0, count: fftSize)
        vDSP_hann_window(&window, vDSP_Length(fftSize), Int32(vDSP_HANN_NORM))

        var bands = [Double](repeating: 0, count: embeddingDim)
        var real = [Float](repeating: 0, count: fftSize / 2)
        var imag = [Float](repeating: 0, count: fftSize / 2)
        var mags = [Float](repeating: 0, count: fftSize / 2)
        var frameCount = 0

        var pos = 0
        while pos + fftSize <= samples.count {
            var frame = Array(samples[pos..<(pos + fftSize)])
            vDSP_vmul(frame, 1, window, 1, &frame, 1, vDSP_Length(fftSize))
            real.withUnsafeMutableBufferPointer { rPtr in
                imag.withUnsafeMutableBufferPointer { iPtr in
                    var split = DSPSplitComplex(realp: rPtr.baseAddress!, imagp: iPtr.baseAddress!)
                    frame.withUnsafeBufferPointer { fPtr in
                        fPtr.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: fftSize / 2) { cPtr in
                            vDSP_ctoz(cPtr, 2, &split, 1, vDSP_Length(fftSize / 2))
                        }
                    }
                    vDSP_fft_zrip(fftSetup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                    vDSP_zvmags(&split, 1, &mags, 1, vDSP_Length(fftSize / 2))
                }
            }
            let binHz = sampleRate / Double(fftSize)
            for b in 0..<embeddingDim {
                let fLow = 80.0 * pow(4000.0 / 80.0, Double(b) / Double(embeddingDim))
                let fHigh = 80.0 * pow(4000.0 / 80.0, Double(b + 1) / Double(embeddingDim))
                let lo = max(1, min(fftSize / 2 - 1, Int(fLow / binHz)))
                let hi = max(lo + 1, min(fftSize / 2, Int(fHigh / binHz)))
                var sum: Float = 0
                for k in lo..<hi { sum += mags[k] }
                bands[b] += log1p(Double(sum / Float(hi - lo)))
            }
            frameCount += 1
            pos += hop
        }
        guard frameCount > 0 else { return nil }
        let averaged = bands.map { $0 / Double(frameCount) }
        return normalize(averaged)
    }

    private static func fallbackUnitVector(dim: Int) -> [Double] {
        var v = [Double](repeating: 0, count: dim)
        v[0] = 1.0
        return v
    }

    static func normalize(_ vec: [Double]) -> [Double]? {
        let sq = vec.reduce(0.0) { $0 + $1 * $1 }
        guard sq > 1e-12 else { return nil }
        let inv = 1.0 / sqrt(sq)
        return vec.map { $0 * inv }
    }

    static func cosine(_ a: [Double], _ b: [Double]) -> Double {
        guard a.count == b.count else { return 0.0 }
        return zip(a, b).reduce(0.0) { $0 + $1.0 * $1.1 }
    }
}

// MARK: - Core Audio process tap (macOS 14.2+)

// Captures isolated audio from only the chosen call app (Zoom or Slack) via
// Core Audio process taps. Never falls back to global/system audio capture.
@available(macOS 14.2, *)
final class FeedbackCallTap: @unchecked Sendable {
    let callApp: FeedbackCallApp
    let tappedPIDs: [pid_t]
    private var tapID = AudioObjectID(kAudioObjectUnknown)
    private var aggregateDeviceID = AudioObjectID(kAudioObjectUnknown)
    private var ioProcID: AudioDeviceIOProcID?
    private let queue = DispatchQueue(label: "orc.feedback.calltap")
    private let writer: FeedbackWriter
    private let onBuffer: (AVAudioPCMBuffer, CMTime?) -> Void
    private var termObserver: NSObjectProtocol?
    private var converter: AVAudioConverter?
    private let targetFormat: AVAudioFormat
    private var tapFormat: AVAudioFormat?
    private var firstHostTime: CMTime?
    private var framesWritten: Int64 = 0
    private var framesHeard: Int64 = 0
    private var transcriberFed = false
    private let lock = NSLock()
    private var transcriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?
    private var stopped = false

    init(
        callApp: FeedbackCallApp,
        writer: FeedbackWriter,
        onBuffer: @escaping (AVAudioPCMBuffer, CMTime?) -> Void,
        onIsolationLost: @escaping (String) -> Void
    ) throws {
        self.callApp = callApp
        self.writer = writer
        self.onBuffer = onBuffer
        guard let target = AVAudioFormat(
            commonFormat: .pcmFormatFloat32, sampleRate: 48_000, channels: 2, interleaved: false
        ) else {
            throw FeedbackFailure("Could not configure call audio format.")
        }
        self.targetFormat = target

        let (pids, objectIDs) = try Self.resolveProcessObjectIDs(for: callApp)
        self.tappedPIDs = pids

        let desc = CATapDescription(stereoMixdownOfProcesses: objectIDs)
        desc.name = "Orc Call Audio (\(callApp.displayName))"
        desc.isPrivate = true
        desc.isExclusive = false
        desc.muteBehavior = .unmuted

        var tap = AudioObjectID(kAudioObjectUnknown)
        let tapStatus = AudioHardwareCreateProcessTap(desc, &tap)
        guard tapStatus == noErr, tap != AudioObjectID(kAudioObjectUnknown) else {
            throw FeedbackFailure(
                "Could not isolate \(callApp.displayName) audio. Check System Settings > Privacy & Security > Screen & System Audio Recording (System Audio Recording Only)."
            )
        }
        self.tapID = tap

        do {
            var asbd = AudioStreamBasicDescription()
            var propAddr = AudioObjectPropertyAddress(
                mSelector: kAudioTapPropertyFormat,
                mScope: kAudioObjectPropertyScopeGlobal,
                mElement: kAudioObjectPropertyElementMain
            )
            var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
            let fmtStatus = AudioObjectGetPropertyData(tap, &propAddr, 0, nil, &size, &asbd)
            guard fmtStatus == noErr, let sourceFormat = AVAudioFormat(streamDescription: &asbd) else {
                throw FeedbackFailure("Could not read \(callApp.displayName) tap audio format.")
            }
            self.tapFormat = sourceFormat
            self.converter = (sourceFormat == target) ? nil : AVAudioConverter(from: sourceFormat, to: target)

            let aggDesc: [String: Any] = [
                kAudioAggregateDeviceNameKey: "OrcCallTap-\(UUID().uuidString)",
                kAudioAggregateDeviceUIDKey: "com.orc.calltap.\(UUID().uuidString)",
                kAudioAggregateDeviceIsPrivateKey: true,
                kAudioAggregateDeviceTapAutoStartKey: true,
                kAudioAggregateDeviceTapListKey: [[
                    kAudioSubTapUIDKey: desc.uuid.uuidString,
                    kAudioSubTapDriftCompensationKey: true,
                ]],
            ]
            var aggID = AudioObjectID(kAudioObjectUnknown)
            let aggStatus = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &aggID)
            guard aggStatus == noErr, aggID != AudioObjectID(kAudioObjectUnknown) else {
                throw FeedbackFailure("Could not create private audio device for \(callApp.displayName).")
            }
            self.aggregateDeviceID = aggID

            var procID: AudioDeviceIOProcID?
            let ioStatus = AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, queue) { [weak self] _, inInputData, inInputTime, _, _ in
                self?.receive(inInputData, at: inInputTime)
            }
            guard ioStatus == noErr, let procID else {
                throw FeedbackFailure("Could not attach audio tap for \(callApp.displayName).")
            }
            self.ioProcID = procID

            let startStatus = AudioDeviceStart(aggID, procID)
            guard startStatus == noErr else {
                throw FeedbackFailure("Could not start isolated capture for \(callApp.displayName).")
            }
        } catch {
            stop()
            throw error
        }

        let watchedPIDs = Set(pids)
        termObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main
        ) { [weak self] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                  watchedPIDs.contains(app.processIdentifier) else { return }
            let stillAlive = NSWorkspace.shared.runningApplications.contains { callApp.matches(bundleID: $0.bundleIdentifier) }
            if !stillAlive {
                self?.stop()
                onIsolationLost("\(callApp.displayName) closed, so Orc stopped call audio immediately.")
            }
        }
    }

    static func resolveProcessObjectIDs(for callApp: FeedbackCallApp) throws -> (pids: [pid_t], objectIDs: [AudioObjectID]) {
        let matchedApps = NSWorkspace.shared.runningApplications.filter { callApp.matches(bundleID: $0.bundleIdentifier) }
        var pids: [pid_t] = []
        var objectIDs: [AudioObjectID] = []
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        for app in matchedApps {
            var pid = app.processIdentifier
            var processObj = AudioObjectID(kAudioObjectUnknown)
            var size = UInt32(MemoryLayout<AudioObjectID>.size)
            let status = AudioObjectGetPropertyData(
                AudioObjectID(kAudioObjectSystemObject),
                &address,
                UInt32(MemoryLayout<pid_t>.size),
                &pid,
                &size,
                &processObj
            )
            if status == noErr, processObj != AudioObjectID(kAudioObjectUnknown) {
                pids.append(pid)
                objectIDs.append(processObj)
            }
        }
        guard !objectIDs.isEmpty else {
            throw FeedbackFailure("Open \(callApp.displayName) and join a call first. Orc stops if it cannot isolate \(callApp.displayName) audio.")
        }
        return (pids, objectIDs)
    }

    func setTranscriber(_ transcriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?) {
        lock.lock()
        self.transcriber = transcriber
        transcriberFed = false
        lock.unlock()
    }

    private func receive(_ inputData: UnsafePointer<AudioBufferList>, at inputTime: UnsafePointer<AudioTimeStamp>) {
        lock.lock()
        let isStopped = stopped
        lock.unlock()
        guard !isStopped, let tapFormat else { return }

        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inputData))
        guard let firstBuf = abl.first, firstBuf.mData != nil, firstBuf.mDataByteSize > 0 else { return }
        let bytesPerFrame = max(Int(tapFormat.streamDescription.pointee.mBytesPerFrame), 1)
        let frameCount = AVAudioFrameCount(Int(firstBuf.mDataByteSize) / bytesPerFrame)
        guard frameCount > 0, let rawBuffer = AVAudioPCMBuffer(pcmFormat: tapFormat, frameCapacity: frameCount) else { return }
        rawBuffer.frameLength = frameCount
        let dst = UnsafeMutableAudioBufferListPointer(rawBuffer.mutableAudioBufferList)
        for idx in 0..<min(abl.count, dst.count) {
            if let srcData = abl[idx].mData, let dstData = dst[idx].mData {
                let copyBytes = min(Int(abl[idx].mDataByteSize), Int(dst[idx].mDataByteSize))
                memcpy(dstData, srcData, copyBytes)
                dst[idx].mDataByteSize = UInt32(copyBytes)
            }
        }

        if firstHostTime == nil {
            let host = (inputTime.pointee.mFlags.contains(.hostTimeValid)) ? inputTime.pointee.mHostTime : mach_absolute_time()
            firstHostTime = CMClockMakeHostTimeFromSystemUnits(host)
        }
        guard let first = firstHostTime else { return }
        let heardAt = CMTimeAdd(first, CMTime(value: framesHeard, timescale: CMTimeScale(tapFormat.sampleRate)))
        framesHeard += Int64(frameCount)

        let stereo = convertIfNeeded(rawBuffer) ?? rawBuffer
        let writtenAt = CMTimeAdd(first, CMTime(value: framesWritten, timescale: CMTimeScale(stereo.format.sampleRate)))
        framesWritten += Int64(stereo.frameLength)
        if let sample = FeedbackMicTap.sampleBuffer(stereo, at: writtenAt) {
            writer.appendAppAudio(sample)
        }

        onBuffer(stereo, CMTimeSubtract(heardAt, writer.origin))
        lock.lock()
        let activeTranscriber = transcriber
        let start: CMTime? = transcriberFed ? nil : CMTimeSubtract(heardAt, writer.origin)
        transcriberFed = true
        lock.unlock()
        activeTranscriber?(stereo, start)
    }

    private func convertIfNeeded(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let converter else { return buffer }
        let ratio = targetFormat.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 16
        guard let result = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: capacity) else { return nil }
        var pending: AVAudioPCMBuffer? = buffer
        let status = converter.convert(to: result, error: nil) { _, inputStatus in
            guard let next = pending else {
                inputStatus.pointee = .noDataNow
                return nil
            }
            pending = nil
            inputStatus.pointee = .haveData
            return next
        }
        return status != .error && result.frameLength > 0 ? result : nil
    }

    func stop() {
        lock.lock()
        if stopped {
            lock.unlock()
            return
        }
        stopped = true
        transcriber = nil
        lock.unlock()

        if let observer = termObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(observer)
            termObserver = nil
        }
        if aggregateDeviceID != AudioObjectID(kAudioObjectUnknown) {
            if let ioProcID {
                AudioDeviceStop(aggregateDeviceID, ioProcID)
                AudioDeviceDestroyIOProcID(aggregateDeviceID, ioProcID)
                self.ioProcID = nil
            }
            AudioHardwareDestroyAggregateDevice(aggregateDeviceID)
            aggregateDeviceID = AudioObjectID(kAudioObjectUnknown)
        }
        if tapID != AudioObjectID(kAudioObjectUnknown) {
            AudioHardwareDestroyProcessTap(tapID)
            tapID = AudioObjectID(kAudioObjectUnknown)
        }
    }

    deinit {
        stop()
    }
}

// The game logs playback starts in wall time. Keep only this process's lines
// overlapping the movie, even if the game exits or rotates its log later.
private struct RapidsDialogue: Sendable {
    private struct Playback: Decodable {
        let startMs: Int64
        let durationMs: Int
        let speaker: String
        let text: String
    }

    let log: URL
    let origin: Date
    var pauses: [DateInterval] = []

    // Map both ends of a clip to the movie clock. A clip entirely inside
    // a pause collapses to a single instant and has no recorded audio.
    private func movieTime(_ date: Date) -> TimeInterval {
        var skipped: TimeInterval = 0
        for pause in pauses {
            if date < pause.start { break }
            if date <= pause.end { return pause.start.timeIntervalSince(origin) - skipped }
            skipped += pause.duration
        }
        return date.timeIntervalSince(origin) - skipped
    }

    func save(to folder: URL, through stop: Date) {
        let fd = open(log.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard fd >= 0 else { return }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        var attributes = stat()
        let limit = 4 * 1024 * 1024
        guard fstat(fd, &attributes) == 0, attributes.st_mode & S_IFMT == S_IFREG,
              let data = try? handle.read(upToCount: limit + 1), data.count <= limit else { return }

        let decoder = JSONDecoder()
        var snapshot = Data()
        let duration = movieTime(stop)
        for row in data.split(separator: 0x0a) {
            guard row.count <= 16_384, let line = try? decoder.decode(Playback.self, from: row),
                  (1...300_000).contains(line.durationMs) else { continue }
            let playback = Date(timeIntervalSince1970: Double(line.startMs) / 1000)
            let start = movieTime(playback)
            let end = min(duration, movieTime(playback.addingTimeInterval(Double(line.durationMs) / 1000)))
            guard end > 0, start < end else { continue }
            let event: [String: Any] = [
                "start": start, "end": end, "speakerLabel": line.speaker, "text": line.text,
            ]
            if let encoded = try? JSONSerialization.data(withJSONObject: event) {
                snapshot.append(encoded)
                snapshot.append(0x0a)
            }
        }
        if !snapshot.isEmpty {
            try? snapshot.write(to: folder.appendingPathComponent("rapids-dialogue.jsonl"), options: .atomic)
        }
    }
}

// MARK: - Session

@available(macOS 13.0, *)
@MainActor
final class FeedbackSession {
    let id: String
    let folder: URL
    let movieURL: URL
    let mediaURL: URL
    let isCall: Bool
    let screen: NSScreen?
    private var info: [String: Any]
    private let writer: FeedbackWriter
    private var stream: SCStream?
    private var callTapObj: AnyObject?
    private var speakerMatcher: FeedbackSpeakerMatcher?
    private var engine: AVAudioEngine?
    private var micTap: FeedbackMicTap?
    private var micTranscript: AnyObject?
    private var appTranscript: AnyObject?
    private var rapidsDialogue: RapidsDialogue?
    private var callTranscript: AnyObject?
    private var configurationObserver: NSObjectProtocol?
    private var callStartedAt = Date()
    private let startedAtDate: Date
    private var sources: FeedbackSources
    private var targetPID: pid_t?
    private var capturedWindow: SCWindow?
    private var capturedSize: CGSize = .zero
    private var callApp: FeedbackCallApp?
    private var pausedAt: Date?
    private var pausedSeconds: TimeInterval = 0
    private var lastActiveElapsed: TimeInterval = 0
    private var callSegmentStartedAt = Date()
    private var callSegmentOffset: TimeInterval = 0
    private var micLineID = 1
    private var appLineID = 1
    private var callLineID = 1
    private(set) var nextSizeLimit: Int64 = FeedbackStorage.sizeLimit

    var callAudioOff: Bool { (info["callAudioOff"] as? Bool) == true }
    var hasMic: Bool { sources.mic }

    static func nextMilestone(after bytes: Int64, currentLimit: Int64) -> Int64 {
        let step = FeedbackStorage.sizeLimit
        let base = max(currentLimit, step)
        if bytes < base { return base }
        return ((bytes / step) + 1) * step
    }

    func advanceSizeLimit(currentBytes: Int64) {
        let step = FeedbackStorage.sizeLimit
        nextSizeLimit = max(nextSizeLimit + step, ((currentBytes / step) + 1) * step)
    }

    func updatePauseReason(_ reason: String) {
        info["pauseReason"] = reason
        FeedbackStorage.writeSession(info, to: folder)
    }

    private func activeElapsed(at date: Date = Date()) -> TimeInterval {
        if let pausedAt {
            return max(0, pausedAt.timeIntervalSince(startedAtDate) - pausedSeconds)
        }
        return max(0, date.timeIntervalSince(startedAtDate) - pausedSeconds)
    }

    var summary: [String: Any] {
        [
            "id": id,
            "app": info["app"] ?? NSNull(),
            "windowTitle": info["windowTitle"] ?? NSNull(),
            "startedAt": info["startedAt"] ?? NSNull(),
            "sources": info["sources"] ?? NSNull(),
            "kind": info["kind"] ?? "window",
            "callApp": info["callApp"] ?? NSNull(),
            "callAudioOff": info["callAudioOff"] ?? false,
            "consent": info["consent"] ?? NSNull(),
            "speakers": info["speakers"] ?? [:],
            "pausedAt": info["pausedAt"] ?? NSNull(),
            "pausedSeconds": pausedSeconds,
            "pauseReason": info["pauseReason"] ?? NSNull(),
            "elapsedSeconds": pausedAt != nil ? lastActiveElapsed : activeElapsed(),
            "nextSizeLimit": nextSizeLimit,
        ]
    }

    private init(
        id: String,
        folder: URL,
        mediaURL: URL,
        isCall: Bool,
        startedAt: Date,
        sources: FeedbackSources,
        info: [String: Any],
        writer: FeedbackWriter,
        screen: NSScreen?
    ) {
        self.id = id
        self.folder = folder
        self.movieURL = folder.appendingPathComponent("recording.mov")
        self.mediaURL = mediaURL
        self.isCall = isCall
        self.startedAtDate = startedAt
        self.sources = sources
        self.info = info
        self.writer = writer
        self.screen = screen
    }

    static func begin(
        app: NSRunningApplication, sources: FeedbackSources, micDeviceID: String?, root: URL,
        onLine: @escaping ([String: Any]) -> Void, onFailure: @escaping (String) -> Void
    ) async throws -> FeedbackSession {
        if sources.mic {
            guard await AVCaptureDevice.requestAccess(for: .audio) else {
                throw FeedbackFailure("Allow Orc to use the microphone in System Settings > Privacy & Security > Microphone.")
            }
        }
        var window: SCWindow?
        if sources.needsWindow {
            if !CGPreflightScreenCaptureAccess() {
                CGRequestScreenCaptureAccess()
                throw FeedbackFailure("Allow Orc to record the screen in System Settings > Privacy & Security > Screen & System Audio Recording, then try again.")
            }
            let content: SCShareableContent
            do {
                content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
            } catch {
                throw FeedbackFailure("Allow Orc to record the screen in System Settings > Privacy & Security > Screen & System Audio Recording, then try again.")
            }
            window = frontWindow(of: app.processIdentifier, in: content)
            guard window != nil else {
                throw FeedbackFailure("Could not find a window of \(app.localizedName ?? "that app") to record. Bring one to the front and try again.")
            }
        }

        let started = Date()
        let id = FeedbackStorage.newSessionID(at: started)
        let folder = root.appendingPathComponent(id, isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch { throw FeedbackFailure("Could not create the recording folder \(folder.path).") }

        let movieURL = folder.appendingPathComponent("recording.mov")
        let size = window.map { pixelSize(of: $0) } ?? CGSize(width: 2, height: 2)
        let writer: FeedbackWriter
        do {
            writer = try FeedbackWriter(
                url: movieURL,
                fileType: .mov,
                video: sources.video ? size : nil, appAudio: sources.appAudio, mic: sources.mic
            )
        } catch {
            try? FileManager.default.removeItem(at: folder)
            throw FeedbackFailure("Could not create the recording file. \(error.localizedDescription)")
        }

        let info: [String: Any] = [
            "id": id,
            "app": app.localizedName ?? app.bundleIdentifier ?? "App",
            "bundleId": app.bundleIdentifier ?? NSNull(),
            "windowTitle": window?.title ?? NSNull(),
            "startedAt": FeedbackStorage.timestamp(started),
            "endedAt": NSNull(),
            "sources": sources.json,
            "kind": "window",
            "state": "recording",
            "stopReason": NSNull(),
            "bytes": 0,
        ]
        let session = FeedbackSession(
            id: id, folder: folder, mediaURL: movieURL, isCall: false,
            startedAt: started, sources: sources,
            info: info, writer: writer, screen: window.flatMap { screen(containing: $0.frame) }
        )
        session.targetPID = app.processIdentifier
        session.capturedWindow = window
        session.capturedSize = size
        let debugGame = app.localizedName?.hasPrefix("Godot") == true
            && ["Orc Rapids", "Orc Rapids (DEBUG)"].contains(window?.title ?? "")
        if sources.appAudio && sources.mic,
           app.bundleIdentifier == "tools.orc.rapids" || app.localizedName == "Orc Rapids" || debugGame,
           let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first {
            let elapsed = CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), writer.origin).seconds
            session.rapidsDialogue = RapidsDialogue(
                log: support.appendingPathComponent("Godot/app_userdata/Orc Rapids/orc-voice-\(app.processIdentifier).jsonl"),
                origin: Date().addingTimeInterval(-elapsed)
            )
        }
        writer.onFailure = { message in
            DispatchQueue.main.async { MainActor.assumeIsolated { onFailure(message) } }
        }
        FeedbackStorage.writeSession(info, to: folder)

        do {
            if sources.mic { try session.startMicrophone(deviceUID: micDeviceID, onLine: onLine) }
            if let window {
                try await session.startCapture(window: window, size: size, sources: sources)
            }
        } catch {
            // A recording that never started leaves no session behind.
            await session.finish(reason: "error")
            try? FileManager.default.removeItem(at: folder)
            throw (error as? FeedbackFailure) ?? FeedbackFailure("Recording could not start. \(error.localizedDescription)")
        }
        return session
    }

    @available(macOS 14.2, *)
    static func beginCall(
        callApp: FeedbackCallApp,
        includeMic: Bool,
        suggestOnStop: Bool,
        sharingAgreed: Bool,
        micDeviceID: String?,
        root: URL,
        onEvent: @escaping ([String: Any]) -> Void,
        onIsolationLost: @escaping (String) -> Void,
        onFailure: @escaping (String) -> Void
    ) async throws -> FeedbackSession {
        if includeMic {
            guard await AVCaptureDevice.requestAccess(for: .audio) else {
                throw FeedbackFailure("Allow Orc to use the microphone in System Settings > Privacy & Security > Microphone.")
            }
        }
        // Fail early before creating a session folder if the call app isn't running or isolated.
        _ = try FeedbackCallTap.resolveProcessObjectIDs(for: callApp)

        let started = Date()
        let id = FeedbackStorage.newSessionID(at: started)
        let folder = root.appendingPathComponent(id, isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch { throw FeedbackFailure("Could not create the recording folder \(folder.path).") }

        let audioURL = folder.appendingPathComponent("call.m4a")
        let writer: FeedbackWriter
        do {
            writer = try FeedbackWriter(url: audioURL, fileType: .m4a, video: nil, appAudio: true, mic: includeMic)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            throw FeedbackFailure("Could not create the call recording file. \(error.localizedDescription)")
        }

        let sources = FeedbackSources(["video": false, "appAudio": true, "mic": includeMic])
        let consent: [String: Any] = [
            "recordingAgreed": true,
            "sharingAgreed": sharingAgreed,
            "suggestOnStop": suggestOnStop && sharingAgreed,
            "askAgreed": false,
            "agreedAt": FeedbackStorage.timestamp(started),
            "stoppedCallAudioAt": NSNull(),
            "continuedMicOnly": false,
        ]
        let info: [String: Any] = [
            "id": id,
            "app": callApp.displayName,
            "bundleId": callApp.bundlePrefixes.first ?? NSNull(),
            "windowTitle": NSNull(),
            "startedAt": FeedbackStorage.timestamp(started),
            "endedAt": NSNull(),
            "sources": sources.json,
            "kind": "call",
            "callApp": callApp.rawValue,
            "callAudioOff": false,
            "consent": consent,
            "speakers": [String: Any](),
            "state": "recording",
            "stopReason": NSNull(),
            "bytes": 0,
        ]

        let session = FeedbackSession(
            id: id, folder: folder, mediaURL: audioURL, isCall: true,
            startedAt: started, sources: sources,
            info: info, writer: writer, screen: NSScreen.main
        )
        session.callStartedAt = started
        session.callSegmentStartedAt = started
        session.callSegmentOffset = 0
        session.callApp = callApp
        writer.onFailure = { message in
            DispatchQueue.main.async { MainActor.assumeIsolated { onFailure(message) } }
        }
        FeedbackStorage.writeSession(info, to: folder)

        do {
            let matcher = FeedbackSpeakerMatcher(profiles: FeedbackStorage.loadVoiceProfiles())
            session.speakerMatcher = matcher
            let tap = try FeedbackCallTap(
                callApp: callApp,
                writer: writer,
                onBuffer: { [weak session] buffer, _ in
                    guard let session else { return }
                    matcher.ingestAudio(buffer, at: session.callSegmentOffset + Date().timeIntervalSince(session.callSegmentStartedAt))
                },
                onIsolationLost: { message in
                    DispatchQueue.main.async { MainActor.assumeIsolated { onIsolationLost(message) } }
                }
            )
            session.callTapObj = tap
            if #available(macOS 26.0, *),
               let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48_000, channels: 2, interleaved: false) {
                let transcript = FeedbackTranscript(
                    sessionID: id,
                    file: folder.appendingPathComponent("transcript.jsonl"),
                    channel: "call",
                    speakerResolver: { [weak session] start, end in
                        let resolved = matcher.resolve(start: start, end: end)
                        if let session {
                            session.mergeSpeakers(resolved.speakersSnapshot)
                            FeedbackStorage.writeEmbeddings(matcher.embeddingsDictionary(), to: session.folder)
                        }
                        return (resolved.speaker, resolved.label, resolved.matchStatus)
                    },
                    onLine: onEvent
                )
                transcript.beginCallTap(tap: tap, format: format)
                session.callTranscript = transcript
            }
            if includeMic {
                try session.startMicrophone(deviceUID: micDeviceID, onLine: onEvent)
            }
        } catch {
            await session.finish(reason: "error")
            try? FileManager.default.removeItem(at: folder)
            throw (error as? FeedbackFailure) ?? FeedbackFailure("Call recording could not start. \(error.localizedDescription)")
        }
        return session
    }

    private func mergeSpeakers(_ latest: [String: Any]) {
        var currentSpeakers = (info["speakers"] as? [String: Any]) ?? [:]
        var changed = false
        for (key, value) in latest {
            if currentSpeakers[key] == nil {
                currentSpeakers[key] = value
                changed = true
            }
        }
        if changed {
            info["speakers"] = currentSpeakers
            FeedbackStorage.writeSession(info, to: folder)
        }
    }

    func stopCallAudioImmediately(stayPaused: Bool = false) {
        if #available(macOS 14.2, *), let tap = callTapObj as? FeedbackCallTap {
            tap.stop()
            callTapObj = nil
        }
        stopMicrophone()
        if #available(macOS 26.0, *) {
            if let ct = callTranscript as? FeedbackTranscript {
                callLineID = max(callLineID, ct.nextLineID)
                Task { await ct.finish() }
                callTranscript = nil
            }
            if let mt = micTranscript as? FeedbackTranscript {
                micLineID = max(micLineID, mt.nextLineID)
                Task { await mt.finish() }
                micTranscript = nil
            }
        }
        if let matcher = speakerMatcher {
            FeedbackStorage.writeEmbeddings(matcher.embeddingsDictionary(), to: folder)
        }
        info["callAudioOff"] = true
        if !stayPaused {
            info["state"] = "call-stopped"
        }
        sources.appAudio = false
        sources.mic = false
        var infoSources = (info["sources"] as? [String: Any]) ?? [:]
        infoSources["appAudio"] = false
        infoSources["mic"] = false
        info["sources"] = infoSources
        var consent = (info["consent"] as? [String: Any]) ?? [:]
        consent["stoppedCallAudioAt"] = FeedbackStorage.timestamp(Date())
        consent["suggestOnStop"] = false
        consent["sharingAgreed"] = false
        consent["askAgreed"] = false
        info["consent"] = consent
        FeedbackStorage.writeSession(info, to: folder)
    }

    private func finishAppTranscript() async {
        guard #available(macOS 26.0, *), let transcript = appTranscript as? FeedbackTranscript else { return }
        appTranscript = nil
        await transcript.finish()
        appLineID = transcript.nextLineID
    }

    func pause(reason: String) async {
        guard pausedAt == nil else { return }
        let now = Date()
        let pauseTime = CMClockGetTime(CMClockGetHostTimeClock())
        lastActiveElapsed = activeElapsed(at: now)
        pausedAt = now
        writer.pause(at: pauseTime)
        if let stream {
            try? await stream.stopCapture()
            self.stream = nil
        }
        if #available(macOS 14.2, *), let tap = callTapObj as? FeedbackCallTap {
            tap.stop()
            callTapObj = nil
        }
        stopMicrophone()
        await finishAppTranscript()
        if #available(macOS 26.0, *) {
            if let ct = callTranscript as? FeedbackTranscript {
                callLineID = max(callLineID, ct.nextLineID)
                await ct.finish()
                callTranscript = nil
            }
            if let mt = micTranscript as? FeedbackTranscript {
                micLineID = max(micLineID, mt.nextLineID)
                await mt.finish()
                micTranscript = nil
            }
        }
        if let matcher = speakerMatcher {
            FeedbackStorage.writeEmbeddings(matcher.embeddingsDictionary(), to: folder)
        }
        info["state"] = "paused"
        info["pauseReason"] = reason
        info["pausedAt"] = FeedbackStorage.timestamp(now)
        info["pausedSeconds"] = pausedSeconds
        info["elapsedSeconds"] = lastActiveElapsed
        info["bytes"] = FeedbackStorage.fileSize(mediaURL)
        FeedbackStorage.writeSession(info, to: folder)
    }

    func resume(
        micDeviceID: String?,
        onEvent: @escaping ([String: Any]) -> Void,
        onIsolationLost: @escaping (String) -> Void
    ) async throws {
        guard let pausedSince = pausedAt else { return }
        var windowToResume: SCWindow?
        if !isCall && sources.needsWindow {
            guard let pid = targetPID else {
                throw FeedbackFailure("The recorded window is no longer available. Finish and save to keep what you recorded.")
            }
            let content: SCShareableContent
            do {
                content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
            } catch {
                throw FeedbackFailure("Could not access the window to resume. Finish and save to keep what you recorded.")
            }
            if let previous = capturedWindow,
               let matching = content.windows.first(where: { $0.windowID == previous.windowID }) {
                windowToResume = matching
            } else {
                windowToResume = Self.frontWindow(of: pid, in: content)
            }
            guard windowToResume != nil else {
                throw FeedbackFailure("The recorded window closed while paused. Finish and save to keep what you recorded.")
            }
            capturedWindow = windowToResume
        }
        if isCall && !callAudioOff, #available(macOS 14.2, *), let callApp {
            _ = try FeedbackCallTap.resolveProcessObjectIDs(for: callApp)
        }

        let now = Date()
        let resumeTime = CMClockGetTime(CMClockGetHostTimeClock())
        let pauseDelta = max(0, now.timeIntervalSince(pausedSince))
        pausedSeconds += pauseDelta
        pausedAt = nil
        writer.resume(at: resumeTime)
        callSegmentStartedAt = now
        callSegmentOffset = lastActiveElapsed

        do {
            if isCall && !callAudioOff, #available(macOS 14.2, *), let callApp {
                let matcher = speakerMatcher ?? FeedbackSpeakerMatcher(profiles: FeedbackStorage.loadVoiceProfiles())
                speakerMatcher = matcher
                let tap = try FeedbackCallTap(
                    callApp: callApp,
                    writer: writer,
                    onBuffer: { [weak self] buffer, _ in
                        guard let self else { return }
                        matcher.ingestAudio(buffer, at: self.callSegmentOffset + Date().timeIntervalSince(self.callSegmentStartedAt))
                    },
                    onIsolationLost: { message in
                        DispatchQueue.main.async { MainActor.assumeIsolated { onIsolationLost(message) } }
                    }
                )
                callTapObj = tap
                if #available(macOS 26.0, *),
                   let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48_000, channels: 2, interleaved: false) {
                    let transcript = FeedbackTranscript(
                        sessionID: id,
                        file: folder.appendingPathComponent("transcript.jsonl"),
                        channel: "call",
                        timeOffset: lastActiveElapsed,
                        initialLineID: callLineID,
                        speakerResolver: { [weak self] start, end in
                            let resolved = matcher.resolve(start: start, end: end)
                            if let self {
                                self.mergeSpeakers(resolved.speakersSnapshot)
                                FeedbackStorage.writeEmbeddings(matcher.embeddingsDictionary(), to: self.folder)
                            }
                            return (resolved.speaker, resolved.label, resolved.matchStatus)
                        },
                        onLine: onEvent
                    )
                    transcript.beginCallTap(tap: tap, format: format)
                    callTranscript = transcript
                }
            }
            if sources.mic {
                try startMicrophone(deviceUID: micDeviceID, timeOffset: lastActiveElapsed, onLine: onEvent)
            }
            if !isCall, let windowToResume {
                try await startCapture(window: windowToResume, size: capturedSize, sources: sources)
            }
        } catch {
            // Re-pause cleanly so nothing leaks and the recording stays intact for Finish and save.
            pausedSeconds -= pauseDelta
            pausedAt = pausedSince
            writer.pause(at: resumeTime)
            if let stream {
                try? await stream.stopCapture()
                self.stream = nil
            }
            if #available(macOS 14.2, *), let tap = callTapObj as? FeedbackCallTap {
                tap.stop()
                callTapObj = nil
            }
            stopMicrophone()
            await finishAppTranscript()
            if #available(macOS 26.0, *) {
                if let ct = callTranscript as? FeedbackTranscript {
                    callLineID = max(callLineID, ct.nextLineID)
                    await ct.finish()
                    callTranscript = nil
                }
                if let mt = micTranscript as? FeedbackTranscript {
                    micLineID = max(micLineID, mt.nextLineID)
                    await mt.finish()
                    micTranscript = nil
                }
            }
            throw error
        }

        rapidsDialogue?.pauses.append(DateInterval(start: pausedSince, duration: pauseDelta))
        info["state"] = "recording"
        info["pausedAt"] = NSNull()
        info["pauseReason"] = NSNull()
        info["pausedSeconds"] = pausedSeconds
        info["elapsedSeconds"] = lastActiveElapsed
        info["bytes"] = FeedbackStorage.fileSize(mediaURL)
        FeedbackStorage.writeSession(info, to: folder)
    }

    func resumeMicOnly(micDeviceID: String?, onLine: @escaping ([String: Any]) -> Void) async throws {
        guard await AVCaptureDevice.requestAccess(for: .audio) else {
            throw FeedbackFailure("Allow Orc to use the microphone in System Settings > Privacy & Security > Microphone.")
        }
        writer.enableLateMicIfSupported()
        let offset = activeElapsed()
        try startMicrophone(deviceUID: micDeviceID, timeOffset: offset, onLine: onLine)
        info["state"] = "recording"
        sources.appAudio = false
        sources.mic = true
        var infoSources = (info["sources"] as? [String: Any]) ?? [:]
        infoSources["appAudio"] = false
        infoSources["mic"] = true
        info["sources"] = infoSources
        var consent = (info["consent"] as? [String: Any]) ?? [:]
        consent["continuedMicOnly"] = true
        info["consent"] = consent
        FeedbackStorage.writeSession(info, to: folder)
    }

    // CGWindowList is ordered front to back, SCShareableContent is not.
    private static func frontWindow(of pid: pid_t, in content: SCShareableContent) -> SCWindow? {
        let candidates = content.windows.filter {
            $0.owningApplication?.processID == pid && $0.windowLayer == 0 && $0.isOnScreen
                && $0.frame.width > 40 && $0.frame.height > 40
        }
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
            as? [[String: Any]] ?? []
        for entry in list {
            guard (entry[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid,
                  (entry[kCGWindowLayer as String] as? NSNumber)?.intValue == 0,
                  let number = (entry[kCGWindowNumber as String] as? NSNumber)?.uint32Value,
                  let window = candidates.first(where: { $0.windowID == number }) else { continue }
            return window
        }
        return candidates.max { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }
    }

    // SCWindow frames are in global display points, top-left origin.
    private static func screen(containing frame: CGRect) -> NSScreen? {
        guard let primary = NSScreen.screens.first else { return nil }
        let center = NSPoint(x: frame.midX, y: primary.frame.maxY - frame.midY)
        return NSScreen.screens.first { $0.frame.contains(center) } ?? NSScreen.main
    }

    // At most 1920 px on the longer side, even, in pixels of the window's screen.
    private static func pixelSize(of window: SCWindow) -> CGSize {
        let scale = screen(containing: window.frame)?.backingScaleFactor ?? 2
        let width = window.frame.width * scale
        let height = window.frame.height * scale
        let fit = min(1, 1920 / max(width, height, 1))
        func even(_ value: CGFloat) -> CGFloat { max(2, (value * fit / 2).rounded(.down) * 2) }
        return CGSize(width: even(width), height: even(height))
    }

    private func startCapture(window: SCWindow, size: CGSize, sources: FeedbackSources) async throws {
        // A window filter never includes Orc's badge or any other window.
        let filter = SCContentFilter(desktopIndependentWindow: window)
        let config = SCStreamConfiguration()
        config.width = sources.video ? Int(size.width) : 2
        config.height = sources.video ? Int(size.height) : 2
        config.minimumFrameInterval = CMTime(value: 1, timescale: sources.video ? 30 : 1)
        config.pixelFormat = kCVPixelFormatType_32BGRA
        config.showsCursor = true
        config.queueDepth = 6
        if #available(macOS 14.0, *) { config.scalesToFit = true }
        if sources.appAudio {
            config.capturesAudio = true
            config.excludesCurrentProcessAudio = true
            config.sampleRate = 48_000
            config.channelCount = 2
        }
        let stream = SCStream(filter: filter, configuration: config, delegate: writer)
        try stream.addStreamOutput(writer, type: .screen, sampleHandlerQueue: writer.queue)
        if sources.appAudio {
            try stream.addStreamOutput(writer, type: .audio, sampleHandlerQueue: writer.queue)
            if sources.mic, #available(macOS 26.0, *),
               let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48_000, channels: 2, interleaved: false) {
                let transcript = FeedbackTranscript(
                    sessionID: id,
                    file: folder.appendingPathComponent("app-transcript.jsonl"),
                    channel: "app",
                    initialLineID: appLineID,
                    speakerResolver: { _, _ in (speaker: "computer", label: "Computer", matchStatus: "manual") },
                    onLine: { _ in }
                )
                transcript.beginAppAudio(writer: writer, format: format)
                self.appTranscript = transcript
            }
        }
        do { try await stream.startCapture() }
        catch {
            throw FeedbackFailure("Could not record the window. \(error.localizedDescription)")
        }
        self.stream = stream
    }

    private func startMicrophone(deviceUID: String?, timeOffset: TimeInterval = 0, onLine: @escaping ([String: Any]) -> Void) throws {
        let engine = AVAudioEngine()
        let failure = FeedbackFailure("Could not record from the microphone. Check your input device and try again.")
        if let deviceUID, let device = FeedbackStorage.deviceID(forUID: deviceUID), let unit = engine.inputNode.audioUnit {
            var device = device
            AudioUnitSetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0,
                                 &device, UInt32(MemoryLayout<AudioDeviceID>.size))
        }
        let format = engine.inputNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0,
              let tap = FeedbackMicTap(input: format, writer: writer) else { throw failure }
        engine.inputNode.installTap(onBus: 0, bufferSize: 4096, format: format, block: FeedbackMicTap.block(for: tap))
        engine.prepare()
        do { try engine.start() } catch {
            engine.inputNode.removeTap(onBus: 0)
            throw failure
        }
        self.engine = engine
        micTap = tap
        // A change of audio device (unplugging the mic, AirPods connecting)
        // stops the engine. The window or call keeps recording, and the page
        // is told the microphone stopped rather than showing a transcript gone quiet.
        let sessionID = id
        configurationObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.stopMicrophone()
                onLine(["type": "notice", "sessionId": sessionID,
                        "message": "The microphone changed, so Orc stopped recording your voice. The rest of the recording continues."])
            }
        }
        if #available(macOS 26.0, *) {
            let transcript = FeedbackTranscript(
                sessionID: id,
                file: folder.appendingPathComponent("transcript.jsonl"),
                channel: "mic",
                timeOffset: timeOffset,
                initialLineID: micLineID,
                speakerResolver: nil,
                onLine: onLine
            )
            transcript.begin(tap: tap, format: format)
            self.micTranscript = transcript
        }
    }

    private func stopMicrophone() {
        if let configurationObserver {
            NotificationCenter.default.removeObserver(configurationObserver)
            self.configurationObserver = nil
        }
        guard let engine else { return }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        self.engine = nil
    }

    func finish(reason: String) async {
        let stop = pausedAt ?? Date()
        if let stream {
            try? await stream.stopCapture()
            self.stream = nil
        }
        if #available(macOS 14.2, *), let tap = callTapObj as? FeedbackCallTap {
            tap.stop()
            callTapObj = nil
        }
        stopMicrophone()
        if #available(macOS 26.0, *) {
            if let ct = callTranscript as? FeedbackTranscript {
                await ct.finish()
            }
            await finishAppTranscript()
            if let mt = micTranscript as? FeedbackTranscript {
                await mt.finish()
            }
        }
        callTranscript = nil
        micTranscript = nil
        if let matcher = speakerMatcher {
            FeedbackStorage.writeEmbeddings(matcher.embeddingsDictionary(), to: folder)
        }
        await writer.finish()
        let ended = Date()
        if let pausedSince = pausedAt {
            pausedSeconds += max(0, ended.timeIntervalSince(pausedSince))
            pausedAt = nil
        }
        if let rapidsDialogue {
            await Task.detached { [folder] in rapidsDialogue.save(to: folder, through: stop) }.value
        }
        info["state"] = "saved"
        info["pausedAt"] = NSNull()
        info["pauseReason"] = NSNull()
        info["pausedSeconds"] = pausedSeconds
        info["elapsedSeconds"] = max(0, ended.timeIntervalSince(startedAtDate) - pausedSeconds)
        info["endedAt"] = FeedbackStorage.timestamp(ended)
        info["stopReason"] = reason
        info["bytes"] = FeedbackStorage.fileSize(mediaURL)
        FeedbackStorage.writeSession(info, to: folder)
        FeedbackStorage.cleanupTempFiles(in: folder)
    }

    func finishBeforeQuitting() {
        rapidsDialogue?.save(to: folder, through: pausedAt ?? Date())
        stream?.stopCapture(completionHandler: nil)
        stream = nil
        if #available(macOS 14.2, *), let tap = callTapObj as? FeedbackCallTap {
            tap.stop()
            callTapObj = nil
        }
        stopMicrophone()
        if writer.finishNow(timeout: 3) {
            let ended = Date()
            if let pausedSince = pausedAt {
                pausedSeconds += max(0, ended.timeIntervalSince(pausedSince))
                pausedAt = nil
            }
            info["state"] = "saved"
            info["pausedAt"] = NSNull()
            info["pauseReason"] = NSNull()
            info["pausedSeconds"] = pausedSeconds
            info["elapsedSeconds"] = max(0, ended.timeIntervalSince(startedAtDate) - pausedSeconds)
            info["endedAt"] = FeedbackStorage.timestamp(ended)
            info["stopReason"] = "stopped"
            info["bytes"] = FeedbackStorage.fileSize(mediaURL)
            FeedbackStorage.writeSession(info, to: folder)
            FeedbackStorage.cleanupTempFiles(in: folder)
        }
    }
}

// MARK: - Movie writer

// Everything appended runs on `queue`: the stream's samples (or Core Audio call
// tap samples) arrive there, and microphone buffers are sent there from the
// audio thread.
@available(macOS 13.0, *)
final class FeedbackWriter: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    let queue = DispatchQueue(label: "orc.feedback.writer")
    let url: URL
    private let writer: AVAssetWriter
    private let video: AVAssetWriterInput?
    private let appAudio: AVAssetWriterInput?
    private let mic: AVAssetWriterInput?
    // Host time when recording began: time 0 of the movie and the transcript.
    let origin: CMTime
    private var sessionStarted = false
    private var finished = false
    private var paused = false
    private var pauseStart: CMTime?
    private var pausedDuration: CMTime = .zero
    private var lastPTS: [ObjectIdentifier: CMTime] = [:]
    private var reportedFailure = false
    private var lateMicEnabled = false
    private let transcriberLock = NSLock()
    private var appAudioTranscriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?
    private var appAudioTranscriberFed = false
    var onFailure: ((String) -> Void)?

    init(url: URL, fileType: AVFileType = .mov, video size: CGSize?, appAudio captureAppAudio: Bool, mic captureMic: Bool) throws {
        self.url = url
        writer = try AVAssetWriter(outputURL: url, fileType: fileType)
        // Fragments keep a recording cut short by a crash playable.
        writer.movieFragmentInterval = CMTime(seconds: 10, preferredTimescale: 600)
        if let size {
            let bitrate = min(8_000_000, max(1_500_000, Int(size.width * size.height * 3)))
            let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
                AVVideoCodecKey: AVVideoCodecType.h264,
                AVVideoWidthKey: Int(size.width),
                AVVideoHeightKey: Int(size.height),
                AVVideoCompressionPropertiesKey: [
                    AVVideoAverageBitRateKey: bitrate,
                    AVVideoExpectedSourceFrameRateKey: 30,
                    AVVideoMaxKeyFrameIntervalKey: 60,
                    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                ],
            ])
            input.expectsMediaDataInRealTime = true
            video = input
        } else {
            video = nil
        }
        appAudio = captureAppAudio ? Self.audioInput(channels: 2, sampleRate: 48_000) : nil
        mic = captureMic ? Self.audioInput(channels: 1, sampleRate: FeedbackMicTap.sampleRate) : nil
        for input in [video, appAudio, mic].compactMap({ $0 }) where writer.canAdd(input) {
            writer.add(input)
        }
        guard writer.startWriting() else {
            throw writer.error ?? FeedbackFailure("The movie writer did not start.")
        }
        origin = CMClockGetTime(CMClockGetHostTimeClock())
        super.init()
    }

    func enableLateMicIfSupported() {
        queue.async { self.lateMicEnabled = true }
    }

    func pause(at hostTime: CMTime) {
        queue.async {
            guard !self.paused, !self.finished else { return }
            self.paused = true
            self.pauseStart = hostTime
        }
    }

    func resume(at hostTime: CMTime) {
        queue.async {
            guard self.paused, !self.finished else { return }
            if let pauseStart = self.pauseStart, CMTimeCompare(hostTime, pauseStart) > 0 {
                let delta = CMTimeSubtract(hostTime, pauseStart)
                self.pausedDuration = CMTimeAdd(self.pausedDuration, delta)
            }
            self.pauseStart = nil
            self.paused = false
        }
    }

    private func shift(_ sample: CMSampleBuffer, by offset: CMTime) -> CMSampleBuffer? {
        if CMTimeCompare(offset, .zero) == 0 { return sample }
        var count: CMItemCount = 0
        guard CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count) == noErr,
              count > 0 else { return nil }
        var timings = [CMSampleTimingInfo](
            repeating: CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: .invalid, decodeTimeStamp: .invalid),
            count: Int(count)
        )
        let status = CMSampleBufferGetSampleTimingInfoArray(
            sample, entryCount: count, arrayToFill: &timings, entriesNeededOut: &count
        )
        guard status == noErr else { return nil }
        for idx in 0..<timings.count {
            if timings[idx].presentationTimeStamp.isValid {
                timings[idx].presentationTimeStamp = CMTimeSubtract(timings[idx].presentationTimeStamp, offset)
            }
            if timings[idx].decodeTimeStamp.isValid {
                timings[idx].decodeTimeStamp = CMTimeSubtract(timings[idx].decodeTimeStamp, offset)
            }
        }
        var shifted: CMSampleBuffer?
        let copyStatus = CMSampleBufferCreateCopyWithNewTiming(
            allocator: kCFAllocatorDefault,
            sampleBuffer: sample,
            sampleTimingEntryCount: count,
            sampleTimingArray: &timings,
            sampleBufferOut: &shifted
        )
        return copyStatus == noErr ? shifted : nil
    }

    func setAppAudioTranscriber(_ transcriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?) {
        transcriberLock.lock()
        appAudioTranscriber = transcriber
        appAudioTranscriberFed = false
        transcriberLock.unlock()
    }

    static func pcmBuffer(from sample: CMSampleBuffer) -> AVAudioPCMBuffer? {
        guard let desc = CMSampleBufferGetFormatDescription(sample),
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(desc),
              let format = AVAudioFormat(streamDescription: asbd) else { return nil }
        let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
        guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
        buffer.frameLength = frames
        let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(
            sample, at: 0, frameCount: Int32(frames), into: buffer.mutableAudioBufferList
        )
        return status == noErr ? buffer : nil
    }

    private static func audioInput(channels: Int, sampleRate: Double) -> AVAssetWriterInput {
        let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVNumberOfChannelsKey: channels,
            AVSampleRateKey: sampleRate,
            AVEncoderBitRateKey: channels == 1 ? 96_000 : 128_000,
        ])
        input.expectsMediaDataInRealTime = true
        return input
    }

    // On `queue`.
    private func append(_ sample: CMSampleBuffer, to input: AVAssetWriterInput?) {
        guard let input, !finished, !paused, writer.status == .writing else { return }
        guard let adjusted = shift(sample, by: pausedDuration) else { return }
        let time = CMSampleBufferGetPresentationTimeStamp(adjusted)
        guard time.isValid, CMTimeCompare(time, origin) >= 0 else { return }
        let key = ObjectIdentifier(input)
        if let previous = lastPTS[key], CMTimeCompare(time, previous) <= 0 { return }
        if !sessionStarted {
            writer.startSession(atSourceTime: origin)
            sessionStarted = true
        }
        guard input.isReadyForMoreMediaData else { return }
        if input.append(adjusted) {
            lastPTS[key] = time
        } else if writer.status == .failed, !reportedFailure {
            reportedFailure = true
            onFailure?("Recording stopped: \(writer.error?.localizedDescription ?? "the movie could not be written").")
        }
    }

    func appendMicrophone(_ sample: CMSampleBuffer) {
        queue.async {
            if let mic = self.mic {
                self.append(sample, to: mic)
            } else if self.lateMicEnabled, let appAudio = self.appAudio {
                // If the call started with mic off and resumed mic-only after cutoff,
                // keep the voice track by routing mic samples into the existing audio input.
                self.append(sample, to: appAudio)
            }
        }
    }

    func appendAppAudio(_ sample: CMSampleBuffer) {
        queue.async { self.append(sample, to: self.appAudio) }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard sample.isValid else { return }
        switch type {
        case .screen:
            guard video != nil,
                  let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
                    as? [[SCStreamFrameInfo: Any]],
                  let raw = attachments.first?[.status] as? Int,
                  SCFrameStatus(rawValue: raw) == .complete else { return }
            append(sample, to: video)
        case .audio:
            guard !paused, !finished else { return }
            append(sample, to: appAudio)
            transcriberLock.lock()
            let activeTranscriber = appAudioTranscriber
            let start: CMTime? = (activeTranscriber != nil && !appAudioTranscriberFed)
                ? CMTimeSubtract(CMSampleBufferGetPresentationTimeStamp(sample), CMTimeAdd(origin, pausedDuration)) : nil
            if activeTranscriber != nil { appAudioTranscriberFed = true }
            transcriberLock.unlock()
            if let activeTranscriber, let buffer = Self.pcmBuffer(from: sample) {
                activeTranscriber(buffer, start)
            }
        default:
            break
        }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        queue.async {
            guard !self.finished, !self.reportedFailure else { return }
            self.reportedFailure = true
            self.onFailure?("Recording stopped: \(error.localizedDescription)")
        }
    }

    // Closes the movie; a recording that captured nothing leaves no file.
    func finish() async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            queue.async { self.close { done.resume() } }
        }
    }

    func finishNow(timeout: TimeInterval) -> Bool {
        let semaphore = DispatchSemaphore(value: 0)
        queue.async { self.close { semaphore.signal() } }
        return semaphore.wait(timeout: .now() + timeout) == .success
    }

    // On `queue`.
    private func close(_ done: @escaping () -> Void) {
        guard !finished else { return done() }
        finished = true
        guard sessionStarted else {
            writer.cancelWriting()
            try? FileManager.default.removeItem(at: url)
            return done()
        }
        // A writer that failed part way keeps the fragments it wrote, which
        // still play: the session is saved with stopReason "error".
        guard writer.status == .writing else { return done() }
        for input in [video, appAudio, mic].compactMap({ $0 }) { input.markAsFinished() }
        writer.finishWriting { done() }
    }
}

// MARK: - Microphone

// Receives the input node's buffers on the audio thread: a mono copy goes to
// the movie and the original to the transcriber when one is listening.
final class FeedbackMicTap: @unchecked Sendable {
    static let sampleRate: Double = 48_000

    private let converter: AVAudioConverter
    private let output: AVAudioFormat
    private let lock = NSLock()
    private var transcriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?
    private var transcriberFed = false
    private let appendSample: (CMSampleBuffer) -> Void
    private let origin: CMTime
    // Audio-thread state. The first buffer's host time anchors the track and
    // later buffers follow by sample count, so host-clock jitter never makes
    // two buffers overlap.
    private var firstHostTime: CMTime?
    private var framesWritten: Int64 = 0
    private var framesHeard: Int64 = 0

    @available(macOS 13.0, *)
    convenience init?(input: AVAudioFormat, writer: FeedbackWriter) {
        self.init(input: input, origin: writer.origin) { writer.appendMicrophone($0) }
    }

    private init?(input: AVAudioFormat, origin: CMTime, append: @escaping (CMSampleBuffer) -> Void) {
        guard let output = AVAudioFormat(
            commonFormat: .pcmFormatFloat32, sampleRate: Self.sampleRate, channels: 1, interleaved: false
        ), let converter = AVAudioConverter(from: input, to: output) else { return nil }
        converter.downmix = true
        self.converter = converter
        self.output = output
        self.origin = origin
        appendSample = append
    }

    func setTranscriber(_ transcriber: ((AVAudioPCMBuffer, CMTime?) -> Void)?) {
        lock.lock()
        self.transcriber = transcriber
        transcriberFed = false
        lock.unlock()
    }

    // Built outside any actor, so the block does not inherit main-actor isolation.
    nonisolated static func block(for tap: FeedbackMicTap) -> AVAudioNodeTapBlock {
        return { buffer, when in tap.receive(buffer, at: when) }
    }

    private func receive(_ buffer: AVAudioPCMBuffer, at when: AVAudioTime) {
        if firstHostTime == nil {
            let host = when.isHostTimeValid ? when.hostTime : mach_absolute_time()
            firstHostTime = CMClockMakeHostTimeFromSystemUnits(host)
        }
        guard let first = firstHostTime else { return }
        let heardAt = CMTimeAdd(first, CMTime(value: framesHeard, timescale: CMTimeScale(buffer.format.sampleRate)))
        framesHeard += Int64(buffer.frameLength)
        if let mono = converted(buffer) {
            let writtenAt = CMTimeAdd(first, CMTime(value: framesWritten, timescale: CMTimeScale(Self.sampleRate)))
            framesWritten += Int64(mono.frameLength)
            if let sample = Self.sampleBuffer(mono, at: writtenAt) { appendSample(sample) }
        }
        lock.lock()
        let transcriber = self.transcriber
        // Only the first buffer carries a start time: the analyzer reads the
        // rest as contiguous audio after it.
        let start: CMTime? = transcriberFed ? nil : CMTimeSubtract(heardAt, origin)
        transcriberFed = true
        lock.unlock()
        transcriber?(buffer, start)
    }

    private func converted(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        let ratio = output.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 16
        guard let result = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: capacity) else { return nil }
        var pending: AVAudioPCMBuffer? = buffer
        let status = converter.convert(to: result, error: nil) { _, inputStatus in
            guard let next = pending else {
                inputStatus.pointee = .noDataNow
                return nil
            }
            pending = nil
            inputStatus.pointee = .haveData
            return next
        }
        return status != .error && result.frameLength > 0 ? result : nil
    }

    static func sampleBuffer(_ buffer: AVAudioPCMBuffer?, at time: CMTime) -> CMSampleBuffer? {
        guard let buffer else { return nil }
        var format: CMAudioFormatDescription?
        guard CMAudioFormatDescriptionCreate(
            allocator: kCFAllocatorDefault, asbd: buffer.format.streamDescription, layoutSize: 0, layout: nil,
            magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &format
        ) == noErr, let format else { return nil }
        var timing = CMSampleTimingInfo(
            duration: CMTime(value: 1, timescale: CMTimeScale(buffer.format.sampleRate)),
            presentationTimeStamp: CMTimeConvertScale(time, timescale: CMTimeScale(buffer.format.sampleRate), method: .roundHalfAwayFromZero),
            decodeTimeStamp: .invalid
        )
        var sample: CMSampleBuffer?
        guard CMSampleBufferCreate(
            allocator: kCFAllocatorDefault, dataBuffer: nil, dataReady: false, makeDataReadyCallback: nil, refcon: nil,
            formatDescription: format, sampleCount: CMItemCount(buffer.frameLength), sampleTimingEntryCount: 1,
            sampleTimingArray: &timing, sampleSizeEntryCount: 0, sampleSizeArray: nil, sampleBufferOut: &sample
        ) == noErr, let sample else { return nil }
        guard CMSampleBufferSetDataBufferFromAudioBufferList(
            sample, blockBufferAllocator: kCFAllocatorDefault, blockBufferMemoryAllocator: kCFAllocatorDefault,
            flags: 0, bufferList: buffer.audioBufferList
        ) == noErr else { return nil }
        return sample
    }
}

// MARK: - Live transcript

// Lines grow as the person speaks; a final line is written to transcript.jsonl.
// The transcript starts once the speech model is ready, which can be partway
// through a recording on the first use while the model downloads.
@available(macOS 26.0, *)
@MainActor
final class FeedbackTranscript {
    private let sessionID: String
    private let file: URL
    private let channel: String
    private let timeOffset: TimeInterval
    private let speakerResolver: (@MainActor (Double, Double) -> (speaker: String, label: String, matchStatus: String))?
    private let onLine: ([String: Any]) -> Void
    private var setup: Task<Void, Never>?
    private var results: Task<Void, Error>?
    private var analyzer: SpeechAnalyzer?
    private var input: AsyncStream<AnalyzerInput>.Continuation?
    private weak var micTap: FeedbackMicTap?
    private weak var writerRef: AnyObject?
    private var callTapRef: AnyObject?
    private(set) var nextLineID: Int
    private var finished = false

    init(
        sessionID: String,
        file: URL,
        channel: String = "mic",
        timeOffset: TimeInterval = 0,
        initialLineID: Int = 1,
        speakerResolver: (@MainActor (Double, Double) -> (speaker: String, label: String, matchStatus: String))? = nil,
        onLine: @escaping ([String: Any]) -> Void
    ) {
        self.sessionID = sessionID
        self.file = file
        self.channel = channel
        self.timeOffset = max(0, timeOffset)
        self.nextLineID = max(1, initialLineID)
        self.speakerResolver = speakerResolver
        self.onLine = onLine
    }

    func begin(tap: FeedbackMicTap, format: AVAudioFormat) {
        self.micTap = tap
        startAnalyzer(format: format) { feeder in tap.setTranscriber(feeder) }
    }

    func beginCallTap(tap: FeedbackCallTap, format: AVAudioFormat) {
        self.callTapRef = tap
        startAnalyzer(format: format) { feeder in tap.setTranscriber(feeder) }
    }

    func beginAppAudio(writer: FeedbackWriter, format: AVAudioFormat) {
        self.writerRef = writer
        startAnalyzer(format: format) { feeder in writer.setAppAudioTranscriber(feeder) }
    }

    private func startAnalyzer(
        format: AVAudioFormat,
        attach: @escaping (@escaping (AVAudioPCMBuffer, CMTime?) -> Void) -> Void
    ) {
        setup = Task {
            do {
                let speech = try await SpeechPipeline.prepare(
                    localeID: Locale.current.identifier, preset: .progressiveTranscription
                )
                try Task.checkCancellation()
                guard !finished, let converter = SpeechPipeline.converter(from: format, to: speech.format) else { return }
                let (audio, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
                let analyzer = SpeechAnalyzer(modules: [speech.transcriber])
                let transcriber = speech.transcriber
                let results = Task {
                    for try await result in transcriber.results { self.receive(result) }
                }
                try await analyzer.start(inputSequence: audio)
                // Stopped while the analyzer started: nothing was fed to it.
                guard !finished else {
                    results.cancel()
                    await analyzer.cancelAndFinishNow()
                    return
                }
                self.analyzer = analyzer
                self.input = input
                self.results = results
                attach(Self.feed(input, as: speech.format, converting: converter, zeroAnchor: timeOffset > 0))
            } catch {
                // No transcript for this recording; the recording is unaffected.
            }
        }
    }

    private nonisolated static func feed(
        _ input: AsyncStream<AnalyzerInput>.Continuation, as format: AVAudioFormat, converting converter: AVAudioConverter?, zeroAnchor: Bool
    ) -> (AVAudioPCMBuffer, CMTime?) -> Void {
        return { buffer, start in
            SpeechPipeline.yield(buffer, to: input, as: format, converting: converter, startingAt: zeroAnchor ? nil : start)
        }
    }

    private func receive(_ result: SpeechTranscriber.Result) {
        let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
        func seconds(_ time: CMTime) -> Double {
            let value = time.seconds
            let base = value.isFinite ? max(0, value) : 0
            return ((base + timeOffset) * 100).rounded() / 100
        }
        let start = seconds(result.range.start)
        let end = seconds(result.range.end)
        let attributed = speakerResolver?(start, end)
            ?? (speaker: "you", label: "You", matchStatus: "manual")
        let rowID = "\(channel)-\(nextLineID)"
        if result.isFinal {
            guard !text.isEmpty else { return }
            nextLineID += 1
            write([
                "id": rowID,
                "start": start,
                "end": end,
                "text": text,
                "speaker": attributed.speaker,
                "speakerLabel": attributed.label,
                "matchStatus": attributed.matchStatus,
                "channel": channel,
            ])
            onLine([
                "type": "line",
                "sessionId": sessionID,
                "id": rowID,
                "start": start,
                "end": end,
                "text": text,
                "speaker": attributed.speaker,
                "speakerLabel": attributed.label,
                "matchStatus": attributed.matchStatus,
                "channel": channel,
                "final": true,
            ])
        } else if !text.isEmpty {
            onLine([
                "type": "line",
                "sessionId": sessionID,
                "id": rowID,
                "start": start,
                "end": end,
                "text": text,
                "speaker": attributed.speaker,
                "speakerLabel": attributed.label,
                "matchStatus": attributed.matchStatus,
                "channel": channel,
                "final": false,
            ])
        }
    }

    private func write(_ line: [String: Any]) {
        guard var data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys]) else { return }
        data.append(0x0A)
        if !FileManager.default.fileExists(atPath: file.path) {
            FileManager.default.createFile(atPath: file.path, contents: nil)
        }
        guard let handle = try? FileHandle(forWritingTo: file) else { return }
        defer { try? handle.close() }
        _ = try? handle.seekToEnd()
        try? handle.write(contentsOf: data)
    }

    // Never waits for setup: a first-use model download can take minutes.
    func finish() async {
        finished = true
        micTap?.setTranscriber(nil)
        if let writer = writerRef as? FeedbackWriter {
            writer.setAppAudioTranscriber(nil)
        }
        writerRef = nil
        if let tap = callTapRef as? FeedbackCallTap {
            tap.setTranscriber(nil)
        }
        setup?.cancel()
        setup = nil
        input?.finish()
        input = nil
        if let analyzer {
            do {
                try await analyzer.finalizeAndFinishThroughEndOfInput()
                try await results?.value
            } catch {
                await analyzer.cancelAndFinishNow()
            }
        }
        results?.cancel()
        results = nil
        analyzer = nil
    }
}

// MARK: - Badge panel

// The badge and live transcript float over the recorded app without taking
// focus from it. The page is the plugin's badge.html from Orc's server.
private final class FeedbackPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

@MainActor
final class FeedbackBadgePanel: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    private let panel: FeedbackPanel
    private let webView: FeedbackBadgeWebView
    private let receive: ([String: Any]) -> Void
    private let onLoad: () -> Void
    private var loaded = false
    var transcriptOpen = false

    private static var badgeURL: URL {
        URL(string: FeedbackRecorder.badgePath, relativeTo: baseURL)?.absoluteURL ?? baseURL
    }

    init(receive: @escaping ([String: Any]) -> Void, loaded onLoad: @escaping () -> Void) {
        self.receive = receive
        self.onLoad = onLoad
        let frame = NSRect(x: 0, y: 0, width: 220, height: 52)
        panel = FeedbackPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovableByWindowBackground = true
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.isReleasedWhenClosed = false

        let config = WKWebViewConfiguration.keyboardReachable()
        config.applicationNameForUserAgent = "OrcApp"
        webView = FeedbackBadgeWebView(frame: frame, configuration: config)
        super.init()
        config.userContentController.add(FeedbackMessageProxy(self), name: FeedbackRecorder.messageName)
        webView.setValue(false, forKey: "drawsBackground")
        webView.navigationDelegate = self
        webView.wantsLayer = true
        webView.layer?.cornerRadius = 14
        webView.layer?.masksToBounds = true
        webView.autoresizingMask = [.width, .height]
        panel.contentView = webView
    }

    func show(on screen: NSScreen?) {
        if !loaded || webView.url == nil {
            loaded = true
            webView.load(URLRequest(url: Self.badgeURL))
        }
        if !panel.isVisible {
            let area = (screen ?? NSScreen.main)?.visibleFrame ?? .zero
            let size = panel.frame.size
            panel.setFrameOrigin(NSPoint(x: area.midX - size.width / 2, y: area.minY + 24))
        }
        panel.orderFrontRegardless()
    }

    func hide() {
        transcriptOpen = false
        panel.orderOut(nil)
    }

    // Keeps the bottom edge and the horizontal centre, inside the screen.
    func resize(to size: NSSize) {
        let width = min(max(size.width.rounded(), 60), 960)
        let height = min(max(size.height.rounded(), 28), 760)
        let old = panel.frame
        var frame = NSRect(x: old.midX - width / 2, y: old.minY, width: width, height: height)
        if let area = (panel.screen ?? NSScreen.main)?.visibleFrame {
            frame.origin.x = min(max(frame.minX, area.minX), area.maxX - width)
            frame.origin.y = min(max(frame.minY, area.minY), area.maxY - height)
        }
        panel.setFrame(frame, display: true)
    }

    func send(_ payload: [String: Any]) {
        guard let url = webView.url, Self.isBadge(url),
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('\(FeedbackRecorder.eventName)', {detail: \(json)}))",
            completionHandler: nil
        )
    }

    private static func isBadge(_ url: URL) -> Bool {
        url.scheme == baseURL.scheme && url.host == baseURL.host && url.port == port
            && url.path == FeedbackRecorder.badgePath
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, message.webView === webView,
              origin.protocol == baseURL.scheme, origin.host == baseURL.host, origin.port == port,
              message.frameInfo.request.url?.path == FeedbackRecorder.badgePath,
              let body = message.body as? [String: Any] else { return }
        receive(body)
    }

    // The badge never navigates away; a link opens in the browser.
    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if Self.isBadge(url) || action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        if url.scheme == "http" || url.scheme == "https" { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    // The recording state went out before the page existed.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url, Self.isBadge(url) { onLoad() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loaded = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loaded = false
    }
}

// WKUserContentController keeps its handlers; this keeps the panel out of a cycle.
private final class FeedbackMessageProxy: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

// Dragging anywhere on the badge moves the panel; a click still reaches the page.
final class FeedbackBadgeWebView: WKWebView {
    private var dragStart: NSPoint?
    private var panelStart: NSPoint?
    private var moving = false

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        dragStart = NSEvent.mouseLocation
        panelStart = window?.frame.origin
        moving = false
        super.mouseDown(with: event)
    }

    override func mouseDragged(with event: NSEvent) {
        guard let dragStart, let panelStart, let window else { return super.mouseDragged(with: event) }
        let now = NSEvent.mouseLocation
        let dx = now.x - dragStart.x
        let dy = now.y - dragStart.y
        if !moving, hypot(dx, dy) < 4 { return super.mouseDragged(with: event) }
        // The press still ends with a click on whatever it started on, such
        // as Stop; the page drops that one click (badge.js).
        if !moving { evaluateJavaScript("window.orcFeedbackDragged && window.orcFeedbackDragged()", completionHandler: nil) }
        moving = true
        window.setFrameOrigin(NSPoint(x: panelStart.x + dx, y: panelStart.y + dy))
    }

    override func mouseUp(with event: NSEvent) {
        let dragged = moving
        dragStart = nil
        panelStart = nil
        moving = false
        super.mouseUp(with: event)
        if dragged { evaluateJavaScript("window.orcFeedbackDragEnded && window.orcFeedbackDragEnded()", completionHandler: nil) }
    }
}

// MARK: - Offline app-audio track transcription CLI

enum FeedbackFileTranscriber {
    static func runCLI(args: [String]) -> Int32 {
        guard args.count >= 2 else {
            fputs("usage: --transcribe-audio <media-path> <output-jsonl> [audio-track-index]\n", stderr)
            return 2
        }
        guard #available(macOS 26.0, *) else {
            fputs("Apple Speech file transcription requires macOS 26 or later.\n", stderr)
            return 3
        }
        let mediaURL = URL(fileURLWithPath: args[0])
        let outputURL = URL(fileURLWithPath: args[1])
        let trackIndex = args.count >= 3 ? (Int(args[2]) ?? 0) : 0
        var finished = false
        var exitCode: Int32 = 1
        Task { @MainActor in
            do {
                try await transcribeTrack(mediaURL: mediaURL, outputURL: outputURL, trackIndex: trackIndex)
                exitCode = 0
            } catch {
                fputs("\(error.localizedDescription)\n", stderr)
                exitCode = 1
            }
            finished = true
        }
        while !finished {
            RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.05))
        }
        return exitCode
    }

    @available(macOS 26.0, *)
    @MainActor
    private static func transcribeTrack(mediaURL: URL, outputURL: URL, trackIndex: Int) async throws {
        let asset = AVURLAsset(url: mediaURL)
        let audioTracks = try await asset.loadTracks(withMediaType: .audio)
        guard trackIndex >= 0, trackIndex < audioTracks.count else {
            throw FeedbackFailure("Audio track \(trackIndex) is not available.")
        }
        let track = audioTracks[trackIndex]
        let reader = try AVAssetReader(asset: asset)
        let outputSettings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
            AVSampleRateKey: 48_000,
            AVNumberOfChannelsKey: 2,
        ]
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: outputSettings)
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else {
            throw FeedbackFailure("Could not read the app audio track.")
        }
        reader.add(output)
        guard let sourceFormat = AVAudioFormat(
            commonFormat: .pcmFormatFloat32, sampleRate: 48_000, channels: 2, interleaved: true
        ) else {
            throw FeedbackFailure("Could not configure audio reader format.")
        }
        let speech = try await SpeechPipeline.prepare(
            localeID: Locale.current.identifier, preset: .progressiveTranscription
        )
        guard let converter = SpeechPipeline.converter(from: sourceFormat, to: speech.format) else {
            throw FeedbackFailure("Could not convert app audio for speech recognition.")
        }
        let (audio, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        let analyzer = SpeechAnalyzer(modules: [speech.transcriber])
        let transcriber = speech.transcriber
        var lines: [[String: Any]] = []
        var lineID = 1
        let results = Task {
            for try await result in transcriber.results {
                guard result.isFinal else { continue }
                let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                guard !text.isEmpty else { continue }
                func seconds(_ time: CMTime) -> Double {
                    let value = time.seconds
                    return value.isFinite ? (max(0, value) * 100).rounded() / 100 : 0
                }
                lines.append([
                    "id": "app-\(lineID)",
                    "start": seconds(result.range.start),
                    "end": seconds(result.range.end),
                    "text": text,
                    "speaker": "computer",
                    "speakerLabel": "Computer",
                    "matchStatus": "manual",
                    "channel": "app",
                ])
                lineID += 1
            }
        }
        guard reader.startReading() else {
            results.cancel()
            throw reader.error ?? FeedbackFailure("Could not start reading the app audio track.")
        }
        try await analyzer.start(inputSequence: audio)
        var fedFirst = false
        while let sample = output.copyNextSampleBuffer() {
            if let buffer = FeedbackWriter.pcmBuffer(from: sample) {
                let start: CMTime? = fedFirst ? nil : CMSampleBufferGetPresentationTimeStamp(sample)
                fedFirst = true
                SpeechPipeline.yield(buffer, to: input, as: speech.format, converting: converter, startingAt: start)
            }
        }
        input.finish()
        if fedFirst {
            do {
                try await analyzer.finalizeAndFinishThroughEndOfInput()
                try await results.value
            } catch {
                await analyzer.cancelAndFinishNow()
                results.cancel()
                throw error
            }
        } else {
            await analyzer.cancelAndFinishNow()
            results.cancel()
        }
        if reader.status == .failed {
            throw reader.error ?? FeedbackFailure("Reading the app audio track failed.")
        }
        var payload = Data()
        for line in lines {
            var encoded = try JSONSerialization.data(withJSONObject: line, options: [.sortedKeys])
            encoded.append(0x0A)
            payload.append(encoded)
        }
        try payload.write(to: outputURL, options: .atomic)
    }
}
