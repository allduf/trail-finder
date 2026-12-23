#if DEBUG
import Foundation
import Metal
import ObjectiveC

// Every picture, depth surface and buffer the graphics card is asked for, counted by kind: for the real iPhone test
// (ios-test/), never in a tester's build. MapLibre's own count (memTextures) showed 83-347 MB on alex's
// iPhone on 2026-12-22 while iOS sent 60 low memory warnings, and the simulator can't say what Metal holds
// (currentAllocatedSize is 0 there), so what isn't in MapLibre's count could not be seen.
enum GpuCount {
    private static let lock = NSLock()
    private static let textures = NSHashTable<AnyObject>.weakObjects(), buffers = NSHashTable<AnyObject>.weakObjects()
    private static var on = false

    // Before the first map: its engine asks the same system device.
    static func start() {
        guard !on, let dev = MTLCreateSystemDefaultDevice(), let cls: AnyClass = object_getClass(dev) else { return }
        on = true
        typealias NewTexture = @convention(c) (AnyObject, Selector, AnyObject) -> UnsafeRawPointer?
        let tex = NSSelectorFromString("newTextureWithDescriptor:")
        if let m = class_getInstanceMethod(cls, tex) {
            let was = unsafeBitCast(method_getImplementation(m), to: NewTexture.self)
            let now: @convention(block) (AnyObject, AnyObject) -> UnsafeRawPointer? = { d, desc in keep(was(d, tex, desc), textures) }
            method_setImplementation(m, imp_implementationWithBlock(now))
        }
        typealias NewBuffer = @convention(c) (AnyObject, Selector, UInt, UInt) -> UnsafeRawPointer?
        let buf = NSSelectorFromString("newBufferWithLength:options:")
        if let m = class_getInstanceMethod(cls, buf) {
            let was = unsafeBitCast(method_getImplementation(m), to: NewBuffer.self)
            let now: @convention(block) (AnyObject, UInt, UInt) -> UnsafeRawPointer? = { d, n, o in keep(was(d, buf, n, o), buffers) }
            method_setImplementation(m, imp_implementationWithBlock(now))
        }
        typealias NewFilled = @convention(c) (AnyObject, Selector, UnsafeRawPointer?, UInt, UInt) -> UnsafeRawPointer?
        let fil = NSSelectorFromString("newBufferWithBytes:length:options:")
        if let m = class_getInstanceMethod(cls, fil) {
            let was = unsafeBitCast(method_getImplementation(m), to: NewFilled.self)
            let now: @convention(block) (AnyObject, UnsafeRawPointer?, UInt, UInt) -> UnsafeRawPointer? = { d, b, n, o in keep(was(d, fil, b, n, o), buffers) }
            method_setImplementation(m, imp_implementationWithBlock(now))
        }
    }
    private static func keep(_ p: UnsafeRawPointer?, _ t: NSHashTable<AnyObject>) -> UnsafeRawPointer? {
        guard let p else { return nil }
        lock.lock(); t.add(Unmanaged<AnyObject>.fromOpaque(p).takeUnretainedValue()); lock.unlock()
        return p
    }
    private static func bytes(_ f: MTLPixelFormat) -> Int {
        switch f {
        case .a8Unorm, .r8Unorm, .stencil8: return 1
        case .rg8Unorm, .r16Float, .depth16Unorm: return 2
        case .rgba16Float, .depth32Float_stencil8: return 8
        case .rgba32Float: return 16
        default: return 4
        }
    }
    // { "kind, size, format, render target, samples": [count, MB] }, the biggest first, with the totals.
    static func now() -> [String: Any] {
        lock.lock()
        let ts = textures.allObjects.compactMap { $0 as? MTLTexture }, bs = buffers.allObjects.compactMap { $0 as? MTLBuffer }
        lock.unlock()
        var by: [String: (Int, Int)] = [:], all = 0
        for t in ts {
            var n = t.width * t.height * max(1, t.depth) * t.arrayLength * max(1, t.sampleCount) * bytes(t.pixelFormat)
            if t.mipmapLevelCount > 1 { n = n * 4 / 3 }
            all += n
            let k = "\(t.width)x\(t.height) f\(t.pixelFormat.rawValue)\(t.usage.contains(.renderTarget) ? " target" : "")\(t.sampleCount > 1 ? " x\(t.sampleCount)" : "")\(t.mipmapLevelCount > 1 ? " mips" : "")"
            let w = by[k] ?? (0, 0)
            by[k] = (w.0 + 1, w.1 + n)
        }
        let held = bs.reduce(0) { $0 + $1.length }
        let top = by.sorted { $0.value.1 > $1.value.1 }.prefix(8).map { "\($0.key): \($0.value.0) = \($0.value.1 / 1_048_576) MB" }
        return ["texMB": all / 1_048_576, "tex": ts.count, "bufMB": held / 1_048_576, "buf": bs.count, "top": top]
    }
}
#endif
