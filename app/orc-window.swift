// Orc's windows. Each shows a whole Orc, this Mac's or a linked computer's, and
// any number can be open: spread over the displays, or joined as the tabs of one
// window. AppDelegate (main.swift) keeps the list; an OrcWindow holds what
// belongs to one of them.

import Cocoa
import WebKit

/// The address of an Orc page a window may open: this Mac's Orc, or a linked
/// computer's, which Orc serves on a loopback port of its own. Only the page
/// and its fragment survive, so a one-use ticket in the query is never replayed.
func orcPageURL(_ value: String) -> URL? {
    guard let given = URLComponents(string: value),
          given.scheme == "http", given.host == "127.0.0.1",
          let port = given.port, (1024...65535).contains(port),
          given.user == nil, given.password == nil,
          ["", "/", "/index.html"].contains(given.path) else { return nil }
    var page = URLComponents()
    page.scheme = "http"
    page.host = "127.0.0.1"
    page.port = port
    page.path = "/"
    if let fragment = given.percentEncodedFragment, !fragment.isEmpty { page.percentEncodedFragment = fragment }
    return page.url
}

/// The Orc a page belongs to, without what it was showing.
func orcHome(of page: URL) -> URL {
    var home = URLComponents(url: page, resolvingAgainstBaseURL: false)
    home?.fragment = nil
    // A page can keep its used ticket in its address, and is still the same Orc.
    home?.query = nil
    return home?.url ?? page
}

/// One window as it was left: what it showed, where it sat, and the tab group
/// it was in. Windows with the same `group` are tabs of one window.
struct SavedWindow: Codable, Equatable {
    var url: String
    var frame: CGRect
    var group: Int
    var selected = false
    var front = false
}

/// The saved windows that can still open. Anything unreadable counts as none
/// saved, so a bad save costs the layout and never the launch.
func savedWindows(_ value: Any?) -> [SavedWindow] {
    guard let data = value as? Data,
          let saved = try? JSONDecoder().decode([SavedWindow].self, from: data) else { return [] }
    return saved.filter { orcPageURL($0.url) != nil && $0.frame.width >= 100 && $0.frame.height >= 100 }
}

/// The window after `current`, round to the first again. One that is not in the
/// list, as when another app's window was key, starts at the first.
func windowAfter<Window: AnyObject>(_ current: Window?, in open: [Window]) -> Window? {
    guard let at = open.firstIndex(where: { $0 === current }) else { return open.first }
    return open.count > 1 ? open[(at + 1) % open.count] : nil
}

/// A window's name in the Window menu, Mission Control and its tab. On its own
/// it is just Orc, as it always was.
func orcWindowTitle(page: String, computer: String, alone: Bool) -> String {
    if alone { return "Orc" }
    let parts = [page, computer].filter { !$0.isEmpty }
    return parts.isEmpty ? "Orc" : parts.joined(separator: " — ")
}

final class OrcWindow {
    let number: Int
    let window: NSWindow
    var webView: WKWebView
    // Only webView owns the window's commands, title and sounds. The last
    // two other computers keep their pages, detached like background tabs.
    var parked: [(id: String, view: WKWebView)] = []
    struct RunSwitch {
        let id: String
        let ticket: String
        let url: URL
    }
    struct ComputerSwitch {
        let from: String
        let id: String
        let run: RunSwitch?
        let home: URL
        let view: WKWebView
        let reply: (Any?, String?) -> Void
    }
    var opening: ComputerSwitch?
    // These computers have unsent drafts in the current view's session
    // storage. An ordinary navigation preserves it across loopback ports.
    var draftHomes: Set<URL> = []
    /// The Orc this window goes back to when it has no page to reload.
    var home: URL
    var loadRetryCount = 0
    // fragment to land on once the UI loads — kept across the retry loop so
    // an orc:// link that launches the app doesn't lose its run
    var pendingFragment: String?
    // webView.url reports the provisional URL as soon as a load starts, so on
    // a cold launch it already says 127.0.0.1 before any document exists.
    // Only a finished load may take the location.hash path in navigate().
    var uiLoaded = false
    /// Its page is being asked whether it can go.
    var closing = false
    /// The Orc page last shown here, which is what a relaunch opens again.
    var shown: URL?
    /// What the page says it is showing, and the computer when it is not this one.
    var pageTitle = ""
    var computer = ""
    /// The run's QA browser while it is docked inside this window.
    var embeddedQASession: QAWindowController?
    var updateAccessory: NSTitlebarAccessoryViewController?
    var observations: [NSKeyValueObservation] = []
    /// The frame outside full screen, which is the one worth coming back to.
    private(set) var frame: CGRect

    init(number: Int, window: NSWindow, webView: WKWebView, home: URL) {
        self.number = number
        self.window = window
        self.webView = webView
        self.home = home
        frame = window.frame
    }

    /// The windows sharing this one's tab bar, itself included.
    var tabs: [NSWindow] { window.tabGroup?.windows ?? [window] }

    /// Open rather than closed or in the Dock. AppKit calls a tab behind
    /// another visible too.
    var isOpen: Bool { window.isVisible && !window.isMiniaturized }

    var isFrontTab: Bool { window.tabGroup.map { $0.selectedWindow === window } ?? true }

    func noteFrame() {
        if !window.styleMask.contains(.fullScreen) { frame = window.frame }
    }

    /// Fires a window event on the Orc page, whichever computer's it is.
    func send(_ name: String, _ payload: [String: Any]) {
        guard uiLoaded, let url = webView.url, orcPageURL(url.absoluteString) != nil,
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('\(name)', {detail: \(json)}))", completionHandler: nil)
    }

    func cancelComputerSwitch() {
        guard let opening else { return }
        self.opening = nil
        opening.view.navigationDelegate = nil
        opening.view.stopLoading()
        opening.view.removeFromSuperview()
        opening.reply(NSNull(), nil)
    }

    func forgetComputers() {
        cancelComputerSwitch()
        parked.removeAll()
    }

    /// Lets go of the page for good. AppDelegate drops the window itself.
    func tearDown() {
        forgetComputers()
        embeddedQASession?.tearDown()
        embeddedQASession = nil
        observations.forEach { $0.invalidate() }
        observations.removeAll()
        webView.stopLoading()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.configuration.userContentController.removeAllScriptMessageHandlers()
        window.delegate = nil
    }
}

// MARK: - Switching computers

extension AppDelegate: WKScriptMessageHandlerWithReply {
    // A reply of false leaves the ordinary ticket navigation to the page.
    // Once accepted, either swap the views (true) or stay here (null).
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, let target = orcWindow(for: message.webView),
              let source = target.webView.url.flatMap({ orcPageURL($0.absoluteString) }),
              origin.protocol == source.scheme, origin.host == source.host, origin.port == source.port,
              let body = message.body as? [String: Any] else { return replyHandler(false, nil) }
        if body["cancel"] as? Bool == true {
            target.cancelComputerSwitch()
            return replyHandler(true, nil)
        }
        if body["keepSession"] as? Bool == true {
            target.draftHomes.insert(orcHome(of: source))
            return replyHandler(true, nil)
        }
        guard target.uiLoaded, !target.closing, target.opening == nil,
              target.embeddedQASession == nil, orcHome(of: source) == target.home,
              let from = body["from"] as? String, !from.isEmpty, (from == "self") == isLocalOrcPage(source),
              let id = body["id"] as? String, !id.isEmpty, from != id,
              let address = body["url"] as? String, let page = orcPageURL(address),
              let parts = URLComponents(string: address), parts.path == "/", let url = parts.url
        else { return replyHandler(false, nil) }
        let home = orcHome(of: page)
        guard home != target.home, (id == "self") == isLocalOrcPage(home) else { return replyHandler(false, nil) }

        // A plain choice still takes only a clean computer address. A run
        // needs an exact fragment and a separate, one-use transfer.
        var run: OrcWindow.RunSwitch?
        if let requested = body["run"] as? String {
            guard parts.percentEncodedFragment == requested,
                  requested.range(of: #"^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\z"#, options: .regularExpression) != nil,
                  parts.queryItems?.map(\.name) == ["orc-transfer"],
                  let ticket = parts.queryItems?.first?.value,
                  ticket.range(of: #"^[A-Za-z0-9_-]{1,128}\z"#, options: .regularExpression) != nil
            else { return replyHandler(false, nil) }
            run = OrcWindow.RunSwitch(id: requested, ticket: ticket, url: url)
        } else {
            guard parts.fragment == nil, parts.queryItems?.map(\.name) == ["orc-switch"]
            else { return replyHandler(false, nil) }
        }
        // This request only comes from a page with no remaining drafts.
        target.draftHomes.remove(target.home)
        guard target.draftHomes.isEmpty else { return replyHandler(false, nil) }

        // An unlinked computer's port can be reused. Match both the ID and
        // the address the active page got from its latest list.
        let kept = target.parked.first { $0.id == id && $0.view.url.map(orcHome) == home }
        target.parked.removeAll { $0.id == id || $0.view.url?.port == home.port }
        let next = kept?.view ?? makeOrcWebView(configuration: target.webView.configuration)
        target.opening = OrcWindow.ComputerSwitch(from: from, id: id, run: run, home: home,
                                                  view: next, reply: replyHandler)
        attachPage(next, to: target.window)
        if kept != nil {
            revealWhenPainted(next, in: target, retained: true)
        } else {
            next.load(URLRequest(url: url))
        }
    }
}

// MARK: - The list of windows

extension AppDelegate {
    static let windowMessageName = "orcWindow"
    static let windowEventName = "orc-window"
    static let windowsDefaultsKey = "OrcWindows"
    private static let newWindowOffset: CGFloat = 28

    /// The Orc window a page's message or navigation came from.
    func orcWindow(for webView: WKWebView?) -> OrcWindow? {
        webView.flatMap { sender in orcWindows.first { $0.webView === sender } }
    }

    func showsThisMac(_ target: OrcWindow) -> Bool {
        isLocalOrcPage(target.webView.url ?? target.home)
    }

    /// Where this Mac's own runs open: the last used window on this Mac's Orc,
    /// so one left on a linked computer keeps its place while another is here.
    var localWindow: OrcWindow? { orcWindows.first(where: showsThisMac) ?? currentWindow }

    /// Opens the windows as they were left. One window opens on Orc's home, in
    /// its old place; several come back on what each was showing.
    func openWindowsAtLaunch() {
        let saved = savedWindows(UserDefaults.standard.object(forKey: Self.windowsDefaultsKey))
        guard saved.count > 1 else {
            let only = makeWindow(at: baseURL, frame: saved.first?.frame)
            only.window.makeKeyAndOrderFront(nil)
            return
        }
        var lastTab: [Int: OrcWindow] = [:]
        var front: OrcWindow?
        for entry in saved {
            guard let url = orcPageURL(entry.url) else { continue }
            let opened = makeWindow(at: url, frame: entry.frame)
            if let before = lastTab[entry.group] {
                before.window.addTabbedWindow(opened.window, ordered: .above)
            } else {
                Self.showApart(opened.window) { $0.orderFront(nil) }
            }
            lastTab[entry.group] = opened
            if entry.front { front = opened }
        }
        for (entry, opened) in zip(saved, orcWindows.sorted { $0.number < $1.number }) where entry.selected {
            opened.window.tabGroup?.selectedWindow = opened.window
        }
        (front ?? currentWindow)?.window.makeKeyAndOrderFront(nil)
    }

    /// Puts a window on screen as a window. "Prefer tabs: Always" in System
    /// Settings would otherwise make it a tab of one already there.
    private static func showApart(_ window: NSWindow, by show: (NSWindow) -> Void) {
        window.tabbingMode = .disallowed
        show(window)
        window.tabbingMode = .automatic
    }

    /// A new window beside the one in use, or a new tab of it.
    @discardableResult
    func openWindow(at url: URL, asTab: Bool = false) -> OrcWindow {
        let before = currentWindow
        let offset = Self.newWindowOffset
        let place = before?.window.frame
        let opened = makeWindow(at: url, frame: place.map {
            asTab ? $0 : $0.offsetBy(dx: offset, dy: -offset)
        })
        NSApp.activate(ignoringOtherApps: true)
        if asTab, let before {
            before.window.addTabbedWindow(opened.window, ordered: .above)
            opened.window.makeKeyAndOrderFront(nil)
        } else {
            Self.showApart(opened.window) { $0.makeKeyAndOrderFront(nil) }
        }
        return opened
    }

    /// ⇧⌘N: another window on the computer the one in use shows.
    @objc func newWindow(_ sender: Any?) {
        guard let currentWindow else { return }
        // Reuse the last window when it is hidden behind the Dock icon.
        guard currentWindow.isOpen || currentWindow.window.isMiniaturized else { return showWindow() }
        openWindow(at: currentWindow.home)
    }

    /// The + in the tab bar.
    @objc func newWindowForTab(_ sender: Any?) {
        guard let currentWindow else { return }
        openWindow(at: currentWindow.home, asTab: true)
    }

    /// ⌘`: Orc's windows in the order they opened, tabs included, then the QA ones, their pop-ups and the plugins'.
    @objc func focusNextWindow(_ sender: Any?) {
        let orc = orcWindows.sorted { $0.number < $1.number }.filter(\.isOpen).map(\.window)
        let qa = qaWindows.values.sorted { $0.runId < $1.runId }.map(\.window)
        let plugins = pluginWindows.sorted { $0.key < $1.key }.map(\.value.window)
        let others = (qa + qaPopups.map(\.window) + plugins).filter { $0.isVisible && !$0.isMiniaturized }
        windowAfter(NSApp.keyWindow, in: orc + others)?.makeKeyAndOrderFront(nil)
    }

    /// Every Orc window becomes a tab of `target`.
    func joinWindows(into target: OrcWindow) {
        for other in orcWindows where other !== target && other.window.isMiniaturized { other.window.deminiaturize(nil) }
        target.window.mergeAllWindows(nil)
        target.window.makeKeyAndOrderFront(nil)
        windowsChanged()
    }

    func receiveWindowMessage(_ body: [String: Any], from target: OrcWindow) {
        switch body["action"] as? String {
        case "open":
            guard let url = (body["url"] as? String).flatMap(orcPageURL) else { return }
            openWindow(at: url)
        case "watch":
            // A linked dashboard may ask for this Mac's watch page, never
            // supply a panel URL or use the general plugin panel bridge.
            guard let path = body["url"] as? String,
                  path.range(of: #"^/watch/(self|[0-9a-f]{16})/[A-Za-z0-9][A-Za-z0-9_.-]{0,120}\z"#,
                             options: .regularExpression) != nil else { return }
            MainActor.assumeIsolated {
                let id = "orc-watch:\(path)"
                if let panel = floatingPanels[id] { panel.show(); return }
                handleFloatingPanelMessage(["action": "show", "id": id, "path": path, "width": 340, "height": 120])
            }
        case "next": focusNextWindow(nil)
        case "join": joinWindows(into: target)
        case "split":
            guard target.tabs.count > 1 else { return }
            target.window.moveTabToNewWindow(nil)
            windowsChanged()
        case "title":
            target.pageTitle = String((body["title"] as? String ?? "").prefix(200))
            target.computer = String((body["computer"] as? String ?? "").prefix(80))
            nameWindows()
        default: break
        }
    }

    private func nameWindows() {
        for target in orcWindows {
            let title = orcWindowTitle(page: target.pageTitle, computer: target.computer, alone: orcWindows.count == 1)
            if target.window.title != title { target.window.title = title }
        }
    }

    /// Something about the windows moved: name them, choose which one plays
    /// sounds, and once they settle tell the pages and save the layout.
    func windowsChanged() {
        nameWindows()
        nameSoundWindow()
        windowsSettled?.cancel()
        let settled = DispatchWorkItem { [weak self] in
            guard let self else { return }
            for target in self.orcWindows { self.sendWindowState(to: target) }
            self.saveWindows()
        }
        windowsSettled = settled
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: settled)
    }

    /// What the page's own window commands need: how many there are to join,
    /// and whether this one is a tab to split out.
    func sendWindowState(to target: OrcWindow) {
        target.send(Self.windowEventName, ["windows": orcWindows.count, "tabs": target.tabs.count])
    }

    func saveWindows() {
        var groups: [ObjectIdentifier: Int] = [:]
        let saved = orcWindows.sorted { $0.number < $1.number }.map { target -> SavedWindow in
            target.noteFrame()
            let tabs = target.window.tabGroup.map(ObjectIdentifier.init) ?? ObjectIdentifier(target.window)
            let group = groups[tabs] ?? groups.count
            groups[tabs] = group
            return SavedWindow(
                url: (target.shown ?? target.home).absoluteString, frame: target.frame,
                group: group, selected: target.isFrontTab, front: target === currentWindow)
        }
        guard !saved.isEmpty, let data = try? JSONEncoder().encode(saved) else { return }
        UserDefaults.standard.set(data, forKey: Self.windowsDefaultsKey)
    }

    // MARK: Sounds

    /// Every page on this Mac's Orc hears the same runs, so one window plays
    /// for all: the last used that is open, whichever computer's window is in
    /// front of it.
    var soundWindow: OrcWindow? {
        let local = orcWindows.filter { showsThisMac($0) && $0.isOpen }
        return local.first(where: \.isFrontTab) ?? local.first
    }

    func nameSoundWindow() {
        guard let playing = soundWindow else { return }
        for target in orcWindows where target.uiLoaded && isLocalOrcPage(target.webView.url) {
            target.webView.evaluateJavaScript(
                "window.orcSoundsHere && window.orcSoundsHere(\(target === playing))", completionHandler: nil)
        }
    }

    // MARK: Closing

    /// Check for a draft before discarding a window or quitting on close.
    /// A page that does not answer cannot hold the window open.
    func closeForGood(_ target: OrcWindow) {
        target.closing = true
        var answered = false
        let finish = { [weak self] (unsent: String) in
            guard let self, !answered else { return }
            answered = true
            target.closing = false
            guard !unsent.isEmpty else { return self.discard(target) }
            guard target.window.attachedSheet == nil else { return }
            let alert = NSAlert()
            alert.messageText = "Close this window?"
            alert.informativeText = unsent
            alert.addButton(withTitle: "Keep Open")
            alert.addButton(withTitle: "Close and Discard")
            target.window.makeKeyAndOrderFront(nil)
            alert.beginSheetModal(for: target.window) { response in
                if response == .alertSecondButtonReturn { self.discard(target) }
            }
        }
        target.webView.evaluateJavaScript("window.orcUnsentText ? window.orcUnsentText() : ''") { result, _ in
            finish(result as? String ?? "")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { finish("") }
    }

    private func discard(_ target: OrcWindow) {
        // Another window may have gone while this one asked.
        guard orcWindows.contains(where: { $0 === target }) else { return }
        guard orcWindows.count > 1 else {
            if quitOnLastClose == true {
                NSApp.terminate(nil)
            } else {
                _ = windowShouldClose(target.window)
            }
            return
        }
        MainActor.assumeIsolated { closeUsagePanel(for: target) }
        orcWindows.removeAll { $0 === target }
        target.tearDown()
        target.window.close()
        windowsChanged()
    }
}
