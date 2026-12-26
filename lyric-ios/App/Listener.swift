import AVFoundation

// 麥克風 → 8 kHz → 每 2 秒比對最近 8 秒
final class Listener {
    var onPiece: (([Float], Double) -> Void)? // 聲音、開頭的時鐘
    private let engine = AVAudioEngine(), queue = DispatchQueue(label: "listen")
    private var ring: [Float] = [], end = 0.0, fresh = 0

    func start() throws {
        let s = AVAudioSession.sharedInstance()
        // mixWithOthers：不打斷 YouTube Music；A2DP：接藍牙喇叭時不降成通話音質
        try s.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothA2DP])
        try s.setActive(true)
        let input = engine.inputNode, from = input.outputFormat(forBus: 0)
        guard from.sampleRate > 0, let to = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: FP.rate, channels: 1, interleaved: false), let conv = AVAudioConverter(from: from, to: to) else { throw NSError(domain: "mic", code: 1) }
        ring = []; fresh = 0
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 4096, format: from) { [weak self] buf, when in
            guard let self, let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(buf.frameLength) * FP.rate / from.sampleRate) + 64) else { return }
            var given = false
            conv.convert(to: out, error: nil) { _, st in
                if given { st.pointee = .noDataNow; return nil }
                given = true; st.pointee = .haveData; return buf
            }
            guard let p = out.floatChannelData?[0], out.frameLength > 0 else { return }
            let x = Array(UnsafeBufferPointer(start: p, count: Int(out.frameLength)))
            let stop = AVAudioTime.seconds(forHostTime: when.hostTime) + Double(buf.frameLength) / from.sampleRate
            self.queue.async { self.take(x, stop) }
        }
        engine.prepare(); try engine.start()
    }
    func stop() {
        engine.inputNode.removeTap(onBus: 0); engine.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    private func take(_ x: [Float], _ stop: Double) {
        ring += x; end = stop; fresh += x.count
        let keep = Int(8 * FP.rate)
        if ring.count > keep { ring.removeFirst(ring.count - keep) }
        if fresh >= Int(2 * FP.rate) && ring.count >= Int(4 * FP.rate) { fresh = 0; onPiece?(ring, end - Double(ring.count) / FP.rate) }
    }
}
