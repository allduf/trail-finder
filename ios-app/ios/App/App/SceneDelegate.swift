import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = TFBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// The app's screen: Capacitor's, with a web view that can let touches through to a native map under it (alex
// 2026-11-22: one interface for 2D and 3D). Native 3D (plugins/TrailMap, TrailMapScreen.under) sits behind the page's
// drawing, the page turns see-through where its map was, and a touch where the page shows nothing of its own (the
// screen's pointInside says so, from the page's grid) goes to the map. Without a map under it, nothing changes.
class TFBridgeViewController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        TFWebView(frame: frame, configuration: configuration)
    }

    // Until the page has drawn, the screen shows the page's own background: cream, or the dark green of the dark theme
    // when the phone is in dark mode (alex 2026-11-29: no bright flash when the app opens at night). The launch picture
    // (Assets Splash, with its dark copy) matches. TrailMap's under mode keeps and puts back these colours as they are.
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        let bg = UIColor { t in
            t.userInterfaceStyle == .dark ? UIColor(red: 13 / 255, green: 20 / 255, blue: 16 / 255, alpha: 1)
                : UIColor(red: 242 / 255, green: 239 / 255, blue: 231 / 255, alpha: 1)
        }
        view.backgroundColor = bg
        webView?.backgroundColor = bg
        webView?.scrollView.backgroundColor = bg
        TFWebView.hideKeyboardBar()
    }
}

final class TFWebView: WKWebView {
    @objc weak var tfUnderlay: UIView?

    // No ^ v Done bar over the keyboard, as in the iPhone's own apps (alex 2026-11-29). The page closes the keyboard
    // with a tap outside the box or the keyboard's own Done / Search key (native.js). Only the page's text view
    // (WKContentView) gets a method of its own; every other view keeps UIResponder's.
    private static var barGone = false
    static func hideKeyboardBar() {
        guard !barGone, let cls = NSClassFromString("WKContentView") else { return }
        let sel = #selector(getter: UIResponder.inputAccessoryView)
        guard let m = class_getInstanceMethod(cls, sel), let types = method_getTypeEncoding(m) else { return }
        barGone = true
        let none: @convention(block) (AnyObject) -> UIView? = { _ in nil }
        let imp = imp_implementationWithBlock(none)
        if !class_addMethod(cls, sel, imp, types) {
            // WKContentView has its own already: swap that one only (class_addMethod refused, so it is the class's own).
            method_setImplementation(m, imp)
        }
    }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if let u = tfUnderlay, u.superview === self, !u.isHidden, u.alpha > 0.01 {
            let p = convert(point, to: u)
            if u.point(inside: p, with: event), let v = u.hitTest(p, with: event) { return v }
        }
        return super.hitTest(point, with: event)
    }
}
