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
        bridge?.registerPluginInstance(TFFilesPlugin())
    }
}

// Files the page saves (a GPX, a CSV, a calendar file, a picture) do nothing in a web view: native.js sends them here
// instead, as { name, mime, data (base64) }. The file is written to the app's temporary folder and the iPhone's share
// sheet opens with it (Save to Files, AirDrop, Mail, another app).
@objc(TFFilesPlugin)
public class TFFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TFFilesPlugin"
    public let jsName = "TFFiles"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]

    @objc func save(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("No file"); return }
        var name = (call.getString("name") ?? "").components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: "-")
        name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty || name.hasPrefix(".") { name = "trail-finder" + name }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("files", isDirectory: true)
        let url = dir.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
        } catch { call.reject("Couldn't save the file"); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("No screen"); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
            }
            vc.present(sheet, animated: true)
            call.resolve()
        }
    }
}

final class TFWebView: WKWebView {
    @objc weak var tfUnderlay: UIView?

    // Never solid while the phone's map is under the page. Capacitor sets the web view solid again when the page's first
    // load finishes (WebViewDelegationHandler, didFinish and didFail): when that came after the map had opened (the app
    // opened again in Skiing, a slow connection), the page's white covered the map until another sport was picked
    // (alex's iPhone 2026-12-02; 38 of 39 simulator launches 2026-12-22). On the next turn, so the off-and-on of
    // TrailMapPlugin's seeThrough(force:) still goes through.
    override var isOpaque: Bool {
        didSet {
            guard isOpaque, tfUnderlay != nil else { return }
            DispatchQueue.main.async { [weak self] in
                guard let self = self, self.isOpaque, self.tfUnderlay != nil else { return }
                self.isOpaque = false
            }
        }
    }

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
