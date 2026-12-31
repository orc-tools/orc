import AppKit
import WebKit

/// Orc's page, told when fingers land on the trackpad and when they lift.
///
/// WebKit draws Back and Forward itself, but only when the Mac's "Swipe between
/// pages" setting is on. Otherwise ui/js/swipe-nav.js reads the swipe from wheel
/// events, which never say where one swipe ends and the next begins. AppKit does.
class SwipeWebView: WKWebView {
    /// Orc.app runs this in every page at its start, and again when the app is
    /// activated, which is when the setting can have changed.
    static var fallbackScript: String {
        "window.orcSwipeFallback = \(!NSEvent.isSwipeTrackingFromScrollEventsEnabled);"
    }

    override func scrollWheel(with event: NSEvent) {
        if !NSEvent.isSwipeTrackingFromScrollEventsEnabled, let touch = Self.touch(event.phase) {
            // WebKit can hold wheel events back while the page is busy, so the
            // page needs the time of the touch, not of this message.
            let at = (Date().timeIntervalSince1970 - ProcessInfo.processInfo.systemUptime + event.timestamp) * 1000
            evaluateJavaScript("window.orcSwipeTouch?.('\(touch)', \(at))", completionHandler: nil)
        }
        super.scrollWheel(with: event)
    }

    private static func touch(_ phase: NSEvent.Phase) -> String? {
        if phase.contains(.began) { return "down" }
        if phase.contains(.ended) { return "up" }
        return phase.contains(.cancelled) ? "cancelled" : nil
    }
}
