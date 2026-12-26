import Foundation

struct Line: Codable, Equatable { let t: Double; let text: String; var zh: String? }
struct Song: Codable { let id: String; let title: String; let artist: String; let lrc: String; var fp: String?; var del: Bool? }

enum LRC {
    static func isHan(_ s: String) -> Bool { s.range(of: "\\p{Han}", options: .regularExpression) != nil }
    // 同一時間的第二句中文是翻譯
    static func parse(_ text: String) -> [Line] {
        let tag = try! NSRegularExpression(pattern: "\\[(\\d+):(\\d+(?:\\.\\d+)?)\\]")
        var out: [(Int, Line)] = []
        for row in text.components(separatedBy: .newlines) {
            let words = row.replacingOccurrences(of: "\\[[^\\]]*\\]", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
            if words.isEmpty { continue }
            for m in tag.matches(in: row, range: NSRange(row.startIndex..., in: row)) {
                guard let a = Range(m.range(at: 1), in: row), let b = Range(m.range(at: 2), in: row), let x = Double(row[a]), let y = Double(row[b]) else { continue }
                out.append((out.count, Line(t: x * 60 + y, text: words)))
            }
        }
        var lines: [Line] = []
        for (_, l) in out.sorted(by: { $0.1.t != $1.1.t ? $0.1.t < $1.1.t : $0.0 < $1.0 }) {
            if let p = lines.last, p.t == l.t, p.zh == nil, !isHan(p.text), isHan(l.text) { lines[lines.count - 1].zh = l.text } else { lines.append(l) }
        }
        return lines
    }
}

@MainActor final class Library: ObservableObject {
    struct Saved: Codable { var at: Double = 0; var songs: [String: Song] = [:] }
    private struct Reply: Codable { let at: Double?; let songs: [Song]?; let error: String? }
    private struct Config: Codable { let url: String; let key: String }
    @Published private(set) var db = Saved()
    @Published private(set) var note = ""
    private(set) var index = FP.Index()
    private(set) var lines: [String: [Line]] = [:]
    private var busy = false
    private let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("songs.json")

    init() {
        if let d = try? Data(contentsOf: file), let s = try? JSONDecoder().decode(Saved.self, from: d) { db = s }
        build()
    }
    var ready: Int { index.count }
    func build() {
        let ix = FP.Index(); var ls: [String: [Line]] = [:]
        for s in db.songs.values {
            ls[s.id] = LRC.parse(s.lrc)
            if let f = s.fp, !f.isEmpty { ix.add(s.id, FP.unpack(f)) }
        }
        index = ix; lines = ls
    }
    func pull() async {
        guard !busy else { return }
        guard let u = Bundle.main.url(forResource: "config", withExtension: "json"), let d = try? Data(contentsOf: u), let c = try? JSONDecoder().decode(Config.self, from: d), let url = URL(string: c.url) else { note = "缺少設定檔"; return }
        busy = true; defer { busy = false }
        var r = URLRequest(url: url, timeoutInterval: 30)
        r.httpMethod = "POST"; r.setValue("text/plain;charset=utf-8", forHTTPHeaderField: "Content-Type")
        r.httpBody = try? JSONSerialization.data(withJSONObject: ["k": c.key, "op": "list", "since": db.at, "fp": true])
        do {
            let (data, _) = try await URLSession.shared.data(for: r)
            let p = try JSONDecoder().decode(Reply.self, from: data)
            if let e = p.error { note = e == "denied" ? "通關碼不對" : e; return }
            let new = p.songs ?? []
            for s in new { if s.del == true { db.songs[s.id] = nil } else { db.songs[s.id] = s } }
            db.at = p.at ?? db.at; note = ""
            if !new.isEmpty { build(); try? JSONEncoder().encode(db).write(to: file, options: .atomic) }
        } catch { note = db.songs.isEmpty ? "連不上歌詞庫" : "" }
    }
}
