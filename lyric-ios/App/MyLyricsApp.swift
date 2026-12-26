import AVFoundation
import SwiftUI

@MainActor final class Player: ObservableObject {
    @Published private(set) var running = false
    @Published private(set) var song: Song?
    @Published private(set) var now = -1
    @Published private(set) var status = "按「開始」，再去 YouTube Music 播歌"
    @AppStorage("zh") var zh = true
    let lib = Library(), float = Floating()
    private let ear = Listener(), work = DispatchQueue(label: "match")
    private var track = Tracker(), timer: Timer?, pulled = Date.distantPast
    var lines: [Line] { song.flatMap { lib.lines[$0.id] } ?? [] }
    static var clock: Double { AVAudioTime.seconds(forHostTime: mach_absolute_time()) }

    init() {
        ear.onPiece = { [weak self] x, start in
            guard let self else { return }
            self.work.async {
                let p = FP.peaks(x)
                Task { @MainActor in self.heard(p, start) }
            }
        }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in // 電話、鬧鐘結束後自動接回
            let ended = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.ended.rawValue
            Task { @MainActor in if ended { self?.relisten() } }
        }
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] n in
            let why = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            Task { @MainActor in if why == AVAudioSession.RouteChangeReason.newDeviceAvailable.rawValue || why == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { self?.relisten() } }
        }
    }
    func toggle() { running ? stop() : start() }
    func start() {
        AVCaptureDevice.requestAccess(for: .audio) { ok in
            Task { @MainActor in
                guard ok else { self.status = "請到「設定 → 我的歌詞」打開麥克風"; return }
                do { try self.ear.start() } catch { self.status = "麥克風打不開，請再按一次"; return }
                self.running = true; self.track.reset(); self.status = self.lib.ready == 0 ? "還沒有聲音指紋，先在 Mac 播過歌" : "聽歌中…"
                self.float.show(self.status, nil, nil); self.float.open()
                self.timer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in Task { @MainActor in self.tick() } }
            }
        }
    }
    func stop() { running = false; timer?.invalidate(); ear.stop(); float.close(); song = nil; now = -1; status = "已停止" }
    private func relisten() { guard running else { return }; ear.stop(); try? ear.start() }
    private func heard(_ p: [FP.Peak], _ start: Double) {
        guard running else { return }
        track.feed(lib.index.find(p), start: start)
        if track.lost {
            if song != nil || status != "聽歌中…" { song = nil; now = -1; status = lib.ready == 0 ? "還沒有聲音指紋，先在 Mac 播過歌" : "聽歌中…"; float.show(status, "沒寫過詞的歌會停在這裡", nil) }
            if Date().timeIntervalSince(pulled) > 60 { pulled = Date(); Task { await lib.pull() } }
        } else if let id = track.id, id != song?.id, let s = lib.db.songs[id] { song = s; now = -2 }
    }
    private func tick() {
        guard song != nil else { return }
        let t = Self.clock - track.zero + 0.2, ls = lines
        let k = (ls.firstIndex { $0.t > t } ?? ls.count) - 1
        if k == now { return }
        now = k
        let next = k + 1 < ls.count ? ls[k + 1].text : nil
        if k >= 0 { float.show(ls[k].text, zh ? ls[k].zh : nil, next) } else { float.show(song?.title ?? "", song?.artist, next) }
    }
}

struct LayerBox: UIViewRepresentable {
    let view: UIView
    func makeUIView(context: Context) -> UIView { view }
    func updateUIView(_ v: UIView, context: Context) {}
}

struct Home: View {
    @StateObject var p = Player()
    @Environment(\.scenePhase) var phase
    let ink = Color(red: 0.06, green: 0.11, blue: 0.48), blue = Color(red: 0.10, green: 0.18, blue: 0.72), sun = Color(red: 1, green: 0.88, blue: 0.30), dim = Color(red: 0.72, green: 0.77, blue: 1)
    var body: some View {
        VStack(spacing: 0) {
            LayerBox(view: p.float.view).aspectRatio(960 / 340, contentMode: .fit).background(blue)
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.song?.title ?? p.status).font(.headline).foregroundColor(.white)
                    Text(p.song?.artist ?? "可辨識 \(p.lib.ready) 首／歌詞 \(p.lib.db.songs.count) 首" + (p.lib.note.isEmpty ? "" : "　\(p.lib.note)")).font(.subheadline).foregroundColor(dim)
                }
                Spacer()
                Toggle("中文", isOn: $p.zh).labelsHidden().tint(sun).accessibilityLabel("中文翻譯")
                Text("中文").foregroundColor(.white)
            }.padding(16).background(ink)
            ScrollViewReader { r in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        ForEach(Array(p.lines.enumerated()), id: \.offset) { i, l in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(l.text).font(i == p.now ? .title2.bold() : .title3).foregroundColor(i == p.now ? sun : dim)
                                if p.zh, let z = l.zh { Text(z).foregroundColor(i == p.now ? .white : dim) }
                            }.id(i)
                        }
                    }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
                }.onChange(of: p.now) { k in withAnimation { r.scrollTo(max(0, k), anchor: .center) } }
            }
            Button { p.toggle() } label: { Text(p.running ? "停止" : "開始").font(.title3.bold()).foregroundColor(ink).frame(maxWidth: .infinity, minHeight: 56).background(sun).cornerRadius(12) }.padding(16)
        }
        .background(blue.ignoresSafeArea())
        .onAppear { p.float.prepare(); p.float.show("我的歌詞", "按「開始」，再去 YouTube Music 播歌", nil) }
        .onChange(of: phase) { if $0 == .active { Task { await p.lib.pull(); p.objectWillChange.send() } } }
        .task { await p.lib.pull(); p.objectWillChange.send() }
    }
}

@main struct MyLyricsApp: App { var body: some Scene { WindowGroup { Home() } } }
