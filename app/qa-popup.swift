import AppKit
import WebKit

/// Whether a page in the QA browser may open a window for this address. An
/// empty one is a blank window the page fills in itself. Anything else, such
/// as mailto, would leave an empty window behind.
func qaPopupOpens(_ url: URL?) -> Bool {
    guard let scheme = url?.scheme?.lowercased() else { return true }
    return ["http", "https", "about", "blob"].contains(scheme)
}

/// Where a pop-up goes: the size and place its page asked for, kept on a
/// screen. The page counts from the top left of the main display and AppKit
/// from its bottom left. With no size it takes `standard`, and with no place
/// it is centred on `opener`.
func qaPopupFrame(
    x: CGFloat?, y: CGFloat?, width: CGFloat?, height: CGFloat?,
    standard: CGSize, opener: CGRect, titleBar: CGFloat, mainDisplayHeight: CGFloat, visibleFrames: [CGRect]
) -> CGRect {
    let room = visibleFrames.first { $0.intersects(opener) } ?? visibleFrames.first ?? opener
    let size = CGSize(
        width: min(max(width ?? standard.width, 200), room.width),
        height: min(max(height ?? standard.height, 100) + titleBar, room.height)
    )
    let origin = CGPoint(
        x: x ?? (opener.midX - size.width / 2).rounded(),
        y: y.map { mainDisplayHeight - $0 - size.height } ?? (opener.midY - size.height / 2).rounded()
    )
    return windowFrameOnScreen(CGRect(origin: origin, size: size), visibleFrames: visibleFrames)
}

/// A window a page in the QA browser opened, with window.open or a link to a
/// new tab. Its web view is made from the configuration WebKit hands over,
/// which is what lets the two pages reach each other, as a sign-in needs. The
/// QA window's controller stays the delegate of the page in it.
final class QAPopup: NSObject, NSWindowDelegate {
    let window: NSWindow
    let webView: WKWebView
    private var observations: [NSKeyValueObservation] = []
    private let onClose: (QAPopup) -> Void

    init(
        configuration: WKWebViewConfiguration,
        features: WKWindowFeatures,
        opener: WKWebView,
        zoom: CGFloat,
        onClose: @escaping (QAPopup) -> Void
    ) {
        self.onClose = onClose
        // It inherits the pane's scripts and message handler; a pop-up is just a page.
        configuration.userContentController = WKUserContentController()
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.pageZoom = zoom
        webView.allowWebInspector()
        webView.allowsBackForwardNavigationGestures = true
        let window = NSWindow(
            contentRect: .zero,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        self.window = window
        super.init()

        // QAPopup owns the window, as QAWindowController does.
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        // Beside a full-screen Orc rather than on another Space.
        window.collectionBehavior = .fullScreenAuxiliary
        let asked = { (value: NSNumber?) in value.map { CGFloat($0.doubleValue) } }
        window.setFrame(qaPopupFrame(
            x: asked(features.x), y: asked(features.y),
            width: asked(features.width).map { $0 * zoom }, height: asked(features.height).map { $0 * zoom },
            standard: opener.bounds.size,
            opener: opener.window?.frame ?? .zero,
            titleBar: window.frameRect(forContentRect: .zero).height,
            mainDisplayHeight: NSScreen.screens.first?.frame.maxY ?? 0,
            visibleFrames: visibleScreenFrames()
        ), display: false)
        window.contentView = webView
        window.delegate = self
        // The host is always in the title bar: a sign-in page should say whose it is.
        let named: (WKWebView) -> Void = { [weak self] webView in
            MainActor.assumeIsolated {
                let title = webView.title ?? "", host = webView.url?.host ?? ""
                self?.window.title = title.isEmpty ? "Pop-up" : title
                self?.window.subtitle = host
            }
        }
        observations = [
            webView.observe(\.title, options: [.initial]) { webView, _ in named(webView) },
            webView.observe(\.url) { webView, _ in named(webView) },
        ]
    }

    /// Ends an open dialog first, so its page is answered before it goes.
    func close() {
        if let sheet = window.attachedSheet { window.endSheet(sheet, returnCode: .cancel) }
        window.close()
    }

    // The opener sees `closed` once the web view is gone, so nothing here may keep it.
    func windowWillClose(_ notification: Notification) {
        observations.removeAll()
        webView.closeWebInspector()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.stopLoading()
        window.contentView = nil
        onClose(self)
    }
}
