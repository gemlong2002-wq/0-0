import AVKit
import UIKit

// 浮動小視窗：把歌詞畫成影像，交給系統的子母畫面
@MainActor final class Floating: NSObject, ObservableObject, AVPictureInPictureControllerDelegate, AVPictureInPictureSampleBufferPlaybackDelegate {
    @Published private(set) var on = false
    let view = LayerView()
    var onClose: (() -> Void)?
    private var pip: AVPictureInPictureController?
    private var last: (String, String?, String?) = ("", nil, nil)
    nonisolated static let size = CGSize(width: 960, height: 340)

    final class LayerView: UIView {
        override class var layerClass: AnyClass { AVSampleBufferDisplayLayer.self }
        var display: AVSampleBufferDisplayLayer { layer as! AVSampleBufferDisplayLayer }
    }
    func prepare() {
        guard pip == nil, AVPictureInPictureController.isPictureInPictureSupported() else { return }
        view.display.videoGravity = .resizeAspect
        let c = AVPictureInPictureController(contentSource: .init(sampleBufferDisplayLayer: view.display, playbackDelegate: self))
        c.delegate = self; c.requiresLinearPlayback = true; c.canStartPictureInPictureAutomaticallyFromInline = true
        pip = c
    }
    func open() { prepare(); redraw(); pip?.startPictureInPicture() }
    func close() { pip?.stopPictureInPicture() }
    func show(_ line: String, _ zh: String?, _ next: String?) { if last != (line, zh, next) { last = (line, zh, next); redraw() } }
    func redraw() {
        guard let b = Self.frame(last.0, last.1, last.2) else { return }
        if view.display.status == .failed { view.display.flush() }
        view.display.enqueue(b)
    }
    static func image(_ line: String, _ zh: String?, _ next: String?) -> CGImage? {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
        return UIGraphicsImageRenderer(size: size, format: f).image { c in
            UIColor(red: 0.10, green: 0.18, blue: 0.72, alpha: 1).setFill(); c.fill(CGRect(origin: .zero, size: size))
            func text(_ s: String, _ px: CGFloat, _ w: UIFont.Weight, _ col: UIColor, _ y: CGFloat, _ h: CGFloat) {
                let p = NSMutableParagraphStyle(); p.alignment = .center; p.lineBreakMode = .byTruncatingTail
                var z = px // 太長就縮小，最多兩行
                func box(_ z: CGFloat) -> CGRect { (s as NSString).boundingRect(with: CGSize(width: size.width - 48, height: 2000), options: [.usesLineFragmentOrigin], attributes: [.font: UIFont.systemFont(ofSize: z, weight: w), .paragraphStyle: { let q = NSMutableParagraphStyle(); q.alignment = .center; return q }()], context: nil) }
                while z > px * 0.55 && box(z).height > h { z -= 2 }
                let r = box(z), top = y + max(0, (h - r.height) / 2)
                (s as NSString).draw(with: CGRect(x: 24, y: top, width: size.width - 48, height: min(h, r.height + 4)), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: [.font: UIFont.systemFont(ofSize: z, weight: w), .foregroundColor: col], context: nil)
                _ = p
            }
            let yellow = UIColor(red: 1, green: 0.88, blue: 0.30, alpha: 1), dim = UIColor(red: 0.72, green: 0.77, blue: 1, alpha: 1)
            if let zh { text(line, 64, .bold, yellow, 12, 150); text(zh, 48, .medium, .white, 166, 90) } else { text(line, 68, .bold, yellow, 20, 220) }
            if let next { text(next, 36, .regular, dim, 268, 56) }
        }.cgImage
    }
    static func frame(_ line: String, _ zh: String?, _ next: String?) -> CMSampleBuffer? {
        guard let img = image(line, zh, next) else { return nil }
        var pb: CVPixelBuffer?
        CVPixelBufferCreate(nil, Int(size.width), Int(size.height), kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &pb)
        guard let pb else { return nil }
        CVPixelBufferLockBaseAddress(pb, [])
        CGContext(data: CVPixelBufferGetBaseAddress(pb), width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)?.draw(img, in: CGRect(origin: .zero, size: size))
        CVPixelBufferUnlockBaseAddress(pb, [])
        var fd: CMVideoFormatDescription?, sb: CMSampleBuffer?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: pb, formatDescriptionOut: &fd)
        guard let fd else { return nil }
        var tm = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid)
        CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: pb, formatDescription: fd, sampleTiming: &tm, sampleBufferOut: &sb)
        if let sb, let a = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: true), CFArrayGetCount(a) > 0 {
            let d = unsafeBitCast(CFArrayGetValueAtIndex(a, 0), to: CFMutableDictionary.self)
            CFDictionarySetValue(d, Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(), Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
        }
        return sb
    }
    nonisolated func pictureInPictureControllerDidStartPictureInPicture(_ c: AVPictureInPictureController) { Task { @MainActor in on = true } }
    nonisolated func pictureInPictureControllerDidStopPictureInPicture(_ c: AVPictureInPictureController) { Task { @MainActor in on = false; onClose?() } }
    nonisolated func pictureInPictureController(_ c: AVPictureInPictureController, setPlaying playing: Bool) {}
    nonisolated func pictureInPictureControllerTimeRangeForPlayback(_ c: AVPictureInPictureController) -> CMTimeRange { CMTimeRange(start: .negativeInfinity, duration: .positiveInfinity) }
    nonisolated func pictureInPictureControllerIsPlaybackPaused(_ c: AVPictureInPictureController) -> Bool { false }
    nonisolated func pictureInPictureController(_ c: AVPictureInPictureController, didTransitionToRenderSize s: CMVideoDimensions) {}
    nonisolated func pictureInPictureController(_ c: AVPictureInPictureController, skipByInterval i: CMTime, completion done: @escaping () -> Void) { done() }
}
