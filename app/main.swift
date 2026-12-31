import AppKit
import AVFoundation
import CryptoKit
import ServiceManagement
import Speech
import WebKit

@MainActor
protocol DesktopMicrophoneHandling: AnyObject {
    func receive(_ body: [String: Any])
    func cancel()
    func shutdown()
}

// The on-device speech setup that dictation and feedback recordings share:
// the transcriber, its model and the audio format it takes.
@available(macOS 26.0, *)
struct SpeechPipeline {
    enum Failure: Error { case unavailable, unsupportedLocale, downloadFailed }

    let transcriber: SpeechTranscriber
    let format: AVAudioFormat

    // Runs `authorize` once the language is known to be supported, and calls
    // `downloading` before a missing speech model is fetched.
    @MainActor
    static func prepare(
        localeID: String, preset: SpeechTranscriber.Preset,
        authorize: @MainActor () async throws -> Void = {}, downloading: @MainActor () -> Void = {}
    ) async throws -> SpeechPipeline {
        guard SpeechTranscriber.isAvailable else { throw Failure.unavailable }
        guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: localeID)) else {
            throw Failure.unsupportedLocale
        }
        try Task.checkCancellation()
        try await authorize()
        try Task.checkCancellation()
        let transcriber = SpeechTranscriber(locale: locale, preset: preset)
        if let installation = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try Task.checkCancellation()
            downloading()
            do { try await installation.downloadAndInstall() }
            catch { throw Failure.downloadFailed }
        }
        try Task.checkCancellation()
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            throw Failure.unsupportedLocale
        }
        return SpeechPipeline(transcriber: transcriber, format: format)
    }

    // nil inside when no conversion is needed; nil outside when none is possible.
    static func converter(from source: AVAudioFormat, to target: AVAudioFormat) -> AVAudioConverter?? {
        if source == target { return .some(nil) }
        guard let converter = AVAudioConverter(from: source, to: target) else { return nil }
        return .some(converter)
    }

    // The tap runs on the audio thread, so its block must not inherit main-actor isolation.
    nonisolated static func deliver(
        to input: AsyncStream<AnalyzerInput>.Continuation, as format: AVAudioFormat, converting converter: AVAudioConverter?
    ) -> AVAudioNodeTapBlock {
        return { buffer, _ in yield(buffer, to: input, as: format, converting: converter) }
    }

    // Converts one microphone buffer to the analyzer's format and hands it on.
    nonisolated static func yield(
        _ buffer: AVAudioPCMBuffer, to input: AsyncStream<AnalyzerInput>.Continuation, as format: AVAudioFormat,
        converting converter: AVAudioConverter?, startingAt start: CMTime? = nil
    ) {
        guard let converter else {
            input.yield(AnalyzerInput(buffer: buffer, bufferStartTime: start))
            return
        }
        let ratio = format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up))
        guard capacity > 0, let converted = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return }
        nonisolated(unsafe) var pending: AVAudioPCMBuffer? = buffer
        let status = converter.convert(to: converted, error: nil) { _, inputStatus in
            guard let next = pending else {
                // Not end of stream: the converter keeps resampler state for the next buffer.
                inputStatus.pointee = .noDataNow
                return nil
            }
            pending = nil
            inputStatus.pointee = .haveData
            return next
        }
        if status != .error, converted.frameLength > 0 {
            input.yield(AnalyzerInput(buffer: converted, bufferStartTime: start))
        }
    }
}

struct DictationTranscript {
    private var segments: [(range: CMTimeRange, text: String)] = []

    // Speech can start another sentence before it finalizes the previous one.
    // Both provisional and final results revise only the audio they cover.
    mutating func update(range: CMTimeRange, text: String) {
        segments.removeAll {
            $0.range.start == range.start || !$0.range.intersection(range).isEmpty
        }
        let index = segments.firstIndex { $0.range.start > range.start } ?? segments.endIndex
        segments.insert((range, text), at: index)
    }

    var text: String {
        segments.map(\.text).joined().trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

@available(macOS 26.0, *)
@MainActor
final class DesktopDictation: DesktopMicrophoneHandling {
    private final class Session {
        let id: String
        var engine: AVAudioEngine?
        var input: AsyncStream<AnalyzerInput>.Continuation?
        var analyzer: SpeechAnalyzer?
        var results: Task<Void, Error>?
        var task: Task<Void, Never>?
        var limit: Task<Void, Never>?
        var interruption: NSObjectProtocol?
        var transcript = DictationTranscript()
        var stopping = false
        var cancelled = false

        init(id: String) { self.id = id }

        var text: String { transcript.text }
    }

    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    private static let maximumRecording: Duration = .seconds(300)

    private var session: Session?
    private let onEvent: ([String: Any]) -> Void

    init(onEvent: @escaping ([String: Any]) -> Void) { self.onEvent = onEvent }

    func receive(_ body: [String: Any]) {
        guard let id = body["id"] as? String, UUID(uuidString: id) != nil else { return }
        switch body["action"] as? String {
        case "start": start(id: id, localeID: body["locale"] as? String ?? Locale.current.identifier)
        case "stop":
            guard let current = session, current.id == id, current.engine != nil else { return }
            finish(current)
        case "cancel":
            if session?.id == id { cancel() }
        default: break
        }
    }

    private func emit(_ current: Session, state: String, text: String? = nil, message: String? = nil) {
        guard session === current, !current.cancelled else { return }
        var payload: [String: Any] = ["id": current.id, "state": state]
        if let text { payload["text"] = text }
        if let message { payload["message"] = message }
        onEvent(payload)
    }

    private func start(id: String, localeID: String) {
        cancel()
        let current = Session(id: id)
        session = current
        emit(current, state: "preparing")
        current.task = Task {
            do {
                // Keep the live draft, but let Speech use its full context for dictated instructions.
                let live = SpeechTranscriber.Preset.progressiveTranscription
                let preset = SpeechTranscriber.Preset(
                    transcriptionOptions: live.transcriptionOptions,
                    reportingOptions: live.reportingOptions.subtracting([.fastResults]),
                    attributeOptions: live.attributeOptions
                )
                let speech: SpeechPipeline
                do {
                    speech = try await SpeechPipeline.prepare(
                        localeID: localeID, preset: preset,
                        authorize: {
                            guard await AVCaptureDevice.requestAccess(for: .audio) else {
                                throw Failure("Allow Orc to use the microphone in System Settings > Privacy & Security > Microphone.")
                            }
                        },
                        downloading: { emit(current, state: "downloading") }
                    )
                } catch let failure as SpeechPipeline.Failure {
                    throw Failure(Self.message(for: failure, localeID: localeID))
                }
                let transcriber = speech.transcriber
                let analyzerFormat = speech.format
                try Task.checkCancellation()
                let engine = AVAudioEngine()
                let microphoneFormat = engine.inputNode.outputFormat(forBus: 0)
                guard microphoneFormat.sampleRate > 0, microphoneFormat.channelCount > 0,
                      let converter = SpeechPipeline.converter(from: microphoneFormat, to: analyzerFormat) else {
                    throw Failure("Could not record from the microphone. Check your input device and try again.")
                }
                let (audio, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
                let analyzer = SpeechAnalyzer(modules: [transcriber])
                current.engine = engine
                current.input = input
                current.analyzer = analyzer
                current.results = Task {
                    for try await result in transcriber.results {
                        current.transcript.update(range: result.range, text: String(result.text.characters))
                        if !current.stopping { emit(current, state: "partial", text: current.text) }
                    }
                }
                try await analyzer.start(inputSequence: audio)
                try Task.checkCancellation()
                engine.inputNode.installTap(onBus: 0, bufferSize: 4096, format: microphoneFormat,
                                            block: SpeechPipeline.deliver(to: input, as: analyzerFormat, converting: converter))
                current.interruption = NotificationCenter.default.addObserver(
                    forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
                ) { [weak self] _ in
                    MainActor.assumeIsolated {
                        guard let self, let current = self.session, current.id == id else { return }
                        self.finish(current)
                    }
                }
                engine.prepare()
                do { try engine.start() }
                catch { throw Failure("Could not record from the microphone. Check your input device and try again.") }
                current.task = nil
                current.limit = Task { [weak self] in
                    try? await Task.sleep(for: Self.maximumRecording)
                    if !Task.isCancelled { self?.finish(current) }
                }
                emit(current, state: "recording")
            } catch {
                emit(current, state: "error", message: error.localizedDescription)
                if let analyzer = current.analyzer { await analyzer.cancelAndFinishNow() }
                cleanUp(current)
            }
        }
    }

    private static func message(for failure: SpeechPipeline.Failure, localeID: String) -> String {
        switch failure {
        case .unavailable: return "On-device dictation is unavailable on this device."
        case .unsupportedLocale: return "Dictation does not support your current language (\(localeID))."
        case .downloadFailed: return "The speech model could not be downloaded. Check your connection and try again."
        }
    }

    private func stopAudio(_ current: Session) {
        current.limit?.cancel()
        current.limit = nil
        if let interruption = current.interruption {
            NotificationCenter.default.removeObserver(interruption)
            current.interruption = nil
        }
        if let engine = current.engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        current.engine = nil
        current.input?.finish()
        current.input = nil
    }

    private func finish(_ current: Session) {
        guard session === current, !current.stopping, current.engine != nil, let analyzer = current.analyzer else { return }
        current.stopping = true
        stopAudio(current)
        emit(current, state: "transcribing")
        current.task = Task {
            defer { cleanUp(current) }
            do {
                try await analyzer.finalizeAndFinishThroughEndOfInput()
                try await current.results?.value
                try Task.checkCancellation()
                let text = current.text
                if text.isEmpty { throw Failure("No speech detected. Try again.") }
                emit(current, state: "complete", text: text)
            } catch let failure as Failure {
                emit(current, state: "error", message: failure.localizedDescription)
            } catch {
                await analyzer.cancelAndFinishNow()
                emit(current, state: "error", message: "Could not transcribe this recording. \(error.localizedDescription)")
            }
        }
    }

    func cancel() {
        guard let current = session else { return }
        emit(current, state: "cancelled")
        session = nil
        current.cancelled = true
        stopAudio(current)
        current.task?.cancel()
        current.results?.cancel()
        if let analyzer = current.analyzer {
            Task { await analyzer.cancelAndFinishNow() }
        }
        if current.task == nil { cleanUp(current) }
    }

    private func cleanUp(_ current: Session) {
        stopAudio(current)
        current.results?.cancel()
        current.results = nil
        current.task = nil
        current.analyzer = nil
        if session === current { session = nil }
    }

    func shutdown() {
        cancel()
    }
}

// MARK: - Config

let defaultPort = 4173
let port: Int = {
    if let s = ProcessInfo.processInfo.environment["ORC_UI_PORT"], let p = Int(s) {
        return p
    }
    return defaultPort
}()
let baseURLString = "http://127.0.0.1:\(port)/"
let baseURL = URL(string: baseURLString)!

func shouldOpenNewWindowURLExternally(_ url: URL, serverPort: Int) -> Bool {
    guard url.host == "127.0.0.1", url.port == serverPort else { return true }

    let components = url.pathComponents
    guard components.count >= 4, components[1] == "runs" else { return false }

    let runRelativePath = components.dropFirst(3).joined(separator: "/").lowercased()

    let registeredPaths: Set<String> = [
        "clarification/clarification.html", "plan.html",
        "mvp/mvp.html",
        "review.html", "audit.html", "build-review.html", "qa-review.html",
        "recap/recap.html", "review/recap.html", "present/present.html", "ship/ship.html",
        "planning/planning.html",
        "pr-comments.html",
    ]
    return !registeredPaths.contains(runRelativePath)
}

// A URL router registered as the default http handler (Finicky, Velja, Choosy,
// Browserosaurus) rewrites Orc's own loopback URLs into orc:// deep links built
// from the fragment. A run's HTML output has no fragment, so that rewrite
// produces an empty deep link and the click dies silently. For our own loopback
// URLs, name a real browser instead of trusting the handler.
let browserRouterBundleIDs: Set<String> = [
    "se.johnste.finicky",
    "com.sindresorhus.Velja",
    "com.choosyosx.Choosy",
    "net.will.Browserosaurus",
]

let fallbackBrowserBundleIDs = [
    "com.brave.Browser",
    "com.google.Chrome",
    "company.thebrowser.Browser",
    "org.mozilla.firefox",
    "com.apple.Safari",
]

/// The browser to open a loopback Orc URL with, or nil to use the default
/// handler. Nil is the normal answer: it only names a browser when the handler
/// would swallow the URL.
///
/// A browser that is already open beats one that is merely installed: the fixed
/// candidate order is a tie-break, not a preference, and picking an installed
/// browser the user never opens sends the page somewhere they will not look.
func directBrowserBundleID(
    defaultBundleID: String?,
    ownBundleID: String?,
    candidates: [String] = fallbackBrowserBundleIDs,
    isInstalled: (String) -> Bool,
    isRunning: (String) -> Bool
) -> String? {
    let normalizedDefault = defaultBundleID?.lowercased()
    let routers = Set(browserRouterBundleIDs.map { $0.lowercased() })
    let hijacked = normalizedDefault == nil
        || routers.contains(normalizedDefault!)
        || normalizedDefault == ownBundleID?.lowercased()
    guard hijacked else { return nil }
    return candidates.first(where: { isInstalled($0) && isRunning($0) })
        ?? candidates.first(where: isInstalled)
}

func openExternalURL(_ url: URL, serverPort: Int) {
    let workspace = NSWorkspace.shared
    guard url.host == "127.0.0.1", url.port == serverPort else {
        workspace.open(url)
        return
    }
    let defaultBundleID = workspace.urlForApplication(toOpen: url)
        .flatMap { Bundle(url: $0)?.bundleIdentifier }
    let running = Set(
        NSWorkspace.shared.runningApplications
            .compactMap { $0.bundleIdentifier?.lowercased() }
    )
    let browser = directBrowserBundleID(
        defaultBundleID: defaultBundleID,
        ownBundleID: Bundle.main.bundleIdentifier,
        isInstalled: { workspace.urlForApplication(withBundleIdentifier: $0) != nil },
        isRunning: { running.contains($0.lowercased()) }
    ).flatMap { workspace.urlForApplication(withBundleIdentifier: $0) }
    guard let browser else {
        workspace.open(url)
        return
    }
    let configuration = NSWorkspace.OpenConfiguration()
    configuration.activates = true
    workspace.open([url], withApplicationAt: browser, configuration: configuration)
}

@discardableResult
func routeNewWindowNavigation(
    _ navigationAction: WKNavigationAction,
    in webView: WKWebView,
    serverPort: Int,
    openExternally: (URL) -> Void
) -> Bool {
    guard navigationAction.targetFrame == nil,
          let url = navigationAction.request.url else { return false }

    if shouldOpenNewWindowURLExternally(url, serverPort: serverPort) {
        openExternally(url)
    } else {
        webView.load(URLRequest(url: url))
    }
    return true
}

/// The box around an image's mostly opaque pixels, in Core Graphics
/// coordinates (origin bottom left). Faint shadows and glows fall outside it.
func solidBounds(_ image: CGImage) -> CGRect? {
    let width = image.width, height = image.height
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
        guard let context = CGContext(
            data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
            bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        return true
    }
    guard drawn else { return nil }
    var minX = width, maxX = -1, minRow = height, maxRow = -1
    for row in 0..<height {
        for x in 0..<width where pixels[(row * width + x) * 4 + 3] >= 128 {
            minX = min(minX, x); maxX = max(maxX, x)
            minRow = min(minRow, row); maxRow = max(maxRow, row)
        }
    }
    guard maxX >= 0 else { return nil }
    // Bitmap memory starts at the top row; Core Graphics y starts at the bottom.
    return CGRect(x: minX, y: height - 1 - maxRow, width: maxX - minX + 1, height: maxRow - minRow + 1)
}

/// The Dock badge repeats the page's waiting count. Anything else the page
/// sends clears it, so the page cannot write its own text on the icon.
func dockBadgeLabel(_ value: Any?) -> String? {
    guard let text = value as? String,
          text.range(of: "^([1-9][0-9]?|99\\+)$", options: .regularExpression) != nil else { return nil }
    return text
}

/// Theme icons are drawn for the plugin hub and fill about 94% of their
/// canvas, while macOS app icons keep their body to an 824pt square centred
/// on a 1024pt canvas. Without this the Dock shows Orc about a sixth larger
/// than every app beside it.
func dockTileImage(_ image: CGImage) -> CGImage? {
    let canvas: CGFloat = 1024, body: CGFloat = 824
    guard let solid = solidBounds(image),
          let context = CGContext(
            data: nil, width: Int(canvas), height: Int(canvas), bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
    let scale = body / max(solid.width, solid.height)
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(
        x: (canvas - solid.width * scale) / 2 - solid.minX * scale,
        y: (canvas - solid.height * scale) / 2 - solid.minY * scale,
        width: CGFloat(image.width) * scale, height: CGFloat(image.height) * scale))
    return context.makeImage()
}

/// Layer colours do not follow the appearance on their own; resolve the
/// dynamic system colour against the view each time it changes.
func resolvedColor(_ color: NSColor, in view: NSView) -> CGColor {
    var resolved = color.cgColor
    view.effectiveAppearance.performAsCurrentDrawingAppearance { resolved = color.cgColor }
    return resolved
}

/// A saved window frame stays put while enough of it shows on a connected
/// display to grab its title bar. Otherwise, as after its monitor is
/// unplugged, it moves to the middle of the first display, shrunk to fit.
func windowFrameOnScreen(_ frame: CGRect, visibleFrames: [CGRect]) -> CGRect {
    let reachable = visibleFrames.contains { screen in
        let overlap = screen.intersection(frame)
        return !overlap.isNull && overlap.width >= 100 && overlap.height >= 40
    }
    guard !reachable, let screen = visibleFrames.first else { return frame }
    let size = CGSize(width: min(frame.width, screen.width), height: min(frame.height, screen.height))
    return CGRect(
        x: (screen.midX - size.width / 2).rounded(),
        y: (screen.midY - size.height / 2).rounded(),
        width: size.width,
        height: size.height
    )
}

/// The room for windows on each display, the one in use first.
func visibleScreenFrames() -> [CGRect] {
    let screens = (NSScreen.main.map { [$0] } ?? []) + NSScreen.screens.filter { $0 != NSScreen.main }
    return screens.map(\.visibleFrame)
}

/// Opens a window where it was last left, or centred when nothing is saved,
/// and keeps it saving its frame under `autosaveName` from then on.
/// `beforeSaving` places it first when it should not sit on the saved frame.
/// Orc's own windows save theirs in a list instead, so they pass `saving: false`.
func restoreWindowFrame(_ window: NSWindow, autosaveName: String, saving: Bool = true, beforeSaving: (() -> Void)? = nil) {
    window.center()
    if window.setFrameUsingName(autosaveName) {
        let frame = windowFrameOnScreen(window.frame, visibleFrames: visibleScreenFrames())
        if frame != window.frame { window.setFrame(frame, display: false) }
    }
    beforeSaving?()
    guard saving else { return }
    // Only one window at a time can hold a name; later ones open at the
    // saved frame without saving their own.
    window.setFrameAutosaveName(autosaveName)
}

// MARK: - AppDelegate

final class AppDelegate: NSObject, NSApplicationDelegate {
    private static let imageContextMessageName = "orcImageContext"
    // Main window -> app: the keyboard shortcuts set in Settings.
    private static let shortcutsMessageName = "orcShortcuts"
    // Main window -> app: how many assistant topics need you, for the Dock icon.
    private static let dockBadgeMessageName = "orcDockBadge"
    // Main window -> app: Add project's Browse… asks for a folder.
    private static let pickFolderMessageName = "orcPickFolder"
    // Main or QA window -> app: Show in Finder for a file a download saved.
    static let downloadsMessageName = "orcDownloads"
    static let floatingPanelMessageName = "orcFloatingPanel"
    static let floatingPanelEventName = "orc-floating-panel"
    // Main or QA window -> app: the zoom badge's buttons (ui/js/zoom-badge.js).
    static let zoomMessageName = "orcZoom"
    // Main window -> app: a picture of the part of Orc the feedback points at.
    static let pagePictureMessageName = "orcPagePicture"
    static let zoomEventName = "orc-zoom"
    static let zoomDefaultsKey = "OrcPageZoom"
    // Where Orc kept its one window's frame before it kept a list of windows
    // (OrcWindows); read once, so an update opens where that window was.
    static let mainWindowAutosaveName = "OrcMainWindow"

    private let existingInstance: NSRunningApplication?
    private var duplicateExitWorkItem: DispatchWorkItem?
    // Every Orc window, last used first. It is never empty after launch: the
    // last window stays loaded until the app quits. `window` and `webView` are the one in use,
    // which is what a menu command or a link from outside acts on.
    var orcWindows: [OrcWindow] = []
    var windowsOpened = 0
    var windowsSettled: DispatchWorkItem?
    var currentWindow: OrcWindow? { orcWindows.first }
    var window: NSWindow! { currentWindow?.window }
    var webView: WKWebView! { currentWindow?.webView }
    // How big Orc's pages are drawn, the same in every window.
    private(set) var zoomLevel = storedZoomLevel(UserDefaults.standard.object(forKey: AppDelegate.zoomDefaultsKey))
    private var dictation: DesktopMicrophoneHandling?
    // The window whose microphone button is on.
    private weak var dictationWindow: OrcWindow?
    private var feedbackRecorder: FeedbackRecorder?
    // Add project's folder picker, while it is showing; one at a time.
    private var folderPanel: NSOpenPanel?
    // Menu items whose keys follow Settings → Keyboard shortcuts, by the ids
    // ui/js/shortcuts.js sends, with the keys they were built with.
    private var shortcutMenuItems: [String: NSMenuItem] = [:]
    private var shortcutMenuDefaults: [String: (key: String, modifiers: NSEvent.ModifierFlags)] = [:]
    let maxLoadRetries = 15
    // A linked computer's address goes when it is unlinked. After this many
    // tries its window shows this Mac's Orc instead of an error.
    let maxLinkedRetries = 5
    // What `orc-ui start` printed when it failed (no Python 3.11, a viewer
    // that died on import), shown in place of an empty window until ⌘R.
    var daemonStartFailure: String?
    // An `orc-ui start` is running. Its server may need many seconds after a
    // Mac restart, so a page load that fails meanwhile waits and tries again.
    var daemonStarting = false
    var sseClient: SSEClient!
    // Digest of the executable this process is actually running, taken at
    // launch. It cannot be re-read later: the bundle reaches us through
    // ~/Applications/Orc.app -> current -> releases/<id>, and a promotion
    // repoints `current`, so after an install that path resolves to the *new*
    // binary and would always compare equal to itself.
    private let launchBinaryDigest: Data? = AppDelegate.binaryDigest(Bundle.main.executableURL)
    private var updateReady = false
    // One QA window per run id; see the QA window section.
    var qaWindows: [String: QAWindowController] = [:]
    // App plugins' own windows, by plugin id.
    var pluginWindows: [String: PluginWindowController] = [:]
    // Generic floating panels owned by enabled plugins (keyed by panel id), and
    // the window whose page showed each one.
    var floatingPanels: [String: PluginFloatingPanel] = [:]
    let floatingPanelWindows = NSMapTable<NSString, OrcWindow>.strongToWeakObjects()
    // Restored bell entries can ask to reveal a file. Only a completed
    // WKDownload can add a path to the app's list, never a web page.
    private var pendingDownloads: [ObjectIdentifier: PendingDownload] = [:]
    private static let downloadsKey = "OrcSavedDownloads"
    private var savedDownloads = UserDefaults.standard.object(forKey: AppDelegate.downloadsKey) as? [String] ?? []

    init(existingInstance: NSRunningApplication? = nil) {
        self.existingInstance = existingInstance
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard existingInstance == nil else {
            activateExistingInstance()
            // URL-open events arrive just after launch completion. Keep this
            // windowless process alive briefly so it can forward an orc://
            // fragment before exiting.
            scheduleDuplicateExit(after: 2.0)
            return
        }

        startDockIconWatch()
        ensureDaemonRunning()
        buildMainMenu()
        // Only the instance that owns the window may call a recording cut short.
        FeedbackStorage.markInterruptedSessions()
        feedbackRecorder = FeedbackRecorder { [weak self] payload in
            guard let self else { return }
            // Something to look at opens in one window. The recording's state
            // shows in them all.
            if let type = payload["type"] as? String, ["saved", "open-call-dialog", "open-setup"].contains(type) {
                self.sendPageEvent(FeedbackRecorder.eventName, payload, to: self.localWindow?.webView)
                self.showWindow(self.localWindow)
                return
            }
            for target in self.orcWindows {
                self.sendPageEvent(FeedbackRecorder.eventName, payload, to: target.webView)
            }
        }
        reopenPluginWindows()
        openWindowsAtLaunch()

        sseClient = SSEClient(baseURL: baseURL, appDelegate: self)
        sseClient.start()
        startHiddenPoll()
    }

    func isLocalOrcPage(_ url: URL?) -> Bool {
        url?.scheme == baseURL.scheme && url?.host == baseURL.host && url?.port == port
    }

    func notifyWindowQuiet(_ target: OrcWindow) {
        guard target.uiLoaded, isLocalOrcPage(target.webView.url) else { return }
        target.webView.evaluateJavaScript("window.orcSilenceUntilVisible && window.orcSilenceUntilVisible()", completionHandler: nil)
    }

    // The page's run poll plays the ready and attention sounds. While the
    // window cannot be seen, WebKit may hold that poll's timer back, so a
    // native timer wakes it; the page rate-limits hidden polls itself.
    private var hiddenPollTimer: Timer?
    private func startHiddenPoll() {
        let timer = Timer(timeInterval: 15, target: self, selector: #selector(pollWhileHidden),
                          userInfo: nil, repeats: true)
        timer.tolerance = 5
        RunLoop.main.add(timer, forMode: .common)
        hiddenPollTimer = timer
    }

    @objc private func pollWhileHidden() {
        guard let playing = soundWindow, playing.uiLoaded,
              !playing.window.occlusionState.contains(.visible)
        else { return }
        playing.webView.evaluateJavaScript("window.orcBackgroundPoll && window.orcBackgroundPoll()", completionHandler: nil)
    }

    // System Settings is where the swipe setting changes, so coming back to
    // the app is when the page's copy of it can be stale.
    func applicationDidBecomeActive(_ notification: Notification) {
        for target in orcWindows {
            target.webView.evaluateJavaScript(SwipeWebView.fallbackScript, completionHandler: nil)
        }
        restartDaemonIfGone()
    }

    func applicationDidHide(_ notification: Notification) {
        orcWindows.forEach(notifyWindowQuiet)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationWillTerminate(_ notification: Notification) {
        if existingInstance == nil { saveWindows() }
        dictation?.shutdown()
        feedbackRecorder?.shutdown()
        closeQAWindowsForTermination()
    }

    private func sendDictationEvent(_ payload: [String: Any]) {
        sendPageEvent("orc-dictation", payload, to: dictationWindow?.webView)
    }

    // Feedback on Orc: a picture of the part of the page the user pointed at,
    // answered by the page's `orc-page-picture` event. The page hides its own
    // outline before it asks.
    private func sendPagePicture(id: String, rect: CGRect, to webView: WKWebView) {
        takePagePicture(of: webView, rect: rect, scale: webView.pageZoom) { [weak self, weak webView] image, error in
            var answer = ["id": id]
            if let image, let png = snapshotPNG(image) {
                answer["dataUrl"] = "data:image/png;base64," + png.base64EncodedString()
            } else {
                answer["error"] = error ?? "The page could not be captured."
            }
            self?.sendPageEvent("orc-page-picture", answer, to: webView)
        }
    }

    // Add project's Browse…: the system folder picker as a sheet, answering
    // window.orcFolderPicked with the folder (~/… under home) or null.
    private func pickProjectFolder(for target: OrcWindow) {
        // A page that reloaded while the picker is up stays unblocked.
        guard folderPanel == nil else { return sendFolderPicked(nil, to: target) }
        let window = target.window
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.canCreateDirectories = false
        panel.prompt = "Add project"
        panel.message = "Choose the project’s folder"
        folderPanel = panel
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self else { return }
            self.folderPanel = nil
            var picked: String?
            if response == .OK, let url = panel.url {
                let path = url.standardizedFileURL.path
                let home = NSHomeDirectory()
                if path == home {
                    picked = "~"
                } else if path.hasPrefix(home + "/") {
                    picked = "~" + path.dropFirst(home.count)
                } else {
                    picked = path
                }
            }
            self.sendFolderPicked(picked, to: target)
        }
    }

    private func sendFolderPicked(_ path: String?, to target: OrcWindow) {
        let webView = target.webView
        guard let url = webView.url, isLocalOrcPage(url), ["/", "/index.html"].contains(url.path) else { return }
        webView.callAsyncJavaScript(
            "window.orcFolderPicked && window.orcFolderPicked(path)",
            arguments: ["path": path ?? NSNull()],
            in: nil,
            in: .page,
            completionHandler: nil
        )
    }

    /// Fires a window event on a page of this Mac's Orc: a window's, or a QA window's.
    private func sendPageEvent(_ name: String, _ payload: [String: Any], to webView: WKWebView?) {
        guard let webView, let url = webView.url, isLocalOrcPage(url),
              qaWindow(for: webView).map({ url.path == $0.pageURL.path }) ?? ["/", "/index.html"].contains(url.path),
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('\(name)', {detail: \(json)}))", completionHandler: nil)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow()
        restartDaemonIfGone()
        return true
    }

    // orc://<run-id>/<file> — same fragment form as the http deep links.
    // Parsed off absoluteString, not URL.host: host parsing lowercases and
    // run ids can carry uppercase ticket keys (ABC-123-...).
    func application(_ application: NSApplication, open urls: [URL]) {
        guard let s = urls.first?.absoluteString, s.hasPrefix("orc://") else { return }
        let frag = String(s.dropFirst("orc://".count)).removingPercentEncoding
            ?? String(s.dropFirst("orc://".count))
        if existingInstance != nil {
            forwardToExistingInstance(fragment: frag)
            return
        }
        navigate(toFragment: frag)
    }

    private func activateExistingInstance() {
        existingInstance?.activate(options: [.activateAllWindows, .activateIgnoringOtherApps])
    }

    private func scheduleDuplicateExit(after delay: TimeInterval) {
        duplicateExitWorkItem?.cancel()
        let workItem = DispatchWorkItem {
            NSApp.terminate(nil)
        }
        duplicateExitWorkItem = workItem
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: workItem)
    }

    private func forwardToExistingInstance(fragment: String) {
        activateExistingInstance()
        duplicateExitWorkItem?.cancel()

        var request = URLRequest(url: baseURL.appendingPathComponent("api/navigate"))
        request.httpMethod = "POST"
        request.timeoutInterval = 2.0
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        // force: this is a user-initiated forward (deep link), so the
        // existing instance must route even though activating it
        // makes it frontmost — the active-app guard is only for daemon opens.
        let payload: [String: Any] = ["fragment": fragment, "foreground": true, "force": true]
        request.httpBody = try? JSONSerialization.data(withJSONObject: payload)

        URLSession.shared.dataTask(with: request) { _, _, _ in
            DispatchQueue.main.async {
                self.scheduleDuplicateExit(after: 0.1)
            }
        }.resume()
        scheduleDuplicateExit(after: 2.5)
    }

    // MARK: Daemon

    // Coming back to the app (Dock click, app switch) after the server went
    // away, whether it crashed or `orc-ui stop` ended it, starts it again.
    // Once it answers, the event stream's reconnect reloads the page.
    func restartDaemonIfGone() {
        guard existingInstance == nil, currentWindow != nil, !daemonStarting else { return }
        var probe = URLRequest(url: baseURL)
        probe.timeoutInterval = 1.0
        URLSession.shared.dataTask(with: probe) { [weak self] _, response, _ in
            guard response == nil else { return }
            DispatchQueue.main.async {
                guard let self, !self.daemonStarting else { return }
                self.ensureDaemonRunning()
                // The error page has no event stream to reload it.
                for target in self.orcWindows where target.webView.url?.host != "127.0.0.1" {
                    target.loadRetryCount = 0
                    self.loadHome(in: target)
                }
            }
        }.resume()
    }

    func ensureDaemonRunning() {
        guard !daemonStarting else { return }
        daemonStartFailure = nil
        daemonStarting = true
        let path = "\(NSHomeDirectory())/.local/bin/orc-ui"
        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = ["start"]
        process.standardOutput = FileHandle.nullDevice
        // Collect stderr as it arrives: reading to the end could wait forever
        // on a background child that inherited the pipe.
        let errors = Pipe()
        let collected = DaemonOutput()
        errors.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil } else { collected.append(data) }
        }
        process.standardError = errors
        process.terminationHandler = { [weak self] finished in
            let status = finished.terminationStatus
            guard let self else { return }
            guard status != 0 else {
                DispatchQueue.main.async { self.daemonStarting = false }
                return
            }
            // start also refuses when another viewer holds the port, and that
            // one still serves the UI; only an unreachable UI is a failure.
            var probe = URLRequest(url: baseURL)
            probe.timeoutInterval = 1.0
            URLSession.shared.dataTask(with: probe) { _, response, _ in
                DispatchQueue.main.async {
                    self.daemonStarting = false
                    guard response == nil else { return }
                    let text = collected.text.trimmingCharacters(in: .whitespacesAndNewlines)
                    self.daemonStartFailure = text.isEmpty ? "orc-ui start exited with status \(status)." : text
                    self.orcWindows.forEach(self.showLoadError)
                }
            }.resume()
        }
        do {
            try process.run()
        } catch {
            daemonStarting = false
            daemonStartFailure = "Orc could not run \(path): \(error.localizedDescription)"
        }
    }

    // MARK: Dock icon

    private var dockIconWatch: DispatchSourceFileSystemObject?
    private var dockIconTheme: String?

    private func startDockIconWatch() {
        applyDockIconTheme()
        // serve.py replaces ui-theme.json with a rename, so a watch on the file
        // would keep following the old inode; the directory sees every rename.
        let fd = open("\(NSHomeDirectory())/.orc", O_EVTONLY)
        guard fd >= 0 else { return }
        let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .write, queue: .main)
        source.setEventHandler { [weak self] in self?.applyDockIconTheme() }
        source.setCancelHandler { close(fd) }
        source.resume()
        dockIconWatch = source
    }

    private func applyDockIconTheme() {
        let url = URL(fileURLWithPath: "\(NSHomeDirectory())/.orc/ui-theme.json")
        var theme: String?
        if let data = try? Data(contentsOf: url),
           let saved = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           let funMode = saved["funMode"] as? String,
           funMode.range(of: "^[a-z][a-z0-9-]{0,31}$", options: .regularExpression) != nil {
            theme = funMode
        }
        let home = URL(fileURLWithPath: "\(NSHomeDirectory())/.orc")
        var icon: URL?
        if let data = try? Data(contentsOf: home.appendingPathComponent("app-plugins.json")),
           let state = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           let installed = state["installed"] as? [String: [String: Any]] {
            for (id, record) in installed where record["enabled"] as? Bool == true {
                guard let digest = record["digest"] as? String else { continue }
                let bundled = home.appendingPathComponent("runtime/current/app-plugins/\(id)").resolvingSymlinksInPath()
                let bundledData = try? Data(contentsOf: bundled.appendingPathComponent("orc-plugin.json"))
                let bundledManifest = bundledData.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
                guard let manifest = bundledManifest ?? record["manifest"] as? [String: Any],
                      let contributions = manifest["contributes"] as? [String: Any],
                      let appearance = contributions["theme"] as? [String: Any],
                      appearance["id"] as? String == theme,
                      let asset = appearance["icon"] as? String else { continue }
                let root = bundledManifest == nil ? home.appendingPathComponent("app-plugins/\(id)/\(digest)").standardizedFileURL : bundled
                let candidate = root.appendingPathComponent(asset).resolvingSymlinksInPath()
                if candidate.path.hasPrefix(root.path + "/") { icon = candidate }
            }
        }
        let identity = icon?.path
        guard identity != dockIconTheme else { return }
        dockIconTheme = identity
        // Asset-only themes may omit an icon; Cocoa restores the bundle icon.
        NSApp.applicationIconImage = icon.flatMap { NSImage(contentsOf: $0) }.map { image in
            guard let source = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
                  let tile = dockTileImage(source) else { return image }
            return NSImage(cgImage: tile, size: NSSize(width: 1024, height: 1024))
        }
    }

    // MARK: Window / WebView

    /// A new Orc window on `url`, not yet on screen. One given no frame takes
    /// the place Orc's window had before there could be several.
    func makeWindow(at url: URL, frame: CGRect?) -> OrcWindow {
        let contentRect = NSRect(x: 0, y: 0, width: 1280, height: 860)
        let window = NSWindow(
            contentRect: contentRect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Orc"
        window.titlebarAppearsTransparent = true
        window.delegate = self
        // The list owns the window; AppKit releasing it on close as well would
        // free it twice.
        window.isReleasedWhenClosed = false
        // Orc reopens its own windows (saveWindows).
        window.isRestorable = false
        // Shared by every Orc window, so they join as tabs of one another and
        // of nothing else.
        window.tabbingIdentifier = "OrcWindow"
        if let frame {
            window.setFrame(windowFrameOnScreen(frame, visibleFrames: visibleScreenFrames()), display: false)
        } else {
            restoreWindowFrame(window, autosaveName: Self.mainWindowAutosaveName, saving: false)
        }

        let config = WKWebViewConfiguration.keyboardReachable()
        // index.html reads this UA marker to skip the browser→app link handoff
        config.applicationNameForUserAgent = "OrcApp"
        config.userContentController.add(self, name: "orcDictation")
        config.userContentController.add(self, name: FeedbackRecorder.messageName)
        config.userContentController.add(self, name: AppDelegate.shortcutsMessageName)
        config.userContentController.add(self, name: AppDelegate.dockBadgeMessageName)
        config.userContentController.add(self, name: AppDelegate.pickFolderMessageName)
        config.userContentController.add(self, name: AppDelegate.downloadsMessageName)
        config.userContentController.add(self, name: AppDelegate.floatingPanelMessageName)
        config.userContentController.add(self, name: AppDelegate.zoomMessageName)
        config.userContentController.add(self, name: qaMessageName)
        config.userContentController.add(self, name: AppDelegate.windowMessageName)
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "orcComputer")
        config.userContentController.add(self, name: AppDelegate.pagePictureMessageName)
        config.userContentController.add(self, name: pluginWindowMessageName)
        // Run transitions play tones without a click in the Orc home view.
        config.mediaTypesRequiringUserActionForPlayback = .video
        config.userContentController.add(
            self,
            name: AppDelegate.imageContextMessageName
        )
        config.userContentController.addUserScript(WKUserScript(
            source: Self.imageContextScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        ))
        config.userContentController.addUserScript(WKUserScript(
            source: SwipeWebView.fallbackScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        let webView = makeOrcWebView(configuration: config)
        webView.uiDelegate = self
        attachPage(webView, to: window)

        windowsOpened += 1
        let target = OrcWindow(number: windowsOpened, window: window, webView: webView, home: orcHome(of: url))
        target.pendingFragment = URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedFragment
        orcWindows.insert(target, at: 0)
        observePage(in: target)
        if updateReady { showUpdateAffordance(in: target) }
        loadHome(in: target)
        return target
    }

    func makeOrcWebView(configuration: WKWebViewConfiguration) -> WKWebView {
        let webView = PathDropWebView(frame: .zero, configuration: configuration)
        webView.autoresizingMask = [.width, .height]
        webView.allowWebInspector()
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        return webView
    }

    // Load or wake the page behind the old one. WebKit treats a detached
    // view as hidden, so Orc doesn't poll and the page may have no pixels.
    func attachPage(_ webView: WKWebView, to window: NSWindow) {
        let container = window.contentView!
        webView.frame = container.bounds
        webView.pageZoom = zoomLevel
        container.addSubview(webView, positioned: .below, relativeTo: nil)
    }

    func observePage(in target: OrcWindow) {
        let webView = target.webView
        let window = target.window
        target.observations = [
            webView.observe(\.themeColor, options: [.initial, .new]) { [weak self, weak window] webView, _ in
                if let window { self?.tintTitlebar(of: window, webView.themeColor) }
            },
            webView.observe(\.url, options: [.initial, .new]) { [weak self, weak target] webView, _ in
                guard let self, let target, let page = webView.url.flatMap({ orcPageURL($0.absoluteString) }) else { return }
                target.shown = page
                self.windowsChanged()
            },
        ]
    }

    // didFinish can lag the usable page by seconds. Wait for Orc's cover
    // instead. Even a retained page needs a paint between two frames after
    // WebKit has discarded its backing store, or the window flashes white.
    func revealWhenPainted(_ webView: WKWebView, in target: OrcWindow, retained: Bool = false) {
        guard let opening = target.opening, opening.view === webView else { return }
        let args: [String: Any] = [
            "owner": opening.id, "from": opening.from, "retained": retained,
            "run": opening.run?.id ?? "", "ticket": opening.run?.ticket ?? "",
        ]
        webView.callAsyncJavaScript("""
            if (document.readyState === 'loading') {
                await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
            }
            if (run) {
                if (typeof window.orcOpenCombinedRun !== 'function') return retained ? 'reload' : 'cancel';
                if (!await window.orcOpenCombinedRun(owner, run, from, retained ? ticket : null)) return 'cancel';
            }
            await window.orcLaptopArrival?.ready;
            if (!document.hidden) await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return 'show';
            """, arguments: args, in: nil, in: .page) { [weak self, weak target, weak webView] result in
            guard let self, let target, let webView, target.opening?.view === webView else { return }
            guard case .success(let action) = result else { return target.cancelComputerSwitch() }
            if action as? String == "reload", retained, let run = target.opening?.run {
                webView.load(URLRequest(url: run.url))
                return
            }
            guard action as? String == "show" else { return target.cancelComputerSwitch() }
            self.showComputer(in: target)
        }
    }

    @MainActor
    func showComputer(in target: OrcWindow) {
        guard let opening = target.opening,
              let page = opening.view.url.flatMap({ orcPageURL($0.absoluteString) }),
              orcHome(of: page) == opening.home, target.embeddedQASession == nil
        else { return target.cancelComputerSwitch() }
        if let run = opening.run, page.fragment?.components(separatedBy: "/").first != run.id {
            return target.cancelComputerSwitch()
        }
        target.opening = nil
        if dictationWindow === target { dictation?.cancel() }
        closeUsagePanel(for: target)
        notifyWindowQuiet(target)
        let old = target.webView
        old.uiDelegate = nil
        target.parked.append((opening.from, old))
        if target.parked.count > 2 { target.parked.removeFirst() }

        let next = opening.view
        target.webView = next
        target.home = opening.home
        target.pageTitle = ""
        target.computer = ""
        next.uiDelegate = self
        observePage(in: target)
        old.removeFromSuperview()
        target.window.makeFirstResponder(next)
        opening.reply(true, nil)
        target.send("orc-computer", ["from": opening.from])
        sendWindowState(to: target)
    }

    func tintTitlebar(of window: NSWindow, _ color: NSColor?) {
        window.backgroundColor = color ?? .windowBackgroundColor
        // Only the titlebar view takes the appearance: on the window it would
        // flip the page's prefers-color-scheme, which the System theme follows.
        let titlebar = window.standardWindowButton(.closeButton)?.superview
        guard let rgb = color?.usingColorSpace(.sRGB) else {
            titlebar?.appearance = nil
            return
        }
        let luminance = 0.2126 * rgb.redComponent + 0.7152 * rgb.greenComponent + 0.0722 * rgb.blueComponent
        titlebar?.appearance = NSAppearance(named: luminance < 0.5 ? .darkAqua : .aqua)
    }

    func loadHome(in target: OrcWindow) {
        let home = target.home.absoluteString
        let urlString = target.pendingFragment.map { "\(home)#\($0)" } ?? home
        target.uiLoaded = false
        target.webView.load(URLRequest(url: URL(string: urlString) ?? target.home))
    }

    @objc func showOrc(_ sender: Any?) {
        showWindow()
    }


    // ⌘R always tries a start, so a server that went away, or a failed start
    // whose missing piece is now installed, comes back with one key. A server
    // already up makes `orc-ui start` a quick no-op.
    @objc func reloadUI(_ sender: Any?) {
        ensureDaemonRunning()
        if let currentWindow { reloadPage(in: currentWindow) }
    }

    func reloadPage(in target: OrcWindow) {
        target.loadRetryCount = 0
        // Reload the current URL so the #hash (open run + tab) survives ⌘R.
        // The error page has no live hash, so there it goes home.
        if target.webView.url?.host == "127.0.0.1" {
            target.webView.reload()
        } else {
            loadHome(in: target)
        }
    }

    // MARK: Install handoff

    // The daemon only goes away and come back when something reinstalled it,
    // so a returning stream means the served UI is new. Reload in place rather
    // than letting install.sh quit the app out from under the user: the window,
    // its size, and the open run and tab all survive.
    func daemonDidRestart() {
        DispatchQueue.main.async {
            self.orcWindows.forEach(self.reloadPage)
            for pluginWindow in self.pluginWindows.values { pluginWindow.reload() }
            guard let launched = self.launchBinaryDigest,
                  let promoted = Self.binaryDigest(Self.promotedBinaryURL),
                  launched != promoted else { return }
            self.updateReady = true
            self.orcWindows.forEach(self.showUpdateAffordance)
        }
    }

    private static let promotedBinaryURL = URL(fileURLWithPath:
        "\(NSHomeDirectory())/.orc/runtime/current/Orc.app/Contents/MacOS/Orc")

    // Fail closed: an unreadable binary offers no restart rather than nagging
    // for an update that may not exist.
    private static func binaryDigest(_ url: URL?) -> Data? {
        guard let url, let bytes = try? Data(contentsOf: url) else { return nil }
        return Data(SHA256.hash(data: bytes))
    }

    // The installer replaces changed binaries after promotion. Keep a manual
    // restart available if its process handoff could not complete.
    private func showUpdateAffordance(in target: OrcWindow) {
        guard target.updateAccessory == nil else { return }
        let button = NSButton(
            title: "Orc updated · Restart",
            target: self,
            action: #selector(restartForUpdate(_:))
        )
        button.bezelStyle = .rounded
        button.controlSize = .small
        // The button *is* the accessory view. Wrapping it in a plain container
        // collapses to a sliver at the window edge: the titlebar sizes an
        // accessory from its own frame, and an empty container's is zero.
        button.sizeToFit()
        button.setFrameSize(NSSize(
            width: button.frame.width + 10, height: button.frame.height))
        let accessory = NSTitlebarAccessoryViewController()
        accessory.layoutAttribute = .right
        accessory.view = button
        target.window.addTitlebarAccessoryViewController(accessory)
        target.updateAccessory = accessory
    }

    // The single-instance guard at the entry point terminates any Orc that
    // starts while this one is alive, so the replacement has to wait for this
    // pid to go away before it opens.
    @objc func restartForUpdate(_ sender: Any?) {
        let pid = ProcessInfo.processInfo.processIdentifier
        let bundle = "\(NSHomeDirectory())/.orc/runtime/current/Orc.app"
        let launcher = "\(NSHomeDirectory())/.local/bin/orc-ui"
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.arguments = ["-c",
            "while kill -0 \(pid) 2>/dev/null; do sleep 0.1; done; \"\(launcher)\" stop >/dev/null 2>&1 || true; exec open \"\(bundle)\""]
        try? process.run()
        NSApp.terminate(nil)
    }

    @objc func closeCurrentTab(_ sender: Any?) {
        guard let targetWindow = NSApp.keyWindow else { return }
        guard let target = orcWindows.first(where: { $0.window === targetWindow }) else {
            targetWindow.performClose(sender)
            return
        }
        target.webView.evaluateJavaScript("window.orcCloseTerminalTab ? window.orcCloseTerminalTab() : false") { result, _ in
            if result as? Bool != true { targetWindow.performClose(sender) }
        }
    }

    @objc func zoomIn(_ sender: Any?) { changeZoom("in") }

    @objc func zoomOut(_ sender: Any?) { changeZoom("out") }

    // ⌘0 used to bring a closed window back, so it still does.
    @objc func actualSize(_ sender: Any?) {
        if !window.isVisible { showWindow() }
        changeZoom("reset")
    }

    /// Every window takes the new size; the badge shows in the one in front.
    func changeZoom(_ action: String) {
        guard let level = zoomLevelAfter(action, from: zoomLevel) else { return }
        zoomLevel = level
        UserDefaults.standard.set(Double(level), forKey: Self.zoomDefaultsKey)
        for target in orcWindows {
            target.webView.pageZoom = level
            target.opening?.view.pageZoom = level
            target.embeddedQASession?.setZoom(level)
        }
        for qaWindow in qaWindows.values { qaWindow.setZoom(level) }
        for pluginWindow in pluginWindows.values { pluginWindow.webView.pageZoom = level }
        sendPageEvent(Self.zoomEventName, [
            "level": Double(level),
            "canZoomIn": zoomLevelAfter("in", from: level) != level,
            "canZoomOut": zoomLevelAfter("out", from: level) != level,
        ], to: qaWindows.values.first { $0.window === NSApp.keyWindow }?.webView ?? webView)
    }

    @objc func findInArtifact(_ sender: Any?) {
        webView.evaluateJavaScript("window.orcOpenSettingsSearch?.() || window.orcOpenContentFind?.()", completionHandler: nil)
    }

    @objc func toggleFastMode(_ sender: Any?) {
        webView.evaluateJavaScript("window.orcRunFastModeShortcut?.()", completionHandler: nil)
    }

    // ⌘J shows or hides the terminal. In a run it reopens docked or maximised as
    // the user last left it; on home it is the project's root, maximised.
    @objc func toggleTerminal(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcToggleTerminal && window.orcToggleTerminal()", completionHandler: nil)
    }

    // The project switcher is a tier of the palette, which lives in the run page.
    @objc func switchProject(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcOpenSwitchProjectPalette && window.orcOpenSwitchProjectPalette()", completionHandler: nil)
    }

    // ⌘B toggles the side panel docked beside the run, from wherever focus is.
    @objc func toggleDiff(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcToggleDiff && window.orcToggleDiff()", completionHandler: nil)
    }

    @objc func toggleDictation(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcToggleDictation && window.orcToggleDictation()", completionHandler: nil)
    }

    // ⌘. stops the turn of the run in Chat. The menu claims the key, so it
    // reaches the page even where AppKit would read it as Cancel.
    @objc func stopAgent(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcStopChat && window.orcStopChat()", completionHandler: nil)
    }

    @objc func openCommandPalette(_ sender: Any?) {
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcOpenCommandPalette && window.orcOpenCommandPalette()", completionHandler: nil)
    }

    // ⌘N — open the new-conversation composer (#new) through the same entry
    // point as the browser shortcut, so it also dismisses whatever overlay is
    // on top and re-routes when #new is already the current hash. A plain
    // location.hash write does neither. navigate() still owns the case where
    // the webview holds the error page, via its pending-fragment retry.
    @objc func openNewConversation(_ sender: Any?) {
        guard webView.url?.host == "127.0.0.1" else {
            navigate(toFragment: "new")
            return
        }
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript(
            "window.orcOpenNewConversation ? window.orcOpenNewConversation() : (location.hash = '#new')",
            completionHandler: nil
        )
    }

    @objc func openModelPicker(_ sender: Any?) {
        guard webView.url?.host == "127.0.0.1" else {
            navigate(toFragment: "new")
            return
        }
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript("window.orcOpenModelPicker && window.orcOpenModelPicker()", completionHandler: nil)
    }

    // ⌘, — toggle the Settings view through the same entry point as the
    // browser shortcut, so it also dismisses whatever overlay is on top and a
    // second press goes back to the view Settings was opened from. navigate()
    // still owns the case where the webview holds the error page.
    @objc func openSettings(_ sender: Any?) {
        guard webView.url?.host == "127.0.0.1" else {
            navigate(toFragment: "settings")
            return
        }
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript(
            "window.orcOpenSettings ? window.orcOpenSettings() : (location.hash = '#settings')",
            completionHandler: nil
        )
    }

    // ⇧⌘, — the Settings page of the project in view, through the page's own
    // opener; a page from before it existed falls back to plain Settings.
    @objc func openProjectSettings(_ sender: Any?) {
        guard webView.url?.host == "127.0.0.1" else {
            navigate(toFragment: "settings")
            return
        }
        showWindow()
        window.makeFirstResponder(webView)
        webView.evaluateJavaScript(
            "window.orcOpenProjectSettings ? window.orcOpenProjectSettings() : window.orcOpenSettings ? window.orcOpenSettings() : (location.hash = '#settings')",
            completionHandler: nil
        )
    }

    // Shown only once a start has truly failed, with the reason it gave.
    func showLoadError(in target: OrcWindow) {
        let failure = daemonStartFailure ?? "Orc's server did not answer at \(baseURLString)."
        let body = """
        <h1>Orc couldn&rsquo;t start</h1>
        <pre>\(Self.escapeHTML(failure))</pre>
        <p>Fix that, then press &#8984;R to try again.</p>
        """
        let html = """
        <html><head><meta name="color-scheme" content="light dark"><style>
        body { font: 15px -apple-system; color: #333; background: #f6f6f4; display: flex;
          align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
        main { max-width: 640px; padding: 32px; }
        h1 { font-size: 20px; font-weight: 600; margin: 0 0 16px; }
        pre { font: 12px ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere;
          background: rgba(127, 127, 127, 0.12); border-radius: 8px; padding: 12px 14px; }
        @media (prefers-color-scheme: dark) { body { color: #ddd; background: #1d1d1b; } }
        </style></head><body><main>\(body)</main></body></html>
        """
        target.webView.loadHTMLString(html, baseURL: nil)
    }

    static func escapeHTML(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    func showWindow(_ target: OrcWindow? = nil) {
        guard let target = target ?? currentWindow else { return }
        makeCurrent(target)
        NSApp.activate(ignoringOtherApps: true)
        target.window.makeKeyAndOrderFront(nil)
    }

    func makeCurrent(_ target: OrcWindow) {
        guard let at = orcWindows.firstIndex(where: { $0 === target }), at > 0 else { return }
        orcWindows.remove(at: at)
        orcWindows.insert(target, at: 0)
    }

    func navigate(
        toFragment fragment: String,
        foreground: Bool = true
    ) {
        DispatchQueue.main.async {
            guard let target = self.localWindow else { return }
            if foreground {
                self.showWindow(target)
            }
            // Only touch location.hash when the UI is actually loaded — after
            // showLoadError() the webview holds the error page instead. The
            // fragment names something of this Mac's, so a window on a linked
            // computer comes back here for it.
            let here = self.isLocalOrcPage(target.webView.url)
            if target.uiLoaded && here {
                let escaped = fragment.replacingOccurrences(of: "'", with: "\\'")
                target.webView.evaluateJavaScript("location.hash = '#\(escaped)'", completionHandler: nil)
            } else {
                target.pendingFragment = fragment.isEmpty ? nil : fragment
                // A load already in flight lands on the fragment in didFinish;
                // reissuing it would cancel that navigation and retry.
                guard !here else { return }
                target.home = baseURL
                target.loadRetryCount = 0
                self.loadHome(in: target)
            }
        }
    }

    // Signals to the Orc web UI that native desktop image actions (animated-GIF
    // pasteboard copy, NSSavePanel, and direct default-browser launch) are
    // available for the custom HTML image context menu.
    private static let imageContextScript = """
    (() => {
      if (location.origin !== 'http://127.0.0.1:\(port)') return;
      window.__orcNativeImageActions = true;
    })();
    """

    private func handleImageContextAction(_ action: String, url: URL, suggestedFilename: String, in window: NSWindow) {
        let filename = sanitizedImageFilename(suggestedFilename, url: url)
        switch action {
        case "openOriginal":
            guard url.scheme == "http" || url.scheme == "https" else { return }
            openExternalURL(url, serverPort: port)
        case "copyImageAddress":
            guard url.scheme == "http" || url.scheme == "https" else { return }
            copyContextImageAddress(url: url)
        case "copyImage":
            guard url.scheme == baseURL.scheme, url.host == baseURL.host, url.port == port else { return }
            copyContextImage(url: url, filename: filename)
        case "saveImage":
            guard url.scheme == baseURL.scheme, url.host == baseURL.host, url.port == port else { return }
            saveContextImageAs(url: url, filename: filename, in: window)
        default:
            break
        }
    }

    private func sanitizedImageFilename(_ suggestedFilename: String, url: URL) -> String {
        let candidate = suggestedFilename.isEmpty ? url.lastPathComponent : suggestedFilename
        let filename = (candidate as NSString).lastPathComponent
        return filename.isEmpty ? "Image" : filename
    }

    private func copyContextImage(url: URL, filename: String) {
        loadImageData(from: url) { data in
            if !ImageClipboard.write(data, filename: filename, to: .general) {
                NSSound.beep()
            }
        }
    }

    private func copyContextImageAddress(url: URL) {
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        pasteboard.declareTypes([.URL, .string], owner: nil)
        pasteboard.setString(url.absoluteString, forType: .URL)
        pasteboard.setString(url.absoluteString, forType: .string)
    }

    private func saveContextImageAs(url: URL, filename: String, in window: NSWindow) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { [weak self] response in
            guard response == .OK, let destination = panel.url else { return }
            self?.loadImageData(from: url) { data in
                do {
                    try data.write(to: destination, options: .atomic)
                } catch {
                    self?.showImageSaveError(error, in: window)
                }
            }
        }
    }

    private func loadImageData(from url: URL, completion: @escaping (Data) -> Void) {
        URLSession.shared.dataTask(with: url) { data, _, error in
            DispatchQueue.main.async {
                guard error == nil, let data = data, !data.isEmpty else {
                    NSSound.beep()
                    return
                }
                completion(data)
            }
        }.resume()
    }

    private func showImageSaveError(_ error: Error, in window: NSWindow) {
        let alert = NSAlert(error: error)
        alert.beginSheetModal(for: window, completionHandler: nil)
    }

    // MARK: Menu

    // No saved choice yet means the first close offers both actions.
    var quitOnLastClose: Bool? {
        get { UserDefaults.standard.object(forKey: "OrcQuitOnLastClose") as? Bool }
        set { UserDefaults.standard.set(newValue, forKey: "OrcQuitOnLastClose") }
    }

    @objc private func toggleQuitOnLastClose(_ sender: NSMenuItem) {
        quitOnLastClose = !(quitOnLastClose ?? false)
    }

    @objc private func toggleOpenAtLogin(_ sender: NSMenuItem) {
        guard #available(macOS 13, *) else {
            let alert = NSAlert()
            alert.messageText = "Open Orc at login"
            alert.informativeText = "Control-click Orc in the Dock and choose Options → Open at Login."
            alert.runModal()
            return
        }
        let service = SMAppService.mainApp
        do {
            switch service.status {
            case .enabled: try service.unregister()
            case .requiresApproval: SMAppService.openSystemSettingsLoginItems()
            default:
                try service.register()
                if service.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
            }
        } catch {
            let alert = NSAlert()
            alert.messageText = "Couldn’t change Open at Login"
            alert.informativeText = error.localizedDescription
            alert.runModal()
        }
    }

    func buildMainMenu() {
        let mainMenu = NSMenu()

        // App menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenuItem.submenu = appMenu
        appMenu.addItem(withTitle: "About Orc", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Settings…", action: #selector(AppDelegate.openSettings(_:)), keyEquivalent: ",")
        let projectSettings = appMenu.addItem(withTitle: "Project Settings…", action: #selector(AppDelegate.openProjectSettings(_:)), keyEquivalent: ",")
        projectSettings.keyEquivalentModifierMask = [.command, .shift]
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Open at Login", action: #selector(toggleOpenAtLogin(_:)), keyEquivalent: "")
        appMenu.addItem(withTitle: "Quit When Last Window Closes", action: #selector(toggleQuitOnLastClose(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Hide Orc", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit Orc", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        // File menu
        let fileMenuItem = NSMenuItem()
        mainMenu.addItem(fileMenuItem)
        let fileMenu = NSMenu(title: "File")
        fileMenuItem.submenu = fileMenu
        fileMenu.addItem(withTitle: "New Conversation", action: #selector(AppDelegate.openNewConversation(_:)), keyEquivalent: "n")
        let newWindow = fileMenu.addItem(withTitle: "New Window", action: #selector(AppDelegate.newWindow(_:)), keyEquivalent: "n")
        newWindow.keyEquivalentModifierMask = [.command, .shift]
        fileMenu.addItem(withTitle: "Switch Project…", action: #selector(AppDelegate.switchProject(_:)), keyEquivalent: "p")
        fileMenu.addItem(withTitle: "Choose Model…", action: #selector(AppDelegate.openModelPicker(_:)), keyEquivalent: "m")
        let fastMode = fileMenu.addItem(withTitle: "Toggle Fast Mode", action: #selector(AppDelegate.toggleFastMode(_:)), keyEquivalent: "f")
        fastMode.keyEquivalentModifierMask = [.command, .shift]


        // Edit menu
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenuItem.submenu = editMenu
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Command Palette…", action: #selector(AppDelegate.openCommandPalette(_:)), keyEquivalent: "k")
        editMenu.addItem(withTitle: "Find…", action: #selector(AppDelegate.findInArtifact(_:)), keyEquivalent: "f")

        // View menu
        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "View")
        viewMenuItem.submenu = viewMenu
        viewMenu.addItem(withTitle: "Reload", action: #selector(AppDelegate.reloadKeyWindow(_:)), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Actual Size", action: #selector(AppDelegate.actualSize(_:)), keyEquivalent: "0")
        viewMenu.addItem(withTitle: "Zoom In", action: #selector(AppDelegate.zoomIn(_:)), keyEquivalent: "+")
        // ⌘= is ⌘+ without Shift. A menu item has one key, so a hidden twin holds it.
        let zoomInUnshifted = viewMenu.addItem(withTitle: "Zoom In", action: #selector(AppDelegate.zoomIn(_:)), keyEquivalent: "=")
        zoomInUnshifted.isHidden = true
        zoomInUnshifted.allowsKeyEquivalentWhenHidden = true
        viewMenu.addItem(withTitle: "Zoom Out", action: #selector(AppDelegate.zoomOut(_:)), keyEquivalent: "-")
        let inspectElement = viewMenu.addItem(withTitle: "Inspect Element", action: #selector(AppDelegate.inspectElementInKeyWindow(_:)), keyEquivalent: "c")
        inspectElement.keyEquivalentModifierMask = [.command, .shift]
        viewMenu.addItem(withTitle: "Toggle Terminal", action: #selector(AppDelegate.toggleTerminal(_:)), keyEquivalent: "j")
        viewMenu.addItem(withTitle: "Toggle Side Panel", action: #selector(AppDelegate.toggleDiff(_:)), keyEquivalent: "b")
        viewMenu.addItem(withTitle: "Toggle Dictation", action: #selector(AppDelegate.toggleDictation(_:)), keyEquivalent: "d")
        viewMenu.addItem(withTitle: "Stop the Agent", action: #selector(AppDelegate.stopAgent(_:)), keyEquivalent: ".")

        // Window menu
        let windowMenuItem = NSMenuItem()
        mainMenu.addItem(windowMenuItem)
        let windowMenu = NSMenu(title: "Window")
        windowMenuItem.submenu = windowMenu
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "Close", action: #selector(AppDelegate.closeCurrentTab(_:)), keyEquivalent: "w")
        windowMenu.addItem(withTitle: "Show Orc", action: #selector(AppDelegate.showOrc(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "Next Window", action: #selector(AppDelegate.focusNextWindow(_:)), keyEquivalent: "`")
        // AppKit adds the tab items here itself: Merge All Windows joins them,
        // and Move Tab to New Window splits one out.
        NSApp.windowsMenu = windowMenu

        NSApp.mainMenu = mainMenu

        shortcutMenuItems = [
            "settings": appMenu.item(withTitle: "Settings…"),
            "projectSettings": appMenu.item(withTitle: "Project Settings…"),
            "newConversation": fileMenu.item(withTitle: "New Conversation"),
            "newWindow": newWindow,
            "nextWindow": windowMenu.item(withTitle: "Next Window"),
            "switchProject": fileMenu.item(withTitle: "Switch Project…"),
            "modelPicker": fileMenu.item(withTitle: "Choose Model…"),
            "fastMode": fastMode,
            "commandPalette": editMenu.item(withTitle: "Command Palette…"),
            "contentFind": editMenu.item(withTitle: "Find…"),
            "terminal": viewMenu.item(withTitle: "Toggle Terminal"),
            "sidePanel": viewMenu.item(withTitle: "Toggle Side Panel"),
            "dictation": viewMenu.item(withTitle: "Toggle Dictation"),
            "stopAgent": viewMenu.item(withTitle: "Stop the Agent"),
        ].compactMapValues { $0 }
        shortcutMenuDefaults = shortcutMenuItems.mapValues { ($0.keyEquivalent, $0.keyEquivalentModifierMask) }
    }

    // The page sends every item: a key to use, or null for none. "suspend"
    // clears them all while Settings records a shortcut, so the keys reach it.
    func applyMenuShortcuts(_ body: [String: Any]) {
        let suspend = body["action"] as? String == "suspend"
        let items = body["items"] as? [String: Any] ?? [:]
        for (id, item) in shortcutMenuItems {
            if suspend {
                item.keyEquivalent = ""
                continue
            }
            guard let value = items[id] else {
                if let original = shortcutMenuDefaults[id] {
                    item.keyEquivalent = original.key
                    item.keyEquivalentModifierMask = original.modifiers
                }
                continue
            }
            guard let binding = value as? [String: Any], let key = binding["key"] as? String, key.count == 1 else {
                item.keyEquivalent = ""
                continue
            }
            var modifiers: NSEvent.ModifierFlags = []
            for name in binding["modifiers"] as? [String] ?? [] {
                switch name {
                case "command": modifiers.insert(.command)
                case "control": modifiers.insert(.control)
                case "option": modifiers.insert(.option)
                case "shift": modifiers.insert(.shift)
                default: break
                }
            }
            item.keyEquivalent = key
            item.keyEquivalentModifierMask = modifiers
        }
    }
}

// MARK: - WKScriptMessageHandler

extension AppDelegate: WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let body = message.body as? [String: Any] else { return }
        if message.name == "orcDictation" {
            guard let target = orcWindow(sending: message, fromOrcItself: true) else { return }
            if body["action"] as? String == "start" {
                // One microphone: starting here stops the window that had it.
                if dictationWindow !== target { dictation?.cancel() }
                dictationWindow = target
            }
            if #available(macOS 26.0, *) {
                if body["action"] as? String == "start", !target.window.isVisible, let id = body["id"] as? String {
                    sendDictationEvent(["id": id, "state": "cancelled"])
                    return
                }
                if dictation == nil {
                    dictation = DesktopDictation { [weak self] payload in self?.sendDictationEvent(payload) }
                }
                dictation?.receive(body)
            } else if let id = body["id"] as? String {
                sendDictationEvent(["id": id, "state": "error", "message": "Dictation requires macOS 26 or later."])
            }
            return
        }
        if message.name == FeedbackRecorder.messageName {
            guard orcWindow(sending: message, fromOrcItself: true) != nil else { return }
            feedbackRecorder?.receive(body, fromBadge: false)
            return
        }
        if message.name == AppDelegate.shortcutsMessageName {
            guard orcWindow(sending: message) != nil else { return }
            applyMenuShortcuts(body)
            return
        }
        if message.name == AppDelegate.dockBadgeMessageName {
            guard orcWindow(sending: message) != nil else { return }
            NSApp.dockTile.badgeLabel = dockBadgeLabel(body["badge"])
            return
        }
        if message.name == AppDelegate.pickFolderMessageName {
            guard let target = orcWindow(sending: message, fromOrcItself: true) else { return }
            pickProjectFolder(for: target)
            return
        }
        if message.name == AppDelegate.pagePictureMessageName {
            guard let target = orcWindow(sending: message, fromOrcItself: true), let id = body["id"] as? String,
                  let x = body["x"] as? Double, let y = body["y"] as? Double,
                  let width = body["width"] as? Double, let height = body["height"] as? Double else { return }
            sendPagePicture(id: id, rect: CGRect(x: x, y: y, width: width, height: height), to: target.webView)
            return
        }
        if message.name == AppDelegate.windowMessageName {
            // A window on a linked computer has the same window commands, and
            // its page answers from that computer's own loopback port.
            let origin = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, let target = orcWindow(for: message.webView),
                  isOrcOrigin(origin) else { return }
            if body["action"] as? String == "watch" {
                guard let url = message.frameInfo.request.url, orcPageURL(url.absoluteString) != nil else { return }
            }
            receiveWindowMessage(body, from: target)
            return
        }
        if message.name == AppDelegate.zoomMessageName {
            let origin = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame,
                  orcWindow(for: message.webView) != nil || qaWindow(for: message.webView) != nil,
                  origin.protocol == baseURL.scheme, origin.host == baseURL.host, origin.port == port,
                  let action = body["action"] as? String else { return }
            changeZoom(action)
            return
        }
        if message.name == qaMessageName {
            receiveQAMessage(message, body: body)
            return
        }
        if message.name == pluginWindowMessageName {
            guard orcWindow(sending: message, fromOrcItself: true) != nil,
                  let id = body["id"] as? String, let url = body["url"] as? String else { return }
            openPluginWindow(id: id, url: url)
            return
        }
        if message.name == AppDelegate.downloadsMessageName {
            receiveDownloadMessage(message, body: body)
            return
        }
        if message.name == AppDelegate.floatingPanelMessageName {
            guard let target = orcWindow(sending: message, fromOrcItself: true) else { return }
            MainActor.assumeIsolated {
                if let id = body["id"] as? String {
                    let owner = floatingPanelWindows.object(forKey: id as NSString)
                    if body["action"] as? String == "show" {
                        if id == "orc-usage", let owner { closeUsagePanel(for: owner) }
                        floatingPanelWindows.setObject(target, forKey: id as NSString)
                    } else if id == "orc-usage", owner !== target { return }
                }
                handleFloatingPanelMessage(body)
            }
            return
        }
        guard message.name == AppDelegate.imageContextMessageName,
              let target = orcWindow(for: message.webView)
        else { return }
        let origin = message.frameInfo.securityOrigin
        guard origin.protocol == baseURL.scheme,
              origin.host == baseURL.host,
              origin.port == port,
              let action = body["action"] as? String,
              let urlString = body["url"] as? String,
              let url = URL(string: urlString)
        else { return }

        let filename = body["filename"] as? String ?? ""
        handleImageContextAction(action, url: url, suggestedFilename: filename, in: target.window)
    }

    /// This Mac's Orc or a linked computer's, by where the message came from.
    private func isOrcOrigin(_ origin: WKSecurityOrigin) -> Bool {
        orcPageURL("\(origin.protocol)://\(origin.host):\(origin.port)/") != nil
    }

    /// The Orc window that sent a message, when its own page on this Mac's Orc
    /// did. `fromOrcItself` also turns away Orc's other pages, such as a run's.
    private func orcWindow(sending message: WKScriptMessage, fromOrcItself: Bool = false) -> OrcWindow? {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, let target = orcWindow(for: message.webView),
              origin.protocol == baseURL.scheme, origin.host == baseURL.host, origin.port == port else { return nil }
        guard fromOrcItself else { return target }
        guard let path = message.frameInfo.request.url?.path, ["/", "/index.html"].contains(path) else { return nil }
        return target
    }
}

// MARK: - NSWindowDelegate

extension AppDelegate: NSWindowDelegate {
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard let target = orcWindows.first(where: { $0.window === sender }) else { return true }
        guard !target.closing, sender.attachedSheet == nil else { return false }
        target.cancelComputerSwitch()
        if orcWindows.count == 1, quitOnLastClose == nil {
            let alert = NSAlert()
            alert.messageText = "Keep Orc running when you close the last window?"
            alert.informativeText = "Click the Dock icon to bring the window back. Orc remembers your choice. You can change it in the Orc menu."
            alert.addButton(withTitle: "Keep Running")
            alert.addButton(withTitle: "Quit Orc")
            alert.addButton(withTitle: "Cancel")
            alert.beginSheetModal(for: sender) { [weak self] response in
                guard let self, response == .alertFirstButtonReturn || response == .alertSecondButtonReturn else { return }
                self.quitOnLastClose = response == .alertSecondButtonReturn
                // AppKit still has the sheet attached during this callback.
                DispatchQueue.main.async { _ = self.windowShouldClose(sender) }
            }
            return false
        }
        if dictationWindow === target { dictation?.cancel() }
        if orcWindows.count > 1 || quitOnLastClose == true {
            closeForGood(target)
            return false
        }
        notifyWindowQuiet(target)
        sender.orderOut(nil)
        return false
    }

    func windowDidMiniaturize(_ notification: Notification) {
        orcWindows.filter { $0.window === notification.object as? NSWindow }.forEach(notifyWindowQuiet)
        windowsChanged()
    }

    func windowDidDeminiaturize(_ notification: Notification) { windowsChanged() }

    func windowDidBecomeKey(_ notification: Notification) {
        guard let target = orcWindows.first(where: { $0.window === notification.object as? NSWindow }) else { return }
        makeCurrent(target)
        windowsChanged()
    }

    func windowDidMove(_ notification: Notification) { windowsChanged() }

    func windowDidResize(_ notification: Notification) { windowsChanged() }
}

// MARK: - WKNavigationDelegate

extension AppDelegate: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        // A reload (including after install), a transfer or an ordinary
        // navigation starts a new set of pages. Never resurrect an older UI.
        if let target = orcWindow(for: webView) {
            closeUsagePanel(for: target)
            target.forgetComputers()
        }
        if let dictationWindow, webView === dictationWindow.webView {
            dictation?.cancel()
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if orcWindow(for: webView) != nil { webView.reload(); return }
        for target in orcWindows {
            if target.opening?.view === webView { target.cancelComputerSwitch() }
            target.parked.removeAll { $0.view === webView }
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        // An inactive computer cannot open windows or start a download. A
        // parked page trying to reload is no longer a usable destination.
        if orcWindow(for: webView) == nil {
            if navigationAction.targetFrame == nil || navigationAction.shouldPerformDownload {
                return decisionHandler(.cancel)
            }
            if navigationAction.targetFrame?.isMainFrame == true,
               let target = orcWindows.first(where: { $0.parked.contains { $0.view === webView } }) {
                target.parked.removeAll { $0.view === webView }
                return decisionHandler(.cancel)
            }
        }
        // A target=_blank click inside the artifact iframe reaches navigation
        // policy first. Cancel after routing so the UI-delegate fallback cannot
        // turn one activation into a second open.
        if !navigationAction.shouldPerformDownload,
           routeNewWindowNavigation(
               navigationAction,
               in: webView,
               serverPort: port,
               openExternally: { openExternalURL($0, serverPort: port) }
           ) {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if navigationResponse.isForMainFrame, let target = orcWindows.first(where: { $0.opening?.view === webView }),
           (navigationResponse.response as? HTTPURLResponse)?.statusCode != 200 || !navigationResponse.canShowMIMEType {
            decisionHandler(.cancel)
            target.cancelComputerSwitch()
            return
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(
        _ webView: WKWebView,
        navigationAction: WKNavigationAction,
        didBecome download: WKDownload
    ) {
        download.delegate = self
    }

    func webView(
        _ webView: WKWebView,
        navigationResponse: WKNavigationResponse,
        didBecome download: WKDownload
    ) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if let target = orcWindows.first(where: { $0.opening?.view === webView }) {
            target.cancelComputerSwitch()
            return
        }
        guard let target = orcWindow(for: webView) else { return }
        // A start that already failed will not come up by waiting.
        guard daemonStartFailure == nil else { showLoadError(in: target); return }
        // The next try opens what this one was going to.
        if target.pendingFragment == nil {
            target.pendingFragment = target.shown.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.percentEncodedFragment }
        }
        if target.home != baseURL, target.loadRetryCount >= maxLinkedRetries {
            target.home = baseURL
            target.pendingFragment = nil
            target.loadRetryCount = 0
        }
        // A start still running counts no tries: a slow server is not a
        // failure while its process lives. With none running, nothing is
        // bringing the server up, so start it.
        if !daemonStarting {
            guard target.loadRetryCount < maxLoadRetries else { showLoadError(in: target); return }
            target.loadRetryCount += 1
            ensureDaemonRunning()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self, weak target] in
            guard let self, let target else { return }
            self.loadHome(in: target)
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        orcWindows.first(where: { $0.opening?.view === webView })?.cancelComputerSwitch()
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard let target = orcWindows.first(where: { $0.opening?.view === webView }) else { return }
        revealWhenPainted(webView, in: target)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let target = orcWindow(for: webView) else { return }
        target.loadRetryCount = 0
        target.uiLoaded = true
        // A window that switched computers stays on that one from then on.
        if let page = webView.url.flatMap({ orcPageURL($0.absoluteString) }) { target.home = orcHome(of: page) }
        if !target.isOpen { notifyWindowQuiet(target) }
        nameSoundWindow()
        sendWindowState(to: target)
        if let fragment = target.pendingFragment {
            target.pendingFragment = nil
            let escaped = fragment.replacingOccurrences(of: "'", with: "\\'")
            webView.evaluateJavaScript("location.hash = '#\(escaped)'", completionHandler: nil)
        }
    }
}

// Stderr of `orc-ui start`, filled from the pipe's handler queue.
final class DaemonOutput {
    private let lock = NSLock()
    private var data = Data()

    func append(_ chunk: Data) {
        lock.lock(); defer { lock.unlock() }
        // The tail is what explains a failure; a runaway writer cannot grow it.
        if data.count < 64 * 1024 { data.append(chunk) }
    }

    var text: String {
        lock.lock(); defer { lock.unlock() }
        return String(decoding: data, as: UTF8.self)
    }
}

// MARK: - WKDownloadDelegate

/// A download in flight: where it saves and the web view that asked for it.
final class PendingDownload {
    let destination: URL
    weak var source: WKWebView?

    init(destination: URL, source: WKWebView?) {
        self.destination = destination
        self.source = source
    }
}

/// A file name for a download: the page's suggestion without any folders.
func downloadFilename(_ suggested: String) -> String {
    let name = (suggested as NSString).lastPathComponent
    return name.isEmpty || name == "/" || name.hasPrefix(".") ? "Download" : name
}

/// The first free name in the folder, numbered as Safari numbers them:
/// "clip.mp4", then "clip 2.mp4", "clip 3.mp4"…
func uniqueDownloadURL(in folder: URL, filename: String, exists: (URL) -> Bool) -> URL {
    let first = folder.appendingPathComponent(filename)
    guard exists(first) else { return first }
    let ext = (filename as NSString).pathExtension
    let stem = (filename as NSString).deletingPathExtension
    var number = 2
    while true {
        let name = ext.isEmpty ? "\(stem) \(number)" : "\(stem) \(number).\(ext)"
        let candidate = folder.appendingPathComponent(name)
        if !exists(candidate) { return candidate }
        number += 1
    }
}

/// Fires an `orc-download` event on a page, the detail sent as JSON.
func downloadEventScript(_ payload: [String: Any]) -> String? {
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8) else { return nil }
    return "window.dispatchEvent(new CustomEvent('orc-download', {detail: \(json)}))"
}

// Orc.app saves every download straight into the Downloads folder of the Mac
// it runs on, which is the Mac in front of you even when its Orc is another
// Mac's over Orc Connect. The page that asked shows a notice, and the main
// window keeps it in the bell's list with Show in Finder.
extension AppDelegate: WKDownloadDelegate {
    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let filename = downloadFilename(suggestedFilename)
        func reject(_ message: String) {
            announceDownload(["state": "failed", "name": filename, "message": message], from: download.webView)
            completionHandler(nil)
        }
        if orcWindow(for: download.webView) != nil, let http = response as? HTTPURLResponse, http.statusCode >= 400 {
            reject(HTTPURLResponse.localizedString(forStatusCode: http.statusCode))
            return
        }
        guard let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first else {
            reject("Could not locate the Downloads folder.")
            return
        }
        let reserved = Set(pendingDownloads.values.map(\.destination.path))
        let destination = uniqueDownloadURL(in: folder, filename: filename) {
            reserved.contains($0.path) || FileManager.default.fileExists(atPath: $0.path)
        }
        pendingDownloads[ObjectIdentifier(download)] = PendingDownload(destination: destination, source: download.webView)
        completionHandler(destination)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let entry = pendingDownloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let path = entry.destination.path
        // The bell keeps at most 50 alerts, including downloads.
        savedDownloads = [path] + savedDownloads.prefix(49)
        UserDefaults.standard.set(savedDownloads, forKey: Self.downloadsKey)
        let size = (try? FileManager.default.attributesOfItem(atPath: path)[.size] as? NSNumber)?.intValue ?? 0
        announceDownload(
            ["state": "saved", "name": entry.destination.lastPathComponent, "path": path, "size": size],
            from: entry.source
        )
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        let entry = pendingDownloads.removeValue(forKey: ObjectIdentifier(download))
        if (error as NSError).domain == NSURLErrorDomain, (error as NSError).code == NSURLErrorCancelled { return }
        announceDownload(
            ["state": "failed", "name": entry?.destination.lastPathComponent ?? "The file", "message": error.localizedDescription],
            from: entry?.source ?? download.webView
        )
    }

    /// The window that asked for a file shows the notice. One on this Mac's Orc
    /// keeps the record in its bell too; when a linked computer's window or a QA
    /// window asked, the window in use on this Mac's Orc keeps it quietly.
    private func announceDownload(_ payload: [String: Any], from source: WKWebView?) {
        let asked = orcWindow(for: source)
        let here = asked.flatMap { showsThisMac($0) ? $0 : nil }
        var record = payload
        record["toast"] = source == nil || here != nil
        sendPageEvent("orc-download", record, to: (here ?? localWindow)?.webView)
        if let asked, here == nil {
            record["toast"] = true
            asked.send("orc-download", record)
        }
        guard let qaWindow = qaWindow(for: source),
              let script = downloadEventScript(payload) else { return }
        qaWindow.webView.evaluateJavaScript(script, completionHandler: nil)
    }

    /// Show in Finder, from any Orc window or a QA window's page, for a file
    /// Orc saved. A linked computer's page answers from its
    /// own loopback port, and the file is on this Mac all the same.
    func receiveDownloadMessage(_ message: WKScriptMessage, body: [String: Any]) {
        let origin = message.frameInfo.securityOrigin
        let fromQA = qaWindow(for: message.webView) != nil && origin.port == port
        guard message.frameInfo.isMainFrame, isOrcOrigin(origin),
              orcWindow(for: message.webView) != nil || fromQA,
              body["action"] as? String == "reveal",
              let path = body["path"] as? String, savedDownloads.contains(path) else { return }
        guard FileManager.default.fileExists(atPath: path) else {
            NSSound.beep()
            return
        }
        NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
    }
}

// MARK: - WKUIDelegate

extension AppDelegate: WKUIDelegate {
    // Keep the native new-window callback as a fallback for WebKit navigation
    // that does not pass through the navigation-policy callback above.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        routeNewWindowNavigation(
            navigationAction,
            in: webView,
            serverPort: port,
            openExternally: { openExternalURL($0, serverPort: port) }
        )
        return nil
    }

    // Without these, WKWebView answers every confirm() with false and drops
    // every alert() — which reads in the UI as a button that silently does
    // nothing (the Tickets Delete button, for one).
    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        presentPanel(on: webView, message: message, cancelButton: nil) { _ in
            completionHandler()
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        presentPanel(on: webView, message: message, cancelButton: "Cancel") { confirmed in
            completionHandler(confirmed)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let field = NSTextField(string: defaultText ?? "")
        field.frame = NSRect(x: 0, y: 0, width: 280, height: 24)
        let alert = NSAlert()
        alert.messageText = prompt
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        let finish = { (response: NSApplication.ModalResponse) in
            completionHandler(response == .alertFirstButtonReturn ? field.stringValue : nil)
        }
        guard let window = webView.window else { return finish(alert.runModal()) }
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        alert.beginSheetModal(for: window, completionHandler: finish)
    }

    /// An <input type="file"> in a page asks for files here.
    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        let finish = { (response: NSApplication.ModalResponse) in
            completionHandler(response == .OK ? panel.urls : nil)
        }
        guard let window = webView.window else { return finish(panel.runModal()) }
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        panel.beginSheetModal(for: window, completionHandler: finish)
    }

    // The completion handler must run exactly once on every path, or the page's
    // JavaScript stays suspended forever.
    private func presentPanel(
        on webView: WKWebView,
        message: String,
        cancelButton: String?,
        finish: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        if let cancelButton { alert.addButton(withTitle: cancelButton) }
        guard let window = webView.window else {
            return finish(alert.runModal() == .alertFirstButtonReturn)
        }
        // ⌘W can leave the last window loaded behind the Dock icon.
        // A sheet attached to a hidden window would never end,
        // and the page's JavaScript would block behind a dialog nobody can see.
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        alert.beginSheetModal(for: window) { response in
            finish(response == .alertFirstButtonReturn)
        }
    }
}

// MARK: - SSE Client

final class SSEClient: NSObject, URLSessionDataDelegate {
    let baseURL: URL
    weak var appDelegate: AppDelegate?
    var session: URLSession!
    var task: URLSessionDataTask?
    var buffer = Data()
    private var reconnecting = false

    init(baseURL: URL, appDelegate: AppDelegate) {
        self.baseURL = baseURL
        self.appDelegate = appDelegate
        super.init()
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = TimeInterval(Int.max)
        config.timeoutIntervalForResource = TimeInterval(Int.max)
        session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }

    func start() {
        buffer.removeAll()
        let url = baseURL.appendingPathComponent("api/events")
        var request = URLRequest(url: url)
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        task = session.dataTask(with: request)
        task?.resume()
    }

    func reconnect() {
        reconnecting = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
            self?.start()
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        // First bytes back after a drop prove the daemon is serving again — a
        // reload any earlier would just land on the unreachable error page.
        // The launch connection is not a reconnect and must not reload.
        if reconnecting {
            reconnecting = false
            appDelegate?.daemonDidRestart()
        }
        buffer.append(data)
        processBuffer()
    }

    func processBuffer() {
        // Split on newline bytes and decode per line — a malformed line can't
        // wedge the whole buffer, and a runaway line can't grow it unbounded.
        while let idx = buffer.firstIndex(of: 0x0A) {
            let lineData = buffer[buffer.startIndex..<idx]
            buffer.removeSubrange(buffer.startIndex...idx)
            if let line = String(data: lineData, encoding: .utf8) {
                handleLine(line)
            }
        }
        if buffer.count > 1_048_576 { buffer.removeAll() }
    }

    func handleLine(_ line: String) {
        if line.isEmpty { return }
        if line.hasPrefix(":") { return } // heartbeat
        guard line.hasPrefix("data: ") else { return }
        let jsonString = String(line.dropFirst("data: ".count))
        guard let jsonData = jsonString.data(using: .utf8) else { return }
        guard let payload = try? JSONSerialization.jsonObject(with: jsonData) as? [String: Any] else { return }
        guard let type = payload["type"] as? String else { return }

        switch type {
        case "navigate":
            let fragment = payload["fragment"] as? String ?? ""
            let auto = payload["auto"] as? Bool ?? false
            // Foregrounding is opt-in on daemon messages. Direct user paths
            // (orc:// links) call navigate() with its true default.
            let foreground = payload["foreground"] as? Bool ?? false
            // force: a duplicate forwarding a user-initiated orc:// link. It
            // just activated this instance, so bypass the active-app guard
            // below — otherwise the link focuses the app but never routes to
            // the run it was about.
            let force = payload["force"] as? Bool ?? false
            DispatchQueue.main.async {
                // The current page is sacred: auto (gate-driven) opens never
                // change it — foreground or background — so the app always
                // stays where the user left it (the run list surfaces new
                // gates instead). Explicit opens (browser handoff, CLI) still
                // navigate, but never while the user is actively in the app.
                // Forced forwards (orc:// links relayed from a duplicate)
                // always route.
                if !force && (auto || NSApp.isActive) { return }
                self.appDelegate?.navigate(toFragment: fragment, foreground: foreground)
            }
        default:
            break
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        reconnect()
    }
}

// MARK: - QA window

// A run's QA page (/qa/<runId>) gets a window of its own: the page draws the
// QA steps and reserves a rectangle for the selected browser tab. Each tab
// keeps its own WKWebView and history. The tabs use the default website data
// store so sign-ins persist. The page drives the pane through the
// orcQa message handler and hears back through orc-qa-browser events.

let qaMessageName = "orcQa"

/// Run ids become a URL path segment, so anything outside this set is ignored.
/// Checked per character: a regex `$` would also match before a final newline.
func isValidQARunID(_ value: String) -> Bool {
    let scalars = Array(value.unicodeScalars)
    guard let first = scalars.first, first.isASCII,
          CharacterSet.alphanumerics.contains(first) else { return false }
    return scalars.allSatisfy { scalar in
        scalar.isASCII && (CharacterSet.alphanumerics.contains(scalar) || "_.-".unicodeScalars.contains(scalar))
    }
}

func qaPageURL(runId: String, serverPort: Int) -> URL? {
    guard isValidQARunID(runId) else { return nil }
    return URL(string: "http://127.0.0.1:\(serverPort)/qa/\(runId)")
}

/// The pane only browses the web: http and https URLs with a host.
func qaPaneURL(_ value: String) -> URL? {
    guard let url = URL(string: value),
          let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
          let host = url.host, !host.isEmpty else { return nil }
    return url
}

/// The sizes ⌘+ and ⌘− step through, as in a browser.
let zoomLevels: [CGFloat] = [0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

/// The saved size, or the nearest one Orc offers. Nothing usable saved is 100%.
func storedZoomLevel(_ value: Any?) -> CGFloat {
    guard let saved = value as? Double, saved.isFinite, saved > 0 else { return 1 }
    return zoomLevels.min { abs($0 - CGFloat(saved)) < abs($1 - CGFloat(saved)) } ?? 1
}

/// The size after `in`, `out` or `reset`, which stays put at either end. Nil
/// for any other action.
func zoomLevelAfter(_ action: String, from level: CGFloat) -> CGFloat? {
    switch action {
    case "in": return zoomLevels.first { $0 > level } ?? level
    case "out": return zoomLevels.last { $0 < level } ?? level
    case "reset": return 1
    default: return nil
    }
}

/// Where the pane goes, from the rectangle the page reported in CSS px with
/// its origin top left, on a page drawn at `zoom`. AppKit's origin is bottom left, so y flips. Nil hides
/// the pane: not visible, bad numbers, or less than 40 px either way once
/// clipped to the content view.
func qaPaneFrame(_ body: [String: Any], contentSize: CGSize, zoom: Double = 1) -> CGRect? {
    guard body["visible"] as? Bool == true,
          let x = body["x"] as? Double, let y = body["y"] as? Double,
          let width = body["width"] as? Double, let height = body["height"] as? Double,
          [x, y, width, height].allSatisfy({ $0.isFinite }) else { return nil }
    let minimum = 40.0
    let bounds = CGRect(origin: .zero, size: contentSize)
    let frame = CGRect(x: x * zoom, y: Double(contentSize.height) - (y + height) * zoom, width: width * zoom, height: height * zoom)
        .intersection(bounds)
    guard !frame.isNull, frame.width >= minimum, frame.height >= minimum else { return nil }
    return frame
}

/// Points per CSS px in the pane. The tested page zooms with the page around
/// it, unless the `viewport` message gives a `layoutWidth`: a page beside its
/// design is laid out that many CSS px wide, however wide the pane is.
func qaPaneZoom(_ body: [String: Any], zoom: CGFloat) -> CGFloat {
    guard let layout = body["layoutWidth"] as? Double, layout.isFinite, layout > 0,
          let width = body["width"] as? Double, width.isFinite, width > 0 else { return zoom }
    return min(max(CGFloat(width / layout) * zoom, 0.1), 5)
}

/// A hole the page cuts in the pane, so its own controls floating over the
/// browser show and take the mouse there. One that does not `paint` stays
/// drawn by the pane and only lets the mouse through: Greg, whose face the
/// app draws on top (`QAGregOverlay`).
struct QACutout: Equatable {
    var rect: CGRect
    var radius: CGFloat
    var paint: Bool = true
    /// False for a label that only shows through, such as the inspector's
    /// tip or a measuring pill: the pointer stays on the page beneath it, so
    /// the page never loses the hover that put the label there.
    var hit: Bool = true

    /// In points, from CSS px on a page drawn at `zoom`.
    func scaled(by zoom: CGFloat) -> QACutout {
        QACutout(rect: rect.applying(CGAffineTransform(scaleX: zoom, y: zoom)), radius: radius * zoom, paint: paint, hit: hit)
    }
}

// Pins and labels the element inspector places over the pane are cutouts too.
let qaMaximumCutouts = 40

/// Cutouts from the page, in CSS px with the origin top left like the
/// viewport. Bad numbers and empty rects are skipped; a missing list clears.
func qaPaneCutouts(_ body: [String: Any]) -> [QACutout] {
    guard let rects = body["rects"] as? [Any] else { return [] }
    var cutouts: [QACutout] = []
    for case let item as [String: Any] in rects {
        guard cutouts.count < qaMaximumCutouts,
              let x = item["x"] as? Double, let y = item["y"] as? Double,
              let width = item["width"] as? Double, let height = item["height"] as? Double else { continue }
        let radius: Double
        if item["radius"] == nil {
            radius = 0
        } else if let value = item["radius"] as? Double {
            radius = value
        } else {
            continue
        }
        guard [x, y, width, height, radius].allSatisfy({ $0.isFinite }), width > 0, height > 0 else { continue }
        cutouts.append(QACutout(
            rect: CGRect(x: x, y: y, width: width, height: height),
            radius: min(max(radius, 0), min(width, height) / 2),
            paint: item["paint"] as? Bool != false,
            hit: item["hit"] as? Bool != false
        ))
    }
    return cutouts
}

/// Cutouts in the pane's own coordinates. The pane's frame is in AppKit
/// content coordinates (origin bottom left); a flipped pane counts y down
/// from its top. Cutouts that miss the pane are dropped; the rest keep their
/// full size so rounded corners stay round at the pane's edge.
func qaPaneLocalCutouts(_ cutouts: [QACutout], paneFrame: CGRect, contentHeight: CGFloat, flipped: Bool) -> [QACutout] {
    let bounds = CGRect(origin: .zero, size: paneFrame.size)
    return cutouts.compactMap { cutout in
        let rect = cutout.rect
        let y = flipped
            ? rect.minY - (contentHeight - paneFrame.maxY)
            : contentHeight - rect.maxY - paneFrame.minY
        let local = CGRect(x: rect.minX - paneFrame.minX, y: y, width: rect.width, height: rect.height)
        guard local.intersects(bounds) else { return nil }
        return QACutout(rect: local, radius: cutout.radius, paint: cutout.paint, hit: cutout.hit)
    }
}

func qaCutoutPath(_ cutout: QACutout) -> CGPath {
    CGPath(roundedRect: cutout.rect, cornerWidth: cutout.radius, cornerHeight: cutout.radius, transform: nil)
}

func qaCutoutsContain(_ cutouts: [QACutout], _ point: CGPoint) -> Bool {
    cutouts.contains { $0.hit && qaCutoutPath($0).contains(point) }
}

/// The cutouts with none over another, for macOS 12, whose paths cannot be
/// subtracted: the later of two keeps only the strips the earlier leaves it.
func qaApartCutouts(_ cutouts: [QACutout]) -> [QACutout] {
    cutouts.enumerated().flatMap { index, cutout -> [QACutout] in
        var parts = [cutout.rect]
        for earlier in cutouts[..<index] {
            parts = parts.flatMap { part -> [CGRect] in
                let shared = part.intersection(earlier.rect)
                guard !shared.isEmpty else { return [part] }
                return [
                    CGRect(x: part.minX, y: part.minY, width: part.width, height: shared.minY - part.minY),
                    CGRect(x: part.minX, y: shared.maxY, width: part.width, height: part.maxY - shared.maxY),
                    CGRect(x: part.minX, y: shared.minY, width: shared.minX - part.minX, height: shared.height),
                    CGRect(x: shared.maxX, y: shared.minY, width: part.maxX - shared.maxX, height: shared.height),
                ].filter { !$0.isEmpty }
            }
        }
        return parts == [cutout.rect] ? [cutout] : parts.map { QACutout(rect: $0, radius: 0) }
    }
}

/// What the pane still paints: its bounds less every painting cutout, filled
/// with the even-odd rule. Subtracting first keeps two overlapping cutouts
/// both open, which even-odd alone would paint back in.
func qaPaneMaskPath(bounds: CGRect, cutouts: [QACutout]) -> CGPath {
    let painting = cutouts.filter(\.paint)
    if #available(macOS 13.0, *) {
        let holes = CGMutablePath()
        painting.forEach { holes.addPath(qaCutoutPath($0)) }
        return CGPath(rect: bounds, transform: nil).subtracting(holes, using: .winding)
    }
    let path = CGMutablePath()
    path.addRect(bounds)
    qaApartCutouts(painting).forEach { path.addPath(qaCutoutPath($0)) }
    return path
}

/// The cutouts as the pane uses them. Greg's stops painting only while the
/// app draws his face over it; until his face has loaded, or when it never
/// does, he keeps a hole and the page's own Greg shows through it.
func qaPaneCutoutsDrawn(_ cutouts: [QACutout], faceShown: Bool) -> [QACutout] {
    faceShown ? cutouts : cutouts.map { QACutout(rect: $0.rect, radius: $0.radius, hit: $0.hit) }
}

/// Greg as the app draws him over the pane: where he sits, in CSS px with
/// the origin top left, his face, and his working dot's colours as `#rrggbb`
/// while he works with his card closed.
struct QAGreg: Equatable {
    var rect: CGRect
    var face: URL
    var dot: String?
    var dotRing: String?
}

/// Greg from a `cutouts` message, or nil when there is none or it is not one.
/// His face only loads from the QA page's own server.
func qaGreg(_ body: [String: Any], pageURL: URL) -> QAGreg? {
    guard let item = body["greg"] as? [String: Any],
          let x = item["x"] as? Double, let y = item["y"] as? Double,
          let width = item["width"] as? Double, let height = item["height"] as? Double,
          [x, y, width, height].allSatisfy({ $0.isFinite }), width > 0, height > 0,
          let raw = item["face"] as? String, let face = qaPaneURL(raw),
          face.scheme == pageURL.scheme, face.host == pageURL.host, face.port == pageURL.port else { return nil }
    let dot = qaColor(item["dot"]) == nil ? nil : item["dot"] as? String
    return QAGreg(
        rect: CGRect(x: x, y: y, width: width, height: height),
        face: face,
        dot: dot,
        dotRing: dot == nil || qaColor(item["dotRing"]) == nil ? nil : item["dotRing"] as? String
    )
}

/// A `#rrggbb` colour, or nil.
func qaColor(_ value: Any?) -> CGColor? {
    guard let text = value as? String, text.count == 7, text.hasPrefix("#"),
          text.dropFirst().allSatisfy({ $0.isHexDigit }),
          let rgb = UInt32(text.dropFirst(), radix: 16) else { return nil }
    let part = { (shift: UInt32) in CGFloat((rgb >> shift) & 0xff) / 255 }
    return CGColor(srgbRed: part(16), green: part(8), blue: part(0), alpha: 1)
}

/// Where his working dot sits in a box `size` big counted from the bottom
/// left, as the QA page draws it: 14 px round, 4 px from his top and 12 px
/// in from his right.
func qaGregDotFrame(_ size: CGSize) -> CGRect {
    CGRect(x: size.width - 12 - 14, y: size.height - 4 - 14, width: 14, height: 14)
}

enum QALinkDestination: Equatable {
    case stay
    case external(URL)
    case mainHash(String)
    case mainLoad(URL)
    case qaWindow(String)
}

/// The QA page never navigates away from itself. Its links go where the main
/// window would send them: the default browser, or Orc's main window.
func qaLinkDestination(_ url: URL, runId: String, serverPort: Int) -> QALinkDestination {
    let scheme = url.scheme?.lowercased() ?? ""
    if scheme == "about" { return .stay }
    guard scheme == "http" || scheme == "https" else { return .external(url) }
    if scheme == "http", url.host == "127.0.0.1", url.port == serverPort, url.path.hasPrefix("/qa/") {
        let other = String(url.path.dropFirst("/qa/".count))
        if other == runId { return .stay }
        if isValidQARunID(other) { return .qaWindow(other) }
    }
    if shouldOpenNewWindowURLExternally(url, serverPort: serverPort) { return .external(url) }
    if ["", "/", "/index.html"].contains(url.path) { return .mainHash(url.fragment ?? "") }
    return .mainLoad(url)
}

/// A fragment navigate(toFragment:) can carry: it splices the fragment into
/// a single-quoted script escaping only quotes, so anything that could end
/// that string or line is refused.
func isSafePendingFragment(_ fragment: String) -> Bool {
    !fragment.unicodeScalars.contains { scalar in
        scalar == "\\" || scalar == "'" || scalar.value < 0x20 || scalar.value == 0x7F
            || scalar == "\u{2028}" || scalar == "\u{2029}"
    }
}

/// Sets the main page's location.hash so the single-page app routes without a
/// reload. The hash travels as a JSON string, never spliced in raw.
func qaHashScript(_ hash: String) -> String? {
    let fragment = hash.hasPrefix("#") ? String(hash.dropFirst()) : hash
    guard let data = try? JSONSerialization.data(withJSONObject: "#" + fragment, options: .fragmentsAllowed),
          let literal = String(data: data, encoding: .utf8) else { return nil }
    return "location.hash = \(literal)"
}

func qaBrowserEventScript(_ detail: [String: Any]) -> String? {
    guard JSONSerialization.isValidJSONObject(detail),
          let data = try? JSONSerialization.data(withJSONObject: detail),
          let json = String(data: data, encoding: .utf8) else { return nil }
    return "window.dispatchEvent(new CustomEvent('orc-qa-browser', { detail: \(json) }))"
}

/// The page scripts app plugins add to the pane (ui/js/qa-plugins.js), or nil
/// for a message that is not a list of at most 16 non-empty scripts under
/// 1 MB each. An empty list removes them all.
func qaPageScripts(_ body: [String: Any]) -> [String]? {
    guard let rows = body["scripts"] as? [[String: Any]], rows.count <= 16 else { return nil }
    let sources = rows.compactMap { $0["source"] as? String }
    guard sources.count == rows.count,
          sources.allSatisfy({ !$0.isEmpty && $0.utf8.count <= 1_048_576 }) else { return nil }
    return sources
}

/// A press on a plugin's toolbar button: which plugin, which button, and the
/// button's middle in px from the pane's left edge. Ids are plugin ids.
func qaPluginPress(_ body: [String: Any]) -> (plugin: String, button: String, center: Double)? {
    func isIdentifier(_ value: String) -> Bool {
        let scalars = Array(value.unicodeScalars)
        guard let first = scalars.first, scalars.count <= 64, ("a"..."z").contains(first) else { return false }
        return scalars.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" }
    }
    guard let plugin = body["plugin"] as? String, isIdentifier(plugin),
          let button = body["button"] as? String, isIdentifier(button),
          let center = body["center"] as? Double, center.isFinite else { return nil }
    return (plugin, button, center)
}

/// Snapshots are scaled so the longer side is at most `maximumSide` pixels.
func qaSnapshotPixelSize(width: Int, height: Int, maximumSide: Int = 2000) -> (width: Int, height: Int) {
    let longer = max(width, height)
    guard longer > maximumSide, longer > 0 else { return (width, height) }
    let scale = Double(maximumSide) / Double(longer)
    return (max(1, Int((Double(width) * scale).rounded())), max(1, Int((Double(height) * scale).rounded())))
}

/// A picture of what a web view shows, or of `rect` in it. `rect` is in the
/// page's CSS px from the top left, which `scale` (the page's zoom) turns into
/// the view's own; the part outside the view is left out.
func takePagePicture(of webView: WKWebView, rect: CGRect?, scale: CGFloat,
                     _ completion: @escaping (NSImage?, String?) -> Void) {
    var configuration: WKSnapshotConfiguration?
    if let rect {
        let shown = rect.applying(CGAffineTransform(scaleX: scale, y: scale)).intersection(webView.bounds)
        guard !shown.isNull, shown.width >= 1, shown.height >= 1 else {
            completion(nil, "The element is outside the browser's view.")
            return
        }
        configuration = WKSnapshotConfiguration()
        configuration?.rect = shown
    }
    webView.takeSnapshot(with: configuration) { image, error in completion(image, error?.localizedDescription) }
}

func snapshotPNG(_ image: NSImage, maximumSide: Int = 2000) -> Data? {
    guard let source = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
    let size = qaSnapshotPixelSize(width: source.width, height: source.height, maximumSide: maximumSide)
    var output = source
    if size.width != source.width || size.height != source.height {
        guard let context = CGContext(
            data: nil, width: size.width, height: size.height, bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        context.interpolationQuality = .high
        context.draw(source, in: CGRect(x: 0, y: 0, width: size.width, height: size.height))
        guard let scaled = context.makeImage() else { return nil }
        output = scaled
    }
    return NSBitmapImageRep(cgImage: output).representation(using: .png, properties: [:])
}

// MARK: Element inspector

// The QA page's element inspector has an agent in the pane: a script the
// page hands the app, run in a content world of its own with the one message
// handler the pane has, so the tested page's scripts neither see it nor
// reach the app through it. The agent's messages go to the QA page as
// `inspector` events; the highlight it asks for is drawn by the app over the
// pane, as Greg is.

let qaInspectorMessageName = "orcQaInspector"
let qaInspectorMaximumShapes = 64

/// The agent's source from an `inspector-script` message: at most 1 MB. An
/// empty source removes the agent from pages loaded later.
func qaInspectorScript(_ body: [String: Any]) -> String? {
    guard let source = body["source"] as? String, source.utf8.count <= 1_048_576 else { return nil }
    return source
}

/// An agent message as the QA page hears it: the agent's own keys with
/// `type` set to `inspector`. Nil for anything but a JSON object with an
/// `event` string that serialises to at most 2 MB.
func qaInspectorEvent(_ body: Any) -> [String: Any]? {
    guard var detail = body as? [String: Any], detail["event"] is String,
          JSONSerialization.isValidJSONObject(detail),
          let data = try? JSONSerialization.data(withJSONObject: detail),
          data.count <= 2_097_152 else { return nil }
    detail["type"] = "inspector"
    return detail
}

/// A rectangle in CSS px from the page, or nil when a number is missing or
/// not finite or the rectangle is empty.
func qaInspectorRect(_ value: Any?) -> CGRect? {
    guard let item = value as? [String: Any],
          let x = item["x"] as? Double, let y = item["y"] as? Double,
          let width = item["width"] as? Double, let height = item["height"] as? Double,
          [x, y, width, height].allSatisfy({ $0.isFinite }), width > 0, height > 0 else { return nil }
    return CGRect(x: x, y: y, width: width, height: height)
}

/// A `#rrggbb` or `#rrggbbaa` colour, or nil.
func qaHexColor(_ value: Any?) -> CGColor? {
    guard let text = value as? String, text.count == 7 || text.count == 9, text.hasPrefix("#"),
          text.dropFirst().allSatisfy({ $0.isHexDigit }),
          let number = UInt32(text.dropFirst(), radix: 16) else { return nil }
    let rgba = text.count == 7 ? number << 8 | 0xff : number
    let part = { (shift: UInt32) in CGFloat((rgba >> shift) & 0xff) / 255 }
    return CGColor(srgbRed: part(24), green: part(16), blue: part(8), alpha: part(0))
}

let qaInspectorPaletteDefaults: [String: String] = [
    "content": "#78a9c26b",
    "padding": "#77b8b157",
    "border": "#e0e5e238",
    "margin": "#707a7329",
    "outline": "#78a9c2ff",
    "line": "#78a9c2ff",
]

/// The highlight's colours from an `inspector-palette` message's `colors`:
/// every name in the defaults, each the page's colour when it is a valid hex
/// colour and the default otherwise.
func qaInspectorPalette(_ value: Any?) -> [String: CGColor] {
    let colors = value as? [String: Any] ?? [:]
    return qaInspectorPaletteDefaults.reduce(into: [:]) { palette, entry in
        palette[entry.key] = qaHexColor(colors[entry.key]) ?? qaHexColor(entry.value)
    }
}

/// One mark of the highlight, in CSS px in the pane's viewport with the
/// origin top left.
enum QAInspectorShape: Equatable {
    /// Filled in the palette colour named `fill`: content, padding, border or margin.
    case box(CGRect, fill: String, radius: CGFloat)
    case outline(CGRect, dashed: Bool, radius: CGFloat)
    /// A measurement between two points, with a tick across each end.
    case line(CGPoint, CGPoint)
}

/// The shapes of an `overlay` message, in order. Unknown kinds, missing or
/// non-finite numbers and negative sizes are skipped; at most 64 are kept,
/// and a missing list clears the highlight.
func qaInspectorShapes(_ body: [String: Any]) -> [QAInspectorShape] {
    guard let items = body["shapes"] as? [Any] else { return [] }
    func numbers(_ item: [String: Any], _ keys: [String]) -> [Double]? {
        let values = keys.compactMap { item[$0] as? Double }
        guard values.count == keys.count, values.allSatisfy({ $0.isFinite }) else { return nil }
        return values
    }
    func box(_ item: [String: Any]) -> (CGRect, CGFloat)? {
        guard let v = numbers(item, ["x", "y", "width", "height"]), v[2] >= 0, v[3] >= 0 else { return nil }
        let radius: Double
        if item["radius"] == nil {
            radius = 0
        } else if let value = item["radius"] as? Double, value.isFinite {
            radius = value
        } else {
            return nil
        }
        let corner = min(max(radius, 0), min(v[2], v[3]) / 2.0)
        return (CGRect(x: v[0], y: v[1], width: v[2], height: v[3]), CGFloat(corner))
    }
    var shapes: [QAInspectorShape] = []
    for case let item as [String: Any] in items {
        guard shapes.count < qaInspectorMaximumShapes else { break }
        switch item["kind"] as? String {
        case "box":
            guard let fill = item["fill"] as? String, ["content", "padding", "border", "margin"].contains(fill),
                  let found = box(item) else { continue }
            shapes.append(.box(found.0, fill: fill, radius: found.1))
        case "outline":
            guard let found = box(item) else { continue }
            shapes.append(.outline(found.0, dashed: item["dashed"] as? Bool == true, radius: found.1))
        case "line":
            guard let v = numbers(item, ["x1", "y1", "x2", "y2"]) else { continue }
            shapes.append(.line(CGPoint(x: v[0], y: v[1]), CGPoint(x: v[2], y: v[3])))
        default:
            continue
        }
    }
    return shapes
}

/// A measurement line with a 7 px tick across each end. A line with no
/// length gets level ticks.
func qaInspectorLinePath(_ start: CGPoint, _ end: CGPoint) -> CGPath {
    let dx = end.x - start.x, dy = end.y - start.y
    let length = (dx * dx + dy * dy).squareRoot()
    // Unit normal, scaled to half a tick.
    let normal = length > 0 ? CGPoint(x: -dy / length * 3.5, y: dx / length * 3.5) : CGPoint(x: 3.5, y: 0)
    let path = CGMutablePath()
    path.move(to: start)
    path.addLine(to: end)
    for point in [start, end] {
        path.move(to: CGPoint(x: point.x - normal.x, y: point.y - normal.y))
        path.addLine(to: CGPoint(x: point.x + normal.x, y: point.y + normal.y))
    }
    return path
}

/// What a command's reply carries: the agent's answer as `result`, or an
/// `error`. `undefined` arrives as a nil inside `Any`, which bridges to null.
func qaInspectorReply(_ outcome: Result<Any, Error>) -> [String: Any] {
    switch outcome {
    case .success(let value):
        let result = value as AnyObject
        guard JSONSerialization.isValidJSONObject([result]) else {
            return ["error": "The inspector answered with something that is not JSON."]
        }
        return ["result": result]
    case .failure(let error):
        let exception = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
        return ["error": exception ?? error.localizedDescription]
    }
}

func qaShouldRouteEmbedded(body: [String: Any], activeRunId: String?) -> Bool {
    guard body["embedded"] as? Bool == true,
          let runId = body["runId"] as? String,
          isValidQARunID(runId),
          let activeRunId else { return false }
    return activeRunId == runId
}

extension AppDelegate {
    /// Every orcQa message: main frame on Orc's own origin, from the main web
    /// view or a QA window's page. The pane never registers the handler.
    func qaWindow(for webView: WKWebView?) -> QAWindowController? {
        webView.flatMap { sender in qaWindows.values.first { $0.webView === sender } }
    }

    func receiveQAMessage(_ message: WKScriptMessage, body: [String: Any]) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame,
              origin.protocol == baseURL.scheme, origin.host == baseURL.host, origin.port == port,
              let action = body["action"] as? String else { return }
        let qaWindow = qaWindow(for: message.webView)
        let host = orcWindow(for: message.webView)
        guard host != nil || qaWindow != nil else { return }
        switch action {
        case "open":
            guard let runId = body["runId"] as? String else { return }
            openQAWindow(runId: runId)
        case "open-run":
            guard let hash = body["hash"] as? String else { return }
            openRunInMainWindow(hash: hash)
        case "open-external":
            guard let raw = body["url"] as? String, let url = qaPaneURL(raw) else { return }
            openExternalURL(url, serverPort: port)
        case "swap":
            // Only a QA window swaps itself for another run's.
            guard let current = qaWindow, let runId = body["runId"] as? String else { return }
            swapQAWindow(current, to: runId)
        case "embed-close":
            guard let host,
                  qaShouldRouteEmbedded(body: body, activeRunId: host.embeddedQASession?.runId) else { return }
            closeEmbeddedQASession(in: host)
        default:
            // Embedded QA pane commands come only from the Orc window it is docked in, with the active runId.
            if let host, body["embedded"] as? Bool == true {
                guard let runId = body["runId"] as? String, isValidQARunID(runId) else { return }
                if host.embeddedQASession?.runId != runId {
                    // Only an explicit visible viewport or navigate starts a new embedded session;
                    // delayed hide/state callbacks for an old run never replace the active one.
                    guard action == "viewport" || action == "navigate",
                          (action != "viewport" || body["visible"] as? Bool == true) else { return }
                    openEmbeddedQASession(runId: runId, in: host)
                }
                host.embeddedQASession?.receive(action: action, body: body)
                return
            }
            // The pane's actions come only from that QA window's own page.
            qaWindow?.receive(action: action, body: body)
        }
    }

    func openEmbeddedQASession(runId: String, in host: OrcWindow) {
        guard let pageURL = qaPageURL(runId: runId, serverPort: port) else { return }
        if host.embeddedQASession?.runId == runId { return }
        closeEmbeddedQASession(in: host)
        let controller = QAWindowController(
            embeddedRunId: runId,
            pageURL: pageURL,
            hostWindow: host.window,
            hostWebView: host.webView,
            app: self
        ) { [weak host] closed in
            if host?.embeddedQASession === closed { host?.embeddedQASession = nil }
        }
        host.embeddedQASession = controller
    }

    func closeEmbeddedQASession(in host: OrcWindow, group: DispatchGroup? = nil) {
        guard let session = host.embeddedQASession else { return }
        host.embeddedQASession = nil
        session.tearDown(group: group)
    }

    func openQAWindow(runId: String) {
        guard let pageURL = qaPageURL(runId: runId, serverPort: port) else { return }
        NSApp.activate(ignoringOtherApps: true)
        if let existing = qaWindows[runId] {
            existing.window.makeKeyAndOrderFront(nil)
            return
        }
        let controller = QAWindowController(
            runId: runId,
            pageURL: pageURL,
            app: self,
            cascadeFrom: NSApp.keyWindow.flatMap { key in qaWindows.values.first { $0.window === key }?.window }
        ) { [weak self] closed in
            if self?.qaWindows[closed.runId] === closed { self?.qaWindows[closed.runId] = nil }
        }
        qaWindows[runId] = controller
        controller.window.makeKeyAndOrderFront(nil)
    }

    /// The QA window's switcher: another run's QA takes this window's place
    /// and size, and this one closes. A run whose window is already open
    /// comes forward instead, and this one stays.
    func swapQAWindow(_ current: QAWindowController, to runId: String) {
        guard runId != current.runId, qaPageURL(runId: runId, serverPort: port) != nil else { return }
        if let existing = qaWindows[runId] {
            NSApp.activate(ignoringOtherApps: true)
            existing.window.makeKeyAndOrderFront(nil)
            return
        }
        let frame = current.window.frame
        openQAWindow(runId: runId)
        qaWindows[runId]?.window.setFrame(frame, display: true)
        // After this message returns: closing tears down the web view that sent it.
        DispatchQueue.main.async { current.window.close() }
    }

    func openRunInMainWindow(hash: String) {
        guard let target = localWindow else { return }
        showWindow(target)
        guard target.uiLoaded, isLocalOrcPage(target.webView.url), let script = qaHashScript(hash) else {
            // The error page or a load in flight: navigate() keeps the
            // fragment, but only one its script splicing cannot break out of.
            let fragment = hash.hasPrefix("#") ? String(hash.dropFirst()) : hash
            if isSafePendingFragment(fragment) { navigate(toFragment: fragment) }
            return
        }
        target.window.makeFirstResponder(target.webView)
        target.webView.evaluateJavaScript(script, completionHandler: nil)
    }

    func openInMainWindow(_ url: URL) {
        guard let target = localWindow else { return }
        showWindow(target)
        target.webView.load(URLRequest(url: url))
    }

    /// Where a link goes from a window whose page never leaves.
    func follow(_ destination: QALinkDestination) {
        switch destination {
        case .stay: break
        case .external(let url): openExternalURL(url, serverPort: port)
        case .mainHash(let hash): openRunInMainWindow(hash: hash)
        case .mainLoad(let url): openInMainWindow(url)
        case .qaWindow(let runId): openQAWindow(runId: runId)
        }
    }

    /// Every window a page in a QA browser opened.
    var qaPopups: [QAPopup] {
        (orcWindows.compactMap(\.embeddedQASession) + qaWindows.values.sorted { $0.runId < $1.runId }).flatMap(\.popups)
    }

    // ⌘R reloads the key QA window's pane, or its page when no pane shows;
    // in the main window with a visible embedded QA pane, it reloads that pane.
    // A plugin's window reloads its own page, and so does a pop-up.
    @objc func reloadKeyWindow(_ sender: Any?) {
        if let popup = qaPopups.first(where: { $0.window === NSApp.keyWindow }) {
            popup.webView.reload()
            return
        }
        if let key = NSApp.keyWindow, let pluginWindow = pluginWindows.values.first(where: { $0.window === key }) {
            pluginWindow.reload()
            return
        }
        if let key = NSApp.keyWindow, let qaWindow = qaWindows.values.first(where: { $0.window === key }) {
            qaWindow.reloadFromMenu()
            return
        }
        if NSApp.keyWindow === window, let embedded = currentWindow?.embeddedQASession, embedded.hasVisiblePane {
            embedded.reloadFromMenu()
            return
        }
        reloadUI(sender)
    }

    var keyQAWindow: QAWindowController? {
        if let key = NSApp.keyWindow, let qaWindow = qaWindows.values.first(where: { $0.window === key }) {
            return qaWindow
        }
        if NSApp.keyWindow === window, let embedded = currentWindow?.embeddedQASession, embedded.hasVisiblePane {
            return embedded
        }
        return nil
    }

    // ⌘⇧C picks an element in the key QA window's browser. It is enabled
    // only there, so anywhere else the keys reach the page as before.
    @objc func inspectElementInKeyWindow(_ sender: Any?) {
        keyQAWindow?.inspectFromMenu()
    }

    func closeQAWindowsForTermination() {
        // The app exits right after this, so give the chat closes a moment
        // to leave; the server is local and answers fast.
        let closing = DispatchGroup()
        for host in orcWindows { closeEmbeddedQASession(in: host, group: closing) }
        for qaWindow in qaWindows.values { qaWindow.tearDown(group: closing) }
        _ = closing.wait(timeout: .now() + 0.5)
        qaWindows.removeAll()
        for host in orcWindows {
            host.webView.configuration.userContentController.removeScriptMessageHandler(forName: qaMessageName)
        }
    }
}

extension AppDelegate: NSMenuItemValidation {
    // Every other item stays enabled, as it was before this existed.
    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        if menuItem.action == #selector(toggleQuitOnLastClose(_:)) {
            menuItem.state = quitOnLastClose == true ? .on : .off
        }
        if menuItem.action == #selector(toggleOpenAtLogin(_:)) {
            if #available(macOS 13, *) {
                let status = SMAppService.mainApp.status
                menuItem.title = status == .requiresApproval ? "Approve Open at Login…" : "Open at Login"
                menuItem.state = status == .requiresApproval ? .mixed : (status == .enabled ? .on : .off)
            } else {
                menuItem.title = "Open at Login…"
            }
        }
        if menuItem.action == #selector(inspectElementInKeyWindow(_:)) { return keyQAWindow != nil }
        if menuItem.action == #selector(zoomIn(_:)) { return zoomLevelAfter("in", from: zoomLevel) != zoomLevel }
        if menuItem.action == #selector(zoomOut(_:)) { return zoomLevelAfter("out", from: zoomLevel) != zoomLevel }
        return true
    }
}

/// Hosts a tab's `QAPaneWebView` sized to the reserved browser pane rectangle.
/// WebKit inserts a docked Web Inspector as a sibling inside `pane.superview`
/// and resets `pane.frame` on attach/detach/close, so keeping `pane` inside
/// its own host keeps Web Inspector and the page confined to the pane.
/// The host neither paints nor takes the mouse inside the page's cutouts, so
/// AppKit hit-tests the page's web view beneath instead.
final class QAPaneHostView: NSView {
    // Host-local, in this view's bottom-left coordinates.
    var cutouts: [QACutout] = [] {
        didSet { if cutouts != oldValue { applyMask() } }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.masksToBounds = true
    }

    required init?(coder: NSCoder) { nil }

    override func hitTest(_ point: NSPoint) -> NSView? {
        // AppKit passes the point in the superview's coordinates.
        if !cutouts.isEmpty, let superview, qaCutoutsContain(cutouts, convert(point, from: superview)) {
            return nil
        }
        return super.hitTest(point)
    }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        if !cutouts.isEmpty { applyMask() }
    }

    private func applyMask() {
        qaApplyCutoutMask(self, cutouts)
    }
}

/// Masks a view's layer to `qaPaneMaskPath`: it paints everywhere but the
/// painting cutouts, given in the view's own bottom-left coordinates.
func qaApplyCutoutMask(_ view: NSView, _ cutouts: [QACutout]) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }
    guard cutouts.contains(where: \.paint) else {
        view.layer?.mask = nil
        return
    }
    view.wantsLayer = true
    guard let layer = view.layer else { return }
    let mask = layer.mask as? CAShapeLayer ?? CAShapeLayer()
    mask.frame = layer.bounds
    mask.isGeometryFlipped = false
    mask.fillRule = .evenOdd
    mask.path = qaPaneMaskPath(bounds: view.bounds, cutouts: cutouts)
    layer.mask = mask
}

final class QAPaneWebView: WKWebView {
    let host = QAPaneHostView(frame: .zero)
    var observations: [NSKeyValueObservation] = []
}

/// Greg's face, drawn by the app over the pane so the tested page shows
/// around him, as it does in a browser. It covers the pane exactly and clips
/// him to it. It never takes the mouse: the pane lets presses on him through
/// to the QA page, whose own Greg handles clicks, drags and keys.
final class QAGregOverlay: NSView {
    private let faceLayer = CALayer()
    private let dotLayer = CALayer()

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.masksToBounds = true
        faceLayer.contentsGravity = .resizeAspect
        faceLayer.isHidden = true
        // The page's drop-shadow(0 6px 10px rgb(0 0 0 / .35)).
        faceLayer.shadowColor = CGColor(gray: 0, alpha: 1)
        faceLayer.shadowOpacity = 0.35
        faceLayer.shadowRadius = 5
        faceLayer.shadowOffset = CGSize(width: 0, height: -6)
        dotLayer.borderWidth = 2
        dotLayer.cornerRadius = 7
        dotLayer.isHidden = true
        faceLayer.addSublayer(dotLayer)
        layer?.addSublayer(faceLayer)
    }

    required init?(coder: NSCoder) { nil }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    /// `rect` is in this view's coordinates; nil, or no face yet, hides him.
    func show(rect: CGRect?, face: NSImage?, dot: CGColor?, dotRing: CGColor?) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        guard let rect, let face else {
            faceLayer.isHidden = true
            return
        }
        faceLayer.isHidden = false
        faceLayer.frame = rect
        faceLayer.contentsScale = window?.backingScaleFactor ?? 2
        if faceLayer.contents as? NSImage !== face { faceLayer.contents = face }
        dotLayer.frame = qaGregDotFrame(rect.size)
        dotLayer.isHidden = dot == nil
        dotLayer.backgroundColor = dot
        dotLayer.borderColor = dotRing ?? dot
        // The page's dot pulses between 35% and full, once a second.
        if dot == nil || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            dotLayer.removeAnimation(forKey: "pulse")
        } else if dotLayer.animation(forKey: "pulse") == nil {
            let pulse = CABasicAnimation(keyPath: "opacity")
            pulse.fromValue = 0.35
            pulse.toValue = 1
            pulse.duration = 0.5
            pulse.autoreverses = true
            pulse.repeatCount = .infinity
            pulse.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            dotLayer.add(pulse, forKey: "pulse")
        }
    }
}

/// The element inspector's highlight, drawn by the app over the pane where
/// the agent in it asks. It covers the pane exactly, never takes the mouse,
/// and sits under Greg. It counts from the bottom left like the pane's host,
/// so it is masked by the same cutouts and the QA page's pins and labels
/// stay on top; the shapes, in CSS px from the top left, are flipped onto it.
final class QAInspectorOverlay: NSView {
    private var shapes: [QAInspectorShape] = []
    private var palette = qaInspectorPalette(nil)
    private var shapeLayers: [CAShapeLayer] = []
    /// Points per CSS px, the unit the shapes come in.
    var scale: CGFloat = 1 {
        didSet { if scale != oldValue, !shapes.isEmpty { redraw() } }
    }
    // Overlay-local, in this view's bottom-left coordinates.
    var cutouts: [QACutout] = [] {
        didSet { if cutouts != oldValue { qaApplyCutoutMask(self, cutouts) } }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.masksToBounds = true
    }

    required init?(coder: NSCoder) { nil }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        if !cutouts.isEmpty { qaApplyCutoutMask(self, cutouts) }
        // The flip counts from the top, so a new height moves every shape.
        if !shapes.isEmpty { redraw() }
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        if !shapes.isEmpty { redraw() }
    }

    func show(_ shapes: [QAInspectorShape]) {
        guard shapes != self.shapes else { return }
        self.shapes = shapes
        redraw()
    }

    func clear() { show([]) }

    func setPalette(_ palette: [String: CGColor]) {
        self.palette = palette
        if !shapes.isEmpty { redraw() }
    }

    private func redraw() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        shapeLayers.forEach { $0.removeFromSuperlayer() }
        shapeLayers.removeAll()
        guard let layer else { return }
        var flip = CGAffineTransform(a: scale, b: 0, c: 0, d: -scale, tx: 0, ty: bounds.height)
        for shape in shapes {
            let mark = CAShapeLayer()
            mark.frame = layer.bounds
            mark.contentsScale = window?.backingScaleFactor ?? 2
            mark.fillColor = nil
            switch shape {
            case .box(let rect, let fill, let radius):
                mark.path = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: &flip)
                mark.fillColor = palette[fill]
            case .outline(let rect, let dashed, let radius):
                mark.path = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: &flip)
                mark.strokeColor = palette["outline"]
                mark.lineWidth = 1.5
                mark.lineDashPattern = dashed ? [4, 3] : nil
            case .line(let start, let end):
                mark.path = qaInspectorLinePath(start, end).copy(using: &flip)
                mark.strokeColor = palette["line"]
                mark.lineWidth = 1
            }
            layer.addSublayer(mark)
            shapeLayers.append(mark)
        }
    }
}

/// Hands the inspector agent's messages to its window. The panes' content
/// controllers keep their handler alive; this keeps them from keeping the
/// window alive as well.
final class QAInspectorMessageProxy: NSObject, WKScriptMessageHandler {
    weak var controller: QAWindowController?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        controller?.receiveInspector(message)
    }
}

final class QAWindowController: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    static let autosaveName = "OrcQAWindow"
    private static let qaTabID = "qa"

    let runId: String
    let pageURL: URL
    let embedded: Bool
    let window: NSWindow
    let webView: WKWebView
    private var browserTabs: [String: QAPaneWebView] = [:]
    private var selectedBrowserTabID = QAWindowController.qaTabID
    private var pane: QAPaneWebView? { browserTabs[selectedBrowserTabID] }
    private var visiblePane: QAPaneWebView? {
        guard let pane, !pane.host.isHidden else { return nil }
        return pane
    }
    var hasVisiblePane: Bool { !closed && visiblePane != nil }
    // The windows the tested pages opened.
    private(set) var popups: [QAPopup] = []
    private unowned let app: AppDelegate
    private let onClose: (QAWindowController) -> Void
    // The last `viewport` message, kept until the pane exists. Like the
    // cutouts it is in CSS px, so a new zoom can place the pane again.
    private var viewport: [String: Any] = [:]
    private var zoom: CGFloat { webView.pageZoom }
    // The page's last cutouts, in its own coordinates, kept for a pane that
    // does not exist yet or moves later.
    private var cutouts: [QACutout] = []
    // Greg as the page last placed him, and his face once it has loaded.
    private var greg: QAGreg?
    private let gregOverlay = QAGregOverlay(frame: .zero)
    private var faceURL: URL?
    private var face: NSImage?
    private var titleObservation: NSKeyValueObservation?
    private var statePending = false
    private var closed = false
    // App plugins' page scripts run in a content world of their own: the
    // tested page's scripts can neither see nor call them.
    static let pluginWorld = WKContentWorld.world(name: "orc-qa-plugins")
    private var pageScripts: [String] = []
    // The element inspector's agent runs in a world of its own too, the only
    // one where the pane has a message handler.
    static let inspectorWorld = WKContentWorld.world(name: "orc-qa-inspector")
    private var inspectorScript = ""
    private let inspectorHandler = QAInspectorMessageProxy()
    private let inspectorOverlay = QAInspectorOverlay(frame: .zero)

    init(
        runId: String,
        pageURL: URL,
        app: AppDelegate,
        cascadeFrom: NSWindow?,
        onClose: @escaping (QAWindowController) -> Void
    ) {
        self.runId = runId
        self.pageURL = pageURL
        self.embedded = false
        self.app = app
        self.onClose = onClose
        let visible = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame
            ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1440, visible.width), height: min(900, visible.height))
        window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        // The controller owns the window; AppKit releasing it on close as well
        // would free it twice.
        window.isReleasedWhenClosed = false
        window.title = "QA"
        window.contentMinSize = NSSize(width: 900, height: 600)
        // A QA window belongs to its run, so it never joins Orc's own windows.
        window.tabbingMode = .disallowed

        let config = WKWebViewConfiguration.keyboardReachable()
        config.applicationNameForUserAgent = "OrcApp"
        config.userContentController.add(app, name: qaMessageName)
        config.userContentController.add(app, name: AppDelegate.downloadsMessageName)
        config.userContentController.add(app, name: AppDelegate.zoomMessageName)
        let container = NSView(frame: NSRect(origin: .zero, size: size))
        webView = WKWebView(frame: container.bounds, configuration: config)
        webView.pageZoom = app.zoomLevel
        webView.allowWebInspector()
        webView.autoresizingMask = [.width, .height]
        container.addSubview(webView)
        super.init()

        window.contentView = container
        window.delegate = self
        inspectorHandler.controller = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        titleObservation = webView.observe(\.title, options: [.initial, .new]) { [weak self] webView, _ in
            let title = webView.title ?? ""
            MainActor.assumeIsolated { self?.window.title = title.isEmpty ? "QA" : title }
        }

        restoreWindowFrame(window, autosaveName: Self.autosaveName) {
            if let cascadeFrom {
                self.window.setFrameTopLeftPoint(NSPoint(x: cascadeFrom.frame.minX + 24, y: cascadeFrom.frame.maxY - 24))
            }
        }
        webView.load(URLRequest(url: pageURL))
    }

    init(
        embeddedRunId runId: String,
        pageURL: URL,
        hostWindow: NSWindow,
        hostWebView: WKWebView,
        app: AppDelegate,
        onClose: @escaping (QAWindowController) -> Void
    ) {
        self.runId = runId
        self.pageURL = pageURL
        self.embedded = true
        self.window = hostWindow
        self.webView = hostWebView
        self.app = app
        self.onClose = onClose
        super.init()
        inspectorHandler.controller = self
    }

    func receive(action: String, body: [String: Any]) {
        guard !closed else { return }
        switch action {
        case "viewport":
            viewport = body
            placePane()
        case "cutouts":
            cutouts = qaPaneCutouts(body)
            greg = qaGreg(body, pageURL: pageURL)
            if let url = greg?.face { loadFace(url) }
            applyCutouts()
        case "select-browser-tab":
            guard let tabID = body["tabId"] as? String, !tabID.isEmpty else { return }
            selectBrowserTab(tabID)
        case "close-browser-tab":
            guard let tabID = body["tabId"] as? String else { return }
            closeBrowserTab(tabID)
        case "navigate":
            guard let raw = body["url"] as? String, let url = qaPaneURL(raw) else { return }
            let pane = ensurePane()
            if pane.url?.absoluteString == url.absoluteString, !pane.isLoading {
                // A reloaded page asks again; it still needs to hear the state.
                scheduleState()
                return
            }
            pane.load(URLRequest(url: url))
        case "back": pane?.goBack()
        case "forward": pane?.goForward()
        case "reload": pane?.reload()
        case "snapshot":
            guard let requestId = body["requestId"] as? String else { return }
            snapshot(requestId: requestId)
        case "copy-screenshot":
            copyScreenshot()
        case "devtools":
            pane?.toggleWebInspectorWindow()
        case "page-scripts":
            guard let scripts = qaPageScripts(body), scripts != pageScripts else { return }
            pageScripts = scripts
            for pane in browserTabs.values {
                installPageScripts(pane.configuration.userContentController)
                // A page already loaded ran with the old scripts.
                if pane.url != nil { pane.reload() }
            }
        case "plugin-button":
            guard let press = qaPluginPress(body) else { return }
            pressPluginButton(press)
        case "inspector-script":
            guard let source = qaInspectorScript(body), source != inspectorScript else { return }
            inspectorScript = source
            for pane in browserTabs.values {
                installPageScripts(pane.configuration.userContentController)
                // A page already loaded gets the agent now, without a reload.
                if !source.isEmpty, pane.url != nil {
                    pane.evaluateJavaScript(source, in: nil, in: Self.inspectorWorld, completionHandler: nil)
                }
            }
        case "inspector":
            guard let command = body["command"] as? [String: Any] else { return }
            runInspectorCommand(command)
        case "inspector-palette":
            inspectorOverlay.setPalette(qaInspectorPalette(body["colors"]))
        case "element-snapshot":
            guard let requestId = body["requestId"] as? String else { return }
            guard let rect = qaInspectorRect(body["rect"]) else {
                send(["type": "element-snapshot", "requestId": requestId,
                      "error": "The element has no area to capture."])
                return
            }
            snapshot(requestId: requestId, type: "element-snapshot", rect: rect, maximumSide: 1200)
        default: break
        }
    }

    // ⌘⇧C: the QA page starts or stops picking an element.
    func inspectFromMenu() {
        send(["type": "inspector-shortcut"])
    }

    // MARK: Element inspector

    /// An agent message from the page showing in the browser goes to the QA
    /// page; an `overlay` one is drawn over the pane as well. Its good shapes
    /// are drawn even when a NaN keeps the message itself from the page.
    func receiveInspector(_ message: WKScriptMessage) {
        guard !closed, let pane = visiblePane, message.webView === pane, message.frameInfo.isMainFrame,
              let body = message.body as? [String: Any], let event = body["event"] as? String else { return }
        if event == "overlay" {
            inspectorOverlay.show(qaInspectorShapes(body))
        }
        // Annotate's click landed in the pane, which took the keyboard; the
        // note box it opens is the QA page's, so the typing goes there.
        if event == "annotate" { window.makeFirstResponder(webView) }
        if var detail = qaInspectorEvent(body) {
            detail["tabId"] = selectedBrowserTabID
            send(detail)
        }
    }

    // A command with an id gets exactly one reply: the agent's answer, or an
    // error when there is no page, the agent throws or answers with non-JSON.
    private func runInspectorCommand(_ command: [String: Any]) {
        let id = command["id"] as? String
        let reply = { [weak self] (outcome: [String: Any]) -> Void in
            guard let self, let id else { return }
            var detail = outcome
            detail["type"] = "inspector"
            detail["event"] = "reply"
            detail["id"] = id
            self.send(detail)
        }
        guard let pane = visiblePane, pane.url != nil else {
            reply(["error": "No page is showing in the browser."])
            return
        }
        pane.callAsyncJavaScript(
            "return globalThis.__orcInspector ? globalThis.__orcInspector.command(command) : null",
            arguments: ["command": command],
            in: nil,
            in: Self.inspectorWorld
        ) { result in
            MainActor.assumeIsolated { reply(qaInspectorReply(result)) }
        }
    }

    // The pane's one message handler, in the inspector's world only: the
    // tested page's own scripts can neither see nor call it.
    private func attachInspector(_ controller: WKUserContentController) {
        controller.add(inspectorHandler, contentWorld: Self.inspectorWorld, name: qaInspectorMessageName)
    }

    func reloadFromMenu() {
        if let pane = visiblePane {
            pane.reload()
        } else if embedded {
            return
        } else if webView.url?.path == pageURL.path {
            webView.reload()
        } else {
            webView.load(URLRequest(url: pageURL))
        }
    }

    // MARK: Pane

    private func selectBrowserTab(_ tabID: String) {
        if tabID != selectedBrowserTabID {
            if let pane { hidePane(pane) }
            selectedBrowserTabID = tabID
            placePane()
        }
        scheduleState()
    }

    private func closeBrowserTab(_ tabID: String) {
        guard tabID != Self.qaTabID else { return }
        if tabID == selectedBrowserTabID { selectBrowserTab(Self.qaTabID) }
        if let pane = browserTabs.removeValue(forKey: tabID) { removePane(pane) }
    }

    private func ensurePane() -> QAPaneWebView {
        if let pane { return pane }
        let config = WKWebViewConfiguration.keyboardReachable()
        // Cookies persist with the app, so a sign-in survives the window.
        // No OrcApp user agent and no Orc handlers: the page in here is just a
        // page, and must not reach the app.
        config.websiteDataStore = .default()
        installPageScripts(config.userContentController)
        attachInspector(config.userContentController)
        let pane = QAPaneWebView(frame: .zero, configuration: config)
        pane.pageZoom = zoom
        pane.allowWebInspector()
        pane.allowsBackForwardNavigationGestures = true
        pane.navigationDelegate = self
        pane.uiDelegate = self
        pane.autoresizingMask = [.width, .height]
        pane.host.isHidden = true
        pane.host.addSubview(pane)
        window.contentView?.addSubview(pane.host, positioned: .above, relativeTo: webView)
        let changed: (QAPaneWebView) -> Void = { [weak self] pane in
            MainActor.assumeIsolated {
                guard let self, pane === self.pane else { return }
                self.scheduleState()
            }
        }
        pane.observations = [
            pane.observe(\.url) { pane, _ in changed(pane) },
            pane.observe(\.title) { pane, _ in changed(pane) },
            pane.observe(\.isLoading) { pane, _ in changed(pane) },
            pane.observe(\.canGoBack) { pane, _ in changed(pane) },
            pane.observe(\.canGoForward) { pane, _ in changed(pane) },
        ]
        browserTabs[selectedBrowserTabID] = pane
        placePane()
        return pane
    }

    // Plugin scripts and the inspector's agent, rebuilt together: a content
    // controller can only drop every user script at once.
    private func installPageScripts(_ controller: WKUserContentController) {
        controller.removeAllUserScripts()
        for source in pageScripts {
            controller.addUserScript(WKUserScript(
                source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Self.pluginWorld))
        }
        if !inspectorScript.isEmpty {
            controller.addUserScript(WKUserScript(
                source: inspectorScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Self.inspectorWorld))
        }
    }

    // Calls the handler the plugin's page script registered for the button,
    // and tells the page whether the plugin's panel is now open.
    private func pressPluginButton(_ press: (plugin: String, button: String, center: Double)) {
        let tabID = selectedBrowserTabID
        let answer = { [weak self] (open: Bool) -> Void in
            self?.send(["type": "plugin-button", "tabId": tabID,
                        "plugin": press.plugin, "button": press.button, "open": open])
        }
        guard let pane = visiblePane, pane.url != nil else {
            answer(false)
            return
        }
        pane.callAsyncJavaScript(
            "return window.__orcQa ? window.__orcQa.press(plugin, button, { center: center }) : null",
            arguments: ["plugin": press.plugin, "button": press.button, "center": press.center],
            in: nil,
            in: Self.pluginWorld
        ) { [weak self, weak pane] result in
            MainActor.assumeIsolated {
                guard let self, let pane, pane === self.visiblePane else { return }
                answer((try? result.get()) as? Bool ?? false)
            }
        }
    }

    /// The tested page zooms with the page around it, so a CSS px is the same
    /// size in both; placing the pane again gives one beside a design its own.
    func setZoom(_ level: CGFloat) {
        guard !closed else { return }
        webView.pageZoom = level
        for pane in browserTabs.values { pane.show(at: level) }
        for popup in popups { popup.webView.pageZoom = level }
        placePane()
    }

    private func placePane() {
        guard let pane else { return }
        guard let paneFrame = qaPaneFrame(
            viewport, contentSize: window.contentView?.bounds.size ?? .zero, zoom: Double(zoom)
        ) else {
            hidePane(pane)
            return
        }
        let paneZoom = qaPaneZoom(viewport, zoom: zoom)
        pane.show(at: paneZoom, asLaidOut: viewport["layoutWidth"] != nil)
        pane.host.frame = paneFrame
        pane.host.isHidden = false
        if gregOverlay.superview == nil {
            window.contentView?.addSubview(gregOverlay, positioned: .above, relativeTo: pane.host)
        }
        gregOverlay.frame = paneFrame
        gregOverlay.isHidden = false
        // The highlight goes over the pane and under Greg.
        if inspectorOverlay.superview == nil {
            window.contentView?.addSubview(inspectorOverlay, positioned: .below, relativeTo: gregOverlay)
        }
        inspectorOverlay.frame = paneFrame
        inspectorOverlay.scale = paneZoom
        inspectorOverlay.isHidden = false
        applyCutouts()
    }

    private func hidePane(_ pane: QAPaneWebView) {
        if let responder = window.firstResponder as? NSView, responder.isDescendant(of: pane.host) {
            window.makeFirstResponder(webView)
        }
        pane.host.isHidden = true
        gregOverlay.isHidden = true
        gregOverlay.removeFromSuperview()
        inspectorOverlay.clear()
        inspectorOverlay.isHidden = true
        inspectorOverlay.removeFromSuperview()
    }

    // Cutouts follow the page, so they move into pane coordinates each time
    // the pane moves. Greg moves with them: his face is drawn over the pane
    // where the page lets presses through to its own Greg.
    private func applyCutouts() {
        guard let pane else { return }
        let contentHeight = window.contentView?.bounds.height ?? 0
        let spot = greg.flatMap { greg in
            qaPaneLocalCutouts(
                [QACutout(rect: greg.rect, radius: 0).scaled(by: zoom)],
                paneFrame: gregOverlay.frame,
                contentHeight: contentHeight,
                flipped: gregOverlay.isFlipped
            ).first?.rect
        }
        let shownFace = greg?.face == faceURL ? face : nil
        let drawn = qaPaneCutoutsDrawn(cutouts, faceShown: spot != nil && shownFace != nil).map { $0.scaled(by: zoom) }
        pane.host.cutouts = qaPaneLocalCutouts(
            drawn,
            paneFrame: pane.host.frame,
            contentHeight: contentHeight,
            flipped: pane.host.isFlipped
        )
        // The QA page's pins and labels show through the highlight as well.
        inspectorOverlay.cutouts = qaPaneLocalCutouts(
            drawn,
            paneFrame: inspectorOverlay.frame,
            contentHeight: contentHeight,
            flipped: inspectorOverlay.isFlipped
        )
        gregOverlay.show(
            rect: spot,
            face: shownFace,
            dot: qaColor(greg?.dot),
            dotRing: qaColor(greg?.dotRing)
        )
    }

    // The face changes with the theme, so it loads once per address; a
    // later address wins over one still loading. One that fails is not asked
    // for again until the page reloads, and Greg keeps his hole meanwhile.
    private func loadFace(_ url: URL) {
        guard url != faceURL else { return }
        faceURL = url
        face = nil
        URLSession.shared.dataTask(with: url) { [weak self] data, response, _ in
            let ok = (response as? HTTPURLResponse)?.statusCode == 200
            let image = ok ? data.flatMap { NSImage(data: $0) } : nil
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard let self, !self.closed, self.faceURL == url else { return }
                    self.face = image
                    self.applyCutouts()
                }
            }
        }.resume()
    }

    // KVO fires several times per load step; the page hears once per turn.
    private func scheduleState() {
        guard !statePending, !closed else { return }
        statePending = true
        DispatchQueue.main.async { [weak self] in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.statePending = false
                self.sendState()
            }
        }
    }

    private func sendState() {
        guard !closed else { return }
        send([
            "type": "state",
            "tabId": selectedBrowserTabID,
            "url": pane?.url?.absoluteString ?? "",
            "title": pane?.title ?? "",
            "canGoBack": pane?.canGoBack ?? false,
            "canGoForward": pane?.canGoForward ?? false,
            "loading": pane?.isLoading ?? false,
        ])
    }

    // The detail is JSON from JSONSerialization, and only the QA page itself
    // (or the main shell host for an embedded session) hears it.
    private func send(_ detail: [String: Any]) {
        guard !closed else { return }
        var payload = detail
        if embedded {
            guard webView.url?.host == pageURL.host, webView.url?.port == pageURL.port else { return }
            payload["runId"] = runId
        } else {
            guard webView.url?.path == pageURL.path, webView.url?.port == pageURL.port else { return }
        }
        guard let script = qaBrowserEventScript(payload) else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    // Every request gets exactly one answer, an image or an error. An element
    // snapshot crops to the element's rect and answers as `element-snapshot`.
    private func snapshot(requestId: String, type: String = "snapshot", rect: CGRect? = nil, maximumSide: Int = 2000) {
        capturePane(rect: rect) { [weak self] image, error in
            guard let self else { return }
            guard let image, let png = snapshotPNG(image, maximumSide: maximumSide) else {
                self.send(["type": type, "requestId": requestId,
                           "error": error ?? "The page could not be captured."])
                return
            }
            self.send([
                "type": type,
                "requestId": requestId,
                "dataUrl": "data:image/png;base64," + png.base64EncodedString(),
            ])
        }
    }

    private func copyScreenshot() {
        capturePane { [weak self] image, error in
            guard let self else { return }
            var detail: [String: Any] = ["type": "copy-screenshot"]
            if let image {
                let pasteboard = NSPasteboard.general
                pasteboard.clearContents()
                if !pasteboard.writeObjects([image]) {
                    detail["error"] = "The screenshot could not be copied."
                }
            } else {
                detail["error"] = error ?? "The page could not be captured."
            }
            self.send(detail)
        }
    }

    // `rect` is in CSS px from the pane's top left, which the zoom turns into the
    // web view's own (flipped) coordinates; the part outside the pane is left out.
    private func capturePane(rect: CGRect? = nil, _ completion: @escaping (NSImage?, String?) -> Void) {
        guard let pane = visiblePane, pane.url != nil else {
            completion(nil, "No page is showing in the browser.")
            return
        }
        takePagePicture(of: pane, rect: rect, scale: inspectorOverlay.scale) { [weak self, weak pane] image, error in
            guard let self, !self.closed else { return }
            guard let pane, pane === self.visiblePane else {
                completion(nil, "The browser tab changed before the page could be captured.")
                return
            }
            completion(image, error)
        }
    }

    // MARK: Closing

    func windowWillClose(_ notification: Notification) {
        tearDown()
        onClose(self)
    }

    /// Drops observers, delegates and the message handler, and frees the panes.
    /// Safe to call twice: quitting tears down windows that may close later.
    /// Quitting passes a group so it can wait briefly for the chat to close.
    func tearDown(group: DispatchGroup? = nil) {
        guard !closed else { return }
        closed = true
        closeChat(group: group)
        titleObservation?.invalidate()
        titleObservation = nil
        for popup in popups { popup.close() }
        browserTabs.values.forEach(removePane)
        browserTabs.removeAll()
        gregOverlay.removeFromSuperview()
        inspectorOverlay.clear()
        inspectorOverlay.removeFromSuperview()
        if embedded {
            if let responder = window.firstResponder as? NSView, responder.isDescendant(of: window.contentView ?? webView), responder !== webView {
                window.makeFirstResponder(webView)
            }
            return
        }
        webView.stopLoading()
        webView.configuration.userContentController.removeScriptMessageHandler(forName: qaMessageName)
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
    }

    private func removePane(_ pane: QAPaneWebView) {
        // Added in the inspector's world, so only removed by naming it.
        pane.configuration.userContentController.removeScriptMessageHandler(
            forName: qaInspectorMessageName, contentWorld: Self.inspectorWorld)
        pane.closeWebInspector()
        pane.observations.forEach { $0.invalidate() }
        pane.observations.removeAll()
        pane.navigationDelegate = nil
        pane.uiDelegate = nil
        pane.stopLoading()
        pane.removeFromSuperview()
        pane.host.removeFromSuperview()
    }

    // The window's chat with Greg is throwaway, so the server deletes it when
    // the window goes. An older server answers 404, which is fine.
    private func closeChat(group: DispatchGroup?) {
        guard let url = URL(string: "http://127.0.0.1:\(port)/runs/\(runId)/qa/chat") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 2.0
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["action": "close"])
        group?.enter()
        URLSession.shared.dataTask(with: request) { _, _, _ in group?.leave() }.resume()
    }

    // MARK: Navigation

    private func popup(for webView: WKWebView) -> QAPopup? {
        popups.first { $0.webView === webView }
    }

    /// The page showing in the browser, or one of its pop-ups: a page in a
    /// tab behind may not put a window or a dialog in front of the tester.
    private func isShowing(_ source: WKWebView) -> Bool {
        !closed && (source === visiblePane || popup(for: source) != nil)
    }

    /// WebKit loads the address into the web view this returns.
    private func openPopup(
        _ url: URL?, from source: WKWebView, configuration: WKWebViewConfiguration, features: WKWindowFeatures
    ) -> WKWebView? {
        guard isShowing(source), qaPopupOpens(url) else { return nil }
        let popup = QAPopup(configuration: configuration, features: features, opener: source, zoom: zoom) { [weak self] closed in
            self?.popups.removeAll { $0 === closed }
        }
        popup.webView.navigationDelegate = self
        popup.webView.uiDelegate = self
        popups.append(popup)
        popup.window.makeKeyAndOrderFront(nil)
        return popup.webView
    }

    func webViewDidClose(_ webView: WKWebView) {
        popup(for: webView)?.close()
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if webView !== self.webView {
            // The highlight belongs to the page that is going.
            if navigationAction.targetFrame?.isMainFrame == true, webView === visiblePane {
                inspectorOverlay.clear()
            }
            // Opening a pop-up again by its name loads into the window already
            // there, which may be behind this one.
            if let popup = popup(for: webView), navigationAction.targetFrame?.isMainFrame == true,
               navigationAction.sourceFrame.webView !== webView {
                popup.window.makeKeyAndOrderFront(nil)
            }
            // An allowed new-window request goes on to createWebViewWith.
            decisionHandler(navigationAction.shouldPerformDownload ? .cancel : .allow)
            return
        }
        // The QA page: subframes load as usual; the page itself never leaves.
        let opensWindow = navigationAction.targetFrame == nil
        guard opensWindow || navigationAction.targetFrame?.isMainFrame == true,
              let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        // A download link on Orc's own server (a step's clip, the walkthrough
        // film) saves through the app, like the main window's.
        if navigationAction.shouldPerformDownload, url.scheme == "http", url.host == "127.0.0.1", url.port == port {
            decisionHandler(.download)
            return
        }
        let destination = qaLinkDestination(url, runId: runId, serverPort: port)
        if destination == .stay, !opensWindow, !navigationAction.shouldPerformDownload {
            decisionHandler(.allow)
            return
        }
        app.follow(destination)
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        // The QA page's downloads save through the app; a file the tested
        // page cannot show is dropped, with the window opened only for it.
        if navigationResponse.canShowMIMEType {
            decisionHandler(.allow)
        } else {
            decisionHandler(webView === self.webView ? .download : .cancel)
            if let popup = popup(for: webView), webView.backForwardList.currentItem == nil {
                DispatchQueue.main.async { popup.close() }
            }
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = app
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = app
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if webView === visiblePane { inspectorOverlay.clear() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard !closed else { return }
        webView.reload()
    }

    // A reloaded QA page has no Greg or card until it says where they are,
    // and asks for his face afresh.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard webView === self.webView, !closed else { return }
        cutouts = []
        greg = nil
        faceURL = nil
        face = nil
        viewport = [:]
        for id in Array(browserTabs.keys) where id != Self.qaTabID { closeBrowserTab(id) }
        selectBrowserTab(Self.qaTabID)
        placePane()
    }

    // MARK: Panels

    // Navigation policy above handles the QA page's target=_blank links; its
    // window.open and every new window of a tested page come here.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if webView !== self.webView {
            return openPopup(navigationAction.request.url, from: webView, configuration: configuration, features: windowFeatures)
        }
        if let url = navigationAction.request.url {
            app.follow(qaLinkDestination(url, runId: runId, serverPort: port))
        }
        return nil
    }

    private func canPresentPanel(from source: WKWebView) -> Bool {
        !closed && (source === webView || isShowing(source))
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        guard canPresentPanel(from: webView) else { return completionHandler() }
        app.webView(webView, runJavaScriptAlertPanelWithMessage: message,
                    initiatedByFrame: frame, completionHandler: completionHandler)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        guard canPresentPanel(from: webView) else { return completionHandler(false) }
        app.webView(webView, runJavaScriptConfirmPanelWithMessage: message,
                    initiatedByFrame: frame, completionHandler: completionHandler)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        guard canPresentPanel(from: webView) else { return completionHandler(nil) }
        app.webView(webView, runJavaScriptTextInputPanelWithPrompt: prompt, defaultText: defaultText,
                    initiatedByFrame: frame, completionHandler: completionHandler)
    }

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        guard canPresentPanel(from: webView) else { return completionHandler(nil) }
        app.webView(webView, runOpenPanelWith: parameters,
                    initiatedByFrame: frame, completionHandler: completionHandler)
    }
}

// MARK: - Dropped folders

/// A page sees a dropped folder only as a File with no path, so the app reads
/// the paths off the drag pasteboard and hands them to the page.
enum DroppedPaths {
    /// Every dragged path when at least one is a folder, else none: a drag of
    /// files alone stays with the page, which attaches images and videos.
    static func paths(on pasteboard: NSPasteboard) -> [String] {
        let urls = pasteboard.readObjects(
            forClasses: [NSURL.self],
            options: [.urlReadingFileURLsOnly: true]
        ) as? [URL] ?? []
        let hasFolder = urls.contains {
            (try? $0.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true
        }
        return hasFolder ? urls.map(\.path) : []
    }
}

extension WKWebViewConfiguration {
    /// A configuration whose page takes Tab to every button, menu and link, as
    /// a browser does on Windows. WebKit otherwise stops only at text fields
    /// unless Keyboard navigation is on in System Settings, which it is not on
    /// a new Mac. Every web view in Orc.app starts from this one. macOS before
    /// 12.3 has no way to ask, so there Tab still follows System Settings.
    static func keyboardReachable() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        if #available(macOS 12.3, *) { config.preferences.tabFocusesLinks = true }
        return config
    }
}

extension WKWebView {
    /// Puts Inspect Element on the right-click menu and lists the view under
    /// Safari's Develop menu. macOS 13.3 hides both unless the app opts in.
    func allowWebInspector() {
        if #available(macOS 13.3, *) { isInspectable = true }
    }

    /// Shows the page at `scale` points per CSS px. A zoomed page is laid out
    /// again and WebKit rounds each line of text to whole points, so at 0.6 a
    /// 72 px block can measure 70. `asLaidOut` paints the page smaller instead
    /// and keeps its own measurements, through WebKit's view scale, which has
    /// no public name; a WebKit without it zooms the page.
    func show(at scale: CGFloat, asLaidOut: Bool = false) {
        let setMode = NSSelectorFromString("_setLayoutMode:"), setScale = NSSelectorFromString("_setViewScale:")
        let paints = responds(to: setMode) && responds(to: setScale)
        if paints {
            typealias Mode = @convention(c) (AnyObject, Selector, UInt) -> Void
            typealias Scale = @convention(c) (AnyObject, Selector, CGFloat) -> Void
            // _WKLayoutModeDynamicSizeComputedFromViewScale, else _WKLayoutModeViewSize.
            unsafeBitCast(method(for: setMode), to: Mode.self)(self, setMode, asLaidOut ? 2 : 0)
            unsafeBitCast(method(for: setScale), to: Scale.self)(self, setScale, asLaidOut ? scale : 1)
        }
        let zoom = asLaidOut && paints ? 1 : scale
        if pageZoom != zoom { pageZoom = zoom }
    }

    private func webInspector() -> NSObject? {
        let getter = NSSelectorFromString("_inspector")
        guard responds(to: getter) else { return nil }
        return perform(getter)?.takeUnretainedValue() as? NSObject
    }

    /// Closes Web Inspector when it is open for this web view.
    func closeWebInspector() {
        guard let inspector = webInspector() else { return }
        let isVisible = NSSelectorFromString("isVisible")
        if inspector.responds(to: isVisible), inspector.value(forKey: "visible") as? Bool == true {
            inspector.callIfPresent("close")
        }
    }

    /// Opens Web Inspector in a window of its own on the Console, or closes
    /// it when it is already showing. WebKit has no public call for this, so
    /// it goes through the private inspector object Safari's Develop menu
    /// uses, and does nothing on a WebKit without it: Inspect Element on the
    /// right-click menu still works there. The inspector stays hidden unless
    /// developer extras are on, and it can only detach once it has shown,
    /// which takes a turn or two of the run loop.
    func toggleWebInspectorWindow() {
        configuration.preferences.setValue(true, forKey: "developerExtrasEnabled")
        guard let inspector = webInspector() else { return }
        let isVisible = NSSelectorFromString("isVisible")
        if inspector.responds(to: isVisible), inspector.value(forKey: "visible") as? Bool == true {
            inspector.callIfPresent("close")
            return
        }
        let windowsBefore = Self.inspectorWindowCount()
        inspector.callIfPresent("show")
        Self.detach(inspector, windowsBefore: windowsBefore, triesLeft: 20)
    }

    private static func inspectorWindowCount() -> Int {
        NSApp.windows.filter { $0.isVisible && $0.className.contains("Inspector") }.count
    }

    private static func detach(_ inspector: NSObject, windowsBefore: Int, triesLeft: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
            inspector.callIfPresent("detach")
            if inspectorWindowCount() > windowsBefore || triesLeft <= 1 {
                inspector.callIfPresent("showConsole")
            } else {
                detach(inspector, windowsBefore: windowsBefore, triesLeft: triesLeft - 1)
            }
        }
    }
}

private extension NSObject {
    /// Calls a no-argument method by name when the object has it.
    func callIfPresent(_ name: String) {
        let selector = NSSelectorFromString(name)
        if responds(to: selector) { _ = perform(selector) }
    }
}

/// The run page's web view. A folder dropped on it types its path into the
/// composer or terminal under the pointer instead of reaching the page.
final class PathDropWebView: SwipeWebView {
    /// The drag being tracked and its paths, so moves within one drag do not
    /// stat the files again.
    private var dragPaths: (sequence: Int, paths: [String])?

    private func folderPaths(_ sender: NSDraggingInfo) -> [String] {
        if let cached = dragPaths, cached.sequence == sender.draggingSequenceNumber {
            return cached.paths
        }
        let paths = DroppedPaths.paths(on: sender.draggingPasteboard)
        dragPaths = (sender.draggingSequenceNumber, paths)
        return paths
    }

    // The page only accepts drags it can attach, so a folder needs the copy
    // cursor from here wherever it hovers.
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        let operation = super.draggingEntered(sender)
        return folderPaths(sender).isEmpty ? operation : .copy
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        let operation = super.draggingUpdated(sender)
        return folderPaths(sender).isEmpty ? operation : .copy
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let paths = folderPaths(sender)
        dragPaths = nil
        guard !paths.isEmpty else { return super.performDragOperation(sender) }
        // Ends the page's side of the drag, which clears its drop outline.
        super.draggingExited(sender)
        let point = convert(sender.draggingLocation, from: nil)
        let top = isFlipped ? point.y : bounds.height - point.y
        callAsyncJavaScript(
            "window.orcDropPaths && window.orcDropPaths(paths, x, y)",
            arguments: ["paths": paths, "x": point.x / pageZoom, "y": top / pageZoom],
            in: nil,
            in: .page,
            completionHandler: nil
        )
        return true
    }
}

// MARK: - Image clipboard

/// Puts a copied image on the pasteboard as its downloaded bytes, which keep an
/// animation, plus a TIFF of the still or first frame for apps that take only that.
enum ImageClipboard {
    static let fileDirectory = FileManager.default.temporaryDirectory
        .appendingPathComponent("orc-copied-image", isDirectory: true)

    static func write(
        _ data: Data,
        filename: String,
        to pasteboard: NSPasteboard,
        fileDirectory: URL = fileDirectory
    ) -> Bool {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let sourceType = CGImageSourceGetType(source) as String?,
              let tiff = stillTIFF(of: source, data: data) else { return false }

        let item = NSPasteboardItem()
        item.setData(data, forType: NSPasteboard.PasteboardType(sourceType))
        if sourceType != NSPasteboard.PasteboardType.tiff.rawValue {
            item.setData(tiff, forType: .tiff)
        }
        // Chromium pastes pasteboard image data as a flat PNG and only keeps an
        // animation when the pasteboard names a file holding the original bytes.
        if CGImageSourceGetCount(source) > 1,
           let file = writeFile(data, filename: filename, type: sourceType, in: fileDirectory) {
            item.setString(file.absoluteString, forType: .fileURL)
        }

        pasteboard.clearContents()
        return pasteboard.writeObjects([item])
    }

    // NSImage encodes every frame of an animated WebP, which blocked the main
    // thread for 20 seconds or more on a screen recording. A single image stays
    // with NSImage, which applies the EXIF orientation that ImageIO leaves out.
    private static func stillTIFF(of source: CGImageSource, data: Data) -> Data? {
        guard CGImageSourceGetCount(source) > 1 else { return NSImage(data: data)?.tiffRepresentation }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
            .flatMap { NSBitmapImageRep(cgImage: $0).tiffRepresentation }
    }

    private static func writeFile(_ data: Data, filename: String, type: String, in directory: URL) -> URL? {
        var name = (filename as NSString).lastPathComponent
        if name.isEmpty || name == "." || name == ".." { name = "Image" }
        if (name as NSString).pathExtension.isEmpty,
           let ext = UTType(type)?.preferredFilenameExtension {
            name += ".\(ext)"
        }
        // The pasteboard holds one copied image, so the previous file can go.
        try? FileManager.default.removeItem(at: directory)
        let file = directory.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: file)
            return file
        } catch {
            return nil
        }
    }
}

// MARK: - Plugin windows

// Main window -> app: {id, url}, an app plugin's page in a window of its own
// that can move to another display.
let pluginWindowMessageName = "orcPluginWindow"

/// Only a page that the plugin's own backend serves gets a window.
func pluginWindowURL(id: String, url raw: String, serverPort: Int) -> URL? {
    guard id.range(of: "^[a-z0-9][a-z0-9-]*$", options: .regularExpression) == id.startIndex..<id.endIndex,
          let url = URL(string: raw), url.scheme == "http", url.host == "127.0.0.1", url.port == serverPort,
          url.standardized.path.hasPrefix("/api/\(id)/") else { return nil }
    return url
}

extension AppDelegate {
    private static let pluginWindowsDefaultsKey = "OrcPluginWindows"

    func openPluginWindow(id: String, url: String) {
        guard let window = pluginWindow(id: id, url: url)?.window else { return }
        NSApp.activate(ignoringOtherApps: true)
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
    }

    /// The ones left open come back at the next launch, as Orc's own windows do.
    func reopenPluginWindows() {
        let left = UserDefaults.standard.dictionary(forKey: Self.pluginWindowsDefaultsKey) as? [String: String] ?? [:]
        for (id, url) in left { pluginWindow(id: id, url: url)?.window.orderFront(nil) }
    }

    /// The plugin's window, made now when it is not open yet.
    private func pluginWindow(id: String, url: String) -> PluginWindowController? {
        if let open = pluginWindows[id] { return open }
        guard let pageURL = pluginWindowURL(id: id, url: url, serverPort: port) else { return nil }
        let made = PluginWindowController(id: id, pageURL: pageURL, app: self) { [weak self] in
            self?.pluginWindows[id] = nil
            self?.savePluginWindows()
        }
        pluginWindows[id] = made
        savePluginWindows()
        return made
    }

    private func savePluginWindows() {
        UserDefaults.standard.set(pluginWindows.mapValues(\.pageURL.absoluteString), forKey: Self.pluginWindowsDefaultsKey)
    }
}

private final class PluginWindowDragStrip: NSView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {
        window?.performDrag(with: event)
    }
}

/// The page fills the window to its edges. Along the top it still drags the
/// window, and the window's buttons show there while the pointer is over it.
final class PluginWindowController: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    let pageURL: URL
    let window: NSWindow
    let webView: WKWebView
    private unowned let app: AppDelegate
    private let onClose: () -> Void
    private var observations: [NSKeyValueObservation] = []
    private var pointerInside = false

    init(id: String, pageURL: URL, app: AppDelegate, onClose: @escaping () -> Void) {
        self.pageURL = pageURL
        self.app = app
        self.onClose = onClose
        let visible = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame
            ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let content = NSRect(x: 0, y: 0, width: min(1440, visible.width), height: min(900, visible.height))
        window = NSWindow(
            contentRect: content,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        // The controller owns the window, as QAWindowController does.
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 480, height: 360)
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.titlebarSeparatorStyle = .none
        // Not a tab of the window it was opened from, whatever System Settings prefers.
        window.tabbingMode = .disallowed
        let config = WKWebViewConfiguration.keyboardReachable()
        config.applicationNameForUserAgent = "OrcApp"
        webView = WKWebView(frame: content, configuration: config)
        webView.pageZoom = app.zoomLevel
        webView.allowWebInspector()
        super.init()

        window.contentView = webView
        // Reserve the same top 28 points as plugin-window.js on Windows.
        let strip = PluginWindowDragStrip()
        strip.translatesAutoresizingMaskIntoConstraints = false
        webView.addSubview(strip)
        NSLayoutConstraint.activate([
            strip.topAnchor.constraint(equalTo: webView.topAnchor),
            strip.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
            strip.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
            strip.heightAnchor.constraint(equalToConstant: 28),
        ])
        window.delegate = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        observations = [
            webView.observe(\.title, options: [.new]) { [weak self] webView, _ in
                MainActor.assumeIsolated { self?.window.title = webView.title ?? "" }
            },
            webView.observe(\.themeColor, options: [.initial, .new]) { [weak self] webView, _ in
                MainActor.assumeIsolated {
                    guard let self else { return }
                    self.app.tintTitlebar(of: self.window, webView.themeColor)
                }
            },
        ]
        webView.addTrackingArea(NSTrackingArea(
            rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self, userInfo: nil
        ))
        restoreWindowFrame(window, autosaveName: "OrcPluginWindow-\(id)")
        pointerInside = window.frame.contains(NSEvent.mouseLocation)
        showButtons()
        reload()
    }

    func reload() {
        if webView.url?.path == pageURL.path { webView.reload() } else { webView.load(URLRequest(url: pageURL)) }
    }

    // An NSTrackingArea sends these by their Objective-C names.
    @objc(mouseEntered:) func mouseEntered(with event: NSEvent) {
        pointerInside = true
        showButtons()
    }

    @objc(mouseExited:) func mouseExited(with event: NSEvent) {
        pointerInside = false
        showButtons()
    }

    // Full screen has a title bar of its own, which comes down with the menu bar.
    func windowWillEnterFullScreen(_ notification: Notification) { showButtons(always: true) }
    func windowDidExitFullScreen(_ notification: Notification) { showButtons() }

    private func showButtons(always: Bool = false) {
        let shown = always || pointerInside || window.styleMask.contains(.fullScreen)
        for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            window.standardWindowButton(kind)?.animator().alphaValue = shown ? 1 : 0
        }
    }

    func windowWillClose(_ notification: Notification) {
        observations.removeAll()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.stopLoading()
        onClose()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()
    }

    // A plugin that is gone or switched off has no page left to show.
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        let gone = (navigationResponse.response as? HTTPURLResponse)?.statusCode == 404
        decisionHandler(gone ? .cancel : .allow)
        // After this returns: closing lets go of the web view that asked.
        if gone { DispatchQueue.main.async { self.window.close() } }
    }

    // The page stays, and its links go where Orc's own would.
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let opensWindow = navigationAction.targetFrame == nil
        guard opensWindow || navigationAction.targetFrame?.isMainFrame == true, let url = navigationAction.request.url,
              opensWindow || url.host != pageURL.host || url.port != pageURL.port || url.path != pageURL.path else {
            decisionHandler(.allow)
            return
        }
        app.follow(qaLinkDestination(url, runId: "", serverPort: port))
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url { app.follow(qaLinkDestination(url, runId: "", serverPort: port)) }
        return nil
    }
}

// MARK: - Plugin floating panels

private final class FloatingPanelWindow: NSPanel {
    override var canBecomeKey: Bool { true }
}

private final class FloatingPanelMessageProxy: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

final class FloatingPanelWebView: WKWebView {
    private var dragStart: NSPoint?
    private var panelStart: NSPoint?
    private var moving = false
    private var dragAllowed = false
    var onDragFinished: ((NSPoint) -> Void)?
    var dragRect: NSRect = .zero

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        dragStart = NSEvent.mouseLocation
        panelStart = window?.frame.origin
        moving = false
        let point = convert(event.locationInWindow, from: nil)
        let domPoint = NSPoint(x: point.x, y: isFlipped ? point.y : (bounds.height - point.y))
        dragAllowed = !dragRect.isEmpty && dragRect.contains(domPoint)
        super.mouseDown(with: event)
    }

    override func mouseDragged(with event: NSEvent) {
        guard dragAllowed, let dragStart, let panelStart, let window else {
            return super.mouseDragged(with: event)
        }
        let now = NSEvent.mouseLocation
        let dx = now.x - dragStart.x
        let dy = now.y - dragStart.y
        if !moving, hypot(dx, dy) < 4 { return super.mouseDragged(with: event) }
        if !moving {
            evaluateJavaScript("window.__orcFloatingPanelDragged && window.__orcFloatingPanelDragged()", completionHandler: nil)
        }
        moving = true
        window.setFrameOrigin(NSPoint(x: panelStart.x + dx, y: panelStart.y + dy))
    }

    override func mouseUp(with event: NSEvent) {
        let dragged = moving
        let finalOrigin = window?.frame.origin
        dragStart = nil
        panelStart = nil
        moving = false
        dragAllowed = false
        super.mouseUp(with: event)
        if dragged {
            evaluateJavaScript("window.__orcFloatingPanelDragEnded && window.__orcFloatingPanelDragEnded()", completionHandler: nil)
            if let finalOrigin {
                onDragFinished?(finalOrigin)
            }
        }
    }
}

@MainActor
final class PluginFloatingPanel: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let id: String
    let path: String
    private let panel: FloatingPanelWindow
    private let webView: FloatingPanelWebView
    private let onMessage: ([String: Any]) -> Void
    private var loaded = false
    private var anchorRight = true
    private var anchorBottom = true
    private var screenObserver: NSObjectProtocol?

    private var originDefaultsKey: String { "orc.floatingPanel.\(id).origin" }
    private var anchorDefaultsKey: String { "orc.floatingPanel.\(id).anchor" }

    private var panelURL: URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//") else { return nil }
        return URL(string: path, relativeTo: baseURL)?.absoluteURL
    }

    init(id: String, path: String, width: CGFloat, height: CGFloat, onMessage: @escaping ([String: Any]) -> Void) {
        self.id = id
        self.path = path
        self.onMessage = onMessage
        let clampedW = min(max(width.rounded(), 60), 560)
        let clampedH = min(max(height.rounded(), 32), 760)
        let frame = NSRect(x: 0, y: 0, width: clampedW, height: clampedH)
        panel = FloatingPanelWindow(
            contentRect: frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: true
        )
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovableByWindowBackground = false
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.isReleasedWhenClosed = false

        let config = WKWebViewConfiguration.keyboardReachable()
        config.applicationNameForUserAgent = "OrcApp"
        webView = FloatingPanelWebView(frame: frame, configuration: config)
        super.init()
        webView.allowWebInspector()
        config.userContentController.add(FloatingPanelMessageProxy(self), name: AppDelegate.floatingPanelMessageName)
        webView.setValue(false, forKey: "drawsBackground")
        webView.navigationDelegate = self
        webView.autoresizingMask = [.width, .height]
        webView.onDragFinished = { [weak self] origin in
            self?.handleDragFinished(origin)
        }
        panel.contentView = webView
        loadAnchor()

        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.clampAndPersist(save: false)
            }
        }
    }

    deinit {
        if let screenObserver {
            NotificationCenter.default.removeObserver(screenObserver)
        }
    }

    private func loadAnchor() {
        if let saved = UserDefaults.standard.dictionary(forKey: anchorDefaultsKey) {
            anchorRight = (saved["right"] as? Bool) ?? true
            anchorBottom = (saved["bottom"] as? Bool) ?? true
        }
    }

    private func saveOriginAndAnchor(_ frame: NSRect) {
        let area = visibleFrame(for: frame)
        anchorRight = frame.midX >= area.midX
        anchorBottom = frame.midY <= area.midY
        UserDefaults.standard.set(
            ["x": Double(frame.origin.x), "y": Double(frame.origin.y)],
            forKey: originDefaultsKey
        )
        UserDefaults.standard.set(
            ["right": anchorRight, "bottom": anchorBottom],
            forKey: anchorDefaultsKey
        )
    }

    private func visibleFrame(for frame: NSRect) -> NSRect {
        let center = NSPoint(x: frame.midX, y: frame.midY)
        if let match = NSScreen.screens.first(where: { $0.frame.contains(center) }) {
            return match.visibleFrame
        }
        return (panel.screen ?? NSScreen.main ?? NSScreen.screens.first)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
    }

    private func clampedFrame(_ frame: NSRect) -> NSRect {
        let area = visibleFrame(for: frame)
        let pad: CGFloat = 12
        var next = frame
        next.origin.x = min(max(next.origin.x, area.minX + pad), max(area.minX + pad, area.maxX - next.width - pad))
        next.origin.y = min(max(next.origin.y, area.minY + pad), max(area.minY + pad, area.maxY - next.height - pad))
        return next
    }

    private func handleDragFinished(_ origin: NSPoint) {
        var frame = panel.frame
        frame.origin = origin
        let clamped = clampedFrame(frame)
        panel.setFrame(clamped, display: true)
        saveOriginAndAnchor(clamped)
        send(["type": "anchor", "right": anchorRight, "bottom": anchorBottom])
    }

    private func clampAndPersist(save: Bool) {
        let clamped = clampedFrame(panel.frame)
        panel.setFrame(clamped, display: true)
        if save { saveOriginAndAnchor(clamped) }
    }

    func show(watchIndex: Int? = nil) {
        guard let url = panelURL else { return }
        if !loaded || webView.url == nil {
            loaded = true
            webView.load(URLRequest(url: url))
        }
        if !panel.isVisible {
            var frame = panel.frame
            if let saved = UserDefaults.standard.dictionary(forKey: originDefaultsKey),
               let x = saved["x"] as? Double,
               let y = saved["y"] as? Double {
                frame.origin = NSPoint(x: x, y: y)
            } else {
                let area = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
                if let watchIndex {
                    anchorBottom = false
                    let inset = 24 + CGFloat(watchIndex % 8) * 28
                    frame.origin = NSPoint(x: area.maxX - frame.width - inset, y: area.maxY - frame.height - inset)
                } else {
                    frame.origin = NSPoint(x: area.maxX - frame.width - 24, y: area.minY + 24)
                }
            }
            panel.setFrame(clampedFrame(frame), display: true)
        }
        panel.orderFrontRegardless()
    }

    func hide() {
        panel.orderOut(nil)
    }

    func close() {
        panel.orderOut(nil)
        if let screenObserver {
            NotificationCenter.default.removeObserver(screenObserver)
            self.screenObserver = nil
        }
    }

    func resize(width: CGFloat, height: CGFloat) {
        let old = panel.frame
        let area = visibleFrame(for: old)
        let maxHeight = max(48, area.height - 24)
        let maxWidth = max(120, min(560, area.width - 24))
        let w = min(max(width.rounded(), 60), maxWidth)
        let h = min(max(height.rounded(), 36), maxHeight)
        let x = anchorRight ? (old.maxX - w) : old.minX
        let y = anchorBottom ? old.minY : (old.maxY - h)
        let next = clampedFrame(NSRect(x: x, y: y, width: w, height: h))
        panel.setFrame(next, display: true)
    }

    func setDragRect(_ rect: NSRect) {
        webView.dragRect = rect
    }

    func send(_ payload: [String: Any]) {
        guard let url = webView.url, isPanelURL(url),
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('\(AppDelegate.floatingPanelEventName)', {detail: \(json)}))",
            completionHandler: nil
        )
    }

    private func isPanelURL(_ url: URL) -> Bool {
        url.scheme == baseURL.scheme && url.host == baseURL.host && url.port == port && url.path == path
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, message.webView === webView,
              origin.protocol == baseURL.scheme, origin.host == baseURL.host, origin.port == port,
              message.frameInfo.request.url?.path == path,
              let body = message.body as? [String: Any] else { return }
        var enriched = body
        enriched["id"] = id
        onMessage(enriched)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if isPanelURL(url) || action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        if url.scheme == "http" || url.scheme == "https" { openExternalURL(url, serverPort: port) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        send(["type": "anchor", "right": anchorRight, "bottom": anchorBottom])
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if id == "orc-usage" { onMessage(["action": "event", "id": id, "type": "dock"]) }
        if id.hasPrefix("orc-watch:") { onMessage(["action": "close", "id": id]) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loaded = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loaded = false
    }
}

extension AppDelegate {
    // Usage is a live view of one dashboard. Dock it before parking that
    // dashboard, discarding its window or handing the panel to another one.
    @MainActor
    func closeUsagePanel(for target: OrcWindow) {
        let id = "orc-usage"
        guard floatingPanelWindows.object(forKey: id as NSString) === target,
              let panel = floatingPanels.removeValue(forKey: id) else { return }
        panel.close()
        floatingPanelWindows.removeObject(forKey: id as NSString)
        target.send(Self.floatingPanelEventName, ["id": id, "type": "dock"])
    }

    @MainActor
    func handleFloatingPanelMessage(_ body: [String: Any]) {
        guard let action = body["action"] as? String else { return }
        switch action {
        case "show":
            guard let id = body["id"] as? String, !id.isEmpty,
                  let path = body["path"] as? String, path.hasPrefix("/"), !path.hasPrefix("//") else { return }
            let width = CGFloat((body["width"] as? NSNumber)?.doubleValue ?? 120)
            let height = CGFloat((body["height"] as? NSNumber)?.doubleValue ?? 48)
            if let existing = floatingPanels[id], existing.path == path {
                existing.resize(width: width, height: height)
                existing.show()
                return
            }
            floatingPanels[id]?.close()
            let panel = PluginFloatingPanel(id: id, path: path, width: width, height: height) { [weak self] message in
                self?.handleFloatingPanelMessage(message)
            }
            let index = id.hasPrefix("orc-watch:") ? floatingPanels.keys.filter { $0.hasPrefix("orc-watch:") }.count : nil
            floatingPanels[id] = panel
            panel.show(watchIndex: index)
        case "hide":
            guard let id = body["id"] as? String else { return }
            floatingPanels[id]?.hide()
        case "close":
            guard let id = body["id"] as? String else { return }
            floatingPanels.removeValue(forKey: id)?.close()
            floatingPanelWindows.removeObject(forKey: id as NSString)
        case "resize":
            guard let id = body["id"] as? String, let panel = floatingPanels[id] else { return }
            let width = CGFloat((body["width"] as? NSNumber)?.doubleValue ?? 120)
            let height = CGFloat((body["height"] as? NSNumber)?.doubleValue ?? 48)
            panel.resize(width: width, height: height)
        case "setDragRect":
            guard let id = body["id"] as? String, let panel = floatingPanels[id] else { return }
            let x = CGFloat((body["x"] as? NSNumber)?.doubleValue ?? 0)
            let y = CGFloat((body["y"] as? NSNumber)?.doubleValue ?? 0)
            let w = CGFloat((body["width"] as? NSNumber)?.doubleValue ?? 0)
            let h = CGFloat((body["height"] as? NSNumber)?.doubleValue ?? 0)
            panel.setDragRect(NSRect(x: x, y: y, width: max(0, w), height: max(0, h)))
        case "send":
            guard let id = body["id"] as? String, let payload = body["payload"] as? [String: Any] else { return }
            floatingPanels[id]?.send(payload)
        case "focusMain":
            let fragment = (body["fragment"] as? String ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "#"))
            navigate(toFragment: fragment, foreground: true)
        case "openExternal":
            guard let raw = body["url"] as? String,
                  let url = URL(string: raw),
                  url.scheme == "http" || url.scheme == "https" else { return }
            openExternalURL(url, serverPort: port)
        case "event":
            let owner = (body["id"] as? String).flatMap { floatingPanelWindows.object(forKey: $0 as NSString) }
            sendPageEvent(AppDelegate.floatingPanelEventName, body, to: (owner ?? localWindow)?.webView)
        default:
            break
        }
    }
}

// MARK: - Entry point

if CommandLine.arguments.count >= 4, CommandLine.arguments[1] == "--transcribe-audio" {
    exit(FeedbackFileTranscriber.runCLI(args: Array(CommandLine.arguments.dropFirst(2))))
}

let existingInstance = NSRunningApplication.runningApplications(withBundleIdentifier: "com.orc.app")
    .first {
        $0.processIdentifier != ProcessInfo.processInfo.processIdentifier && !$0.isTerminated
    }
let app = NSApplication.shared
let delegate = AppDelegate(existingInstance: existingInstance)
app.delegate = delegate
// A duplicate launched only to forward a click to the running instance must
// never surface — .prohibited keeps it out of the Dock and app switcher for
// the ~2s it lives, so the user only ever sees the one real window.
app.setActivationPolicy(existingInstance == nil ? .regular : .prohibited)
app.run()
