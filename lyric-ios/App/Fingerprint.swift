import Foundation

// 聲音指紋，和 Mac 助手的 fp.js 同一套算法，改這裡要一起改
enum FP {
    static let rate = 8000.0, n = 1024, hop = 256, near = 5, fan = 6, far = 63
    static let bands = [16, 32, 52, 80, 120, 180, 270, 400]
    struct Peak: Equatable { let t: Int; let f: Int }
    struct Hit { let id: String; let at: Double; let score: Int; let next: Int }

    private static let win = (0..<n).map { 0.5 - 0.5 * cos(2 * Double.pi * Double($0) / Double(n)) }
    private static let co = (0..<n / 2).map { cos(2 * Double.pi * Double($0) / Double(n)) }
    private static let si = (0..<n / 2).map { sin(2 * Double.pi * Double($0) / Double(n)) }
    private static let rev: [Int] = (0..<n).map { i -> Int in
        var r = 0
        for b in 0..<10 where (i >> b) & 1 == 1 { r |= 1 << (9 - b) }
        return r
    }

    static func peaks(_ x: [Float]) -> [Peak] {
        var rows: [[(Double, Int)]] = [], out: [Peak] = []
        var re = [Double](repeating: 0, count: n), im = re, p = 0
        while p + n <= x.count {
            for i in 0..<n { re[rev[i]] = Double(x[p + i]) * win[i]; im[i] = 0 }
            var s = 2
            while s <= n {
                let h = s / 2, k = n / s
                var i = 0
                while i < n {
                    for j in 0..<h {
                        let c = co[j * k], d = -si[j * k], a = i + j, b = a + h
                        let u = re[b] * c - im[b] * d, v = re[b] * d + im[b] * c
                        re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v
                    }
                    i += s
                }
                s *= 2
            }
            var row: [(Double, Int)] = []
            for k in 0..<bands.count - 1 {
                var best = 0.0, at = 0
                for f in bands[k]..<bands[k + 1] { let m = re[f] * re[f] + im[f] * im[f]; if m > best { best = m; at = f } }
                row.append((best, at))
            }
            rows.append(row); p += hop
        }
        guard rows.count > 2 * near else { return [] }
        for t in near..<rows.count - near {
            for k in 0..<bands.count - 1 {
                let m = rows[t][k].0
                guard m > 1e-4 else { continue }
                var top = true
                for i in 1...near where top { if rows[t - i][k].0 >= m || rows[t + i][k].0 > m { top = false } }
                if top { out.append(Peak(t: t, f: rows[t][k].1)) }
            }
        }
        return out
    }

    static func unpack(_ s: String) -> [Peak] {
        guard let d = Data(base64Encoded: s) else { return [] }
        let b = [UInt8](d)
        var out: [Peak] = []
        for i in stride(from: 0, to: b.count - 3, by: 4) {
            let t = Int(b[i]) + Int(b[i + 1]) * 256, f = Int(b[i + 2]) + Int(b[i + 3]) * 256
            out.append(Peak(t: t, f: f))
        }
        return out
    }

    static func hashes(_ p: [Peak], _ f: (UInt32, Int) -> Void) {
        for i in p.indices {
            var j = i + 1, c = 0
            while j < p.count && c < fan {
                let d = p[j].t - p[i].t
                if d > far { break }
                if d >= 1 { c += 1; f(UInt32(p[i].f * 32768 + p[j].f * 64 + d), p[i].t) }
                j += 1
            }
        }
    }

    final class Index {
        private var map: [UInt32: [(Int, Int)]] = [:], ids: [String] = []
        var count: Int { ids.count }
        func add(_ id: String, _ p: [Peak]) {
            let k = ids.count; ids.append(id)
            FP.hashes(p) { h, t in map[h, default: []].append((k, t)) }
        }
        // at：這段聲音的開頭在歌裡第幾秒
        func find(_ p: [Peak]) -> Hit? {
            var n: [Int: [Int: Int]] = [:]
            FP.hashes(p) { h, t in for (k, s) in map[h] ?? [] { n[k, default: [:]][s - t, default: 0] += 1 } }
            var r: [(Int, Int, Int)] = []
            for (k, m) in n {
                var s = 0, o = 0
                for (d, v) in m {
                    let w: Int = m[d + 1] ?? 0
                    if v + w > s { s = v + w; o = v >= w ? d : d + 1 }
                }
                r.append((k, s, o))
            }
            r.sort { $0.1 > $1.1 }
            guard let b = r.first else { return nil }
            return Hit(id: ids[b.0], at: Double(b.2 * FP.hop) / FP.rate, score: b.1, next: r.count > 1 ? r[1].1 : 0)
        }
    }
}

// 連續幾次比對的結果 → 現在是哪首、播到第幾秒
struct Tracker {
    private(set) var id: String?
    private(set) var zero = 0.0 // 歌曲第 0 秒對應的時鐘
    private var guess: (id: String, zero: Double)?
    private var miss = 0
    var lost: Bool { miss >= 3 }
    // start：這段聲音開頭的時鐘
    mutating func feed(_ h: FP.Hit?, start: Double) {
        guard let h, h.score >= 9, Double(h.score) >= Double(h.next) * 1.25 else { miss += 1; guess = nil; return }
        let z = start - h.at
        if h.id == id && abs(z - zero) < 0.35 { zero += (z - zero) * 0.3; miss = 0; guess = nil; return }
        let sure = h.score >= 28 && Double(h.score) >= Double(h.next) * 1.8
        if sure || (guess.map { $0.id == h.id && abs($0.zero - z) < 0.2 } ?? false) { id = h.id; zero = z; miss = 0; guess = nil } else { guess = (h.id, z) }
    }
    mutating func reset() { self = Tracker() }
}
