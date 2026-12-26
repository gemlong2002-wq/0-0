import XCTest
@testable import MyLyrics

final class Tests: XCTestCase {
    struct Clip: Codable { let id: String; let at: Double; let pcm: String; let peaks: String }
    struct Fix: Codable { let songs: [String: String]; let clips: [Clip] }
    lazy var fix: Fix = try! JSONDecoder().decode(Fix.self, from: Data(contentsOf: Bundle(for: Tests.self).url(forResource: "fixture", withExtension: "json")!))
    func pcm(_ c: Clip) -> [Float] {
        let b = [UInt8](Data(base64Encoded: c.pcm)!)
        var out: [Float] = []
        for i in stride(from: 0, to: b.count, by: 2) { let u = UInt16(b[i]) + UInt16(b[i + 1]) * 256; out.append(Float(Int16(bitPattern: u)) / 32768) }
        return out
    }

    func testSamePeaksAsMac() {
        for c in fix.clips { XCTAssertEqual(FP.peaks(pcm(c)), FP.unpack(c.peaks)) }
    }
    func testFindsSongAndTime() {
        let ix = FP.Index(); for (k, v) in fix.songs { ix.add(k, FP.unpack(v)) }
        for c in fix.clips {
            let h = ix.find(FP.peaks(pcm(c)))
            XCTAssertEqual(h?.id, c.id); XCTAssertEqual(h?.at ?? -1, c.at, accuracy: 0.06)
            print("RESULT", c.id, h as Any)
        }
        measure { _ = ix.find(FP.peaks(pcm(fix.clips[0]))) }
    }
    func testTracker() {
        var t = Tracker()
        func hit(_ id: String, _ at: Double, _ s: Int, _ n: Int = 0) -> FP.Hit { .init(id: id, at: at, score: s, next: n) }
        t.feed(hit("a", 10, 12), start: 100); XCTAssertNil(t.id) // 分數低要連兩次一致
        t.feed(hit("a", 12.05, 12), start: 102); XCTAssertEqual(t.id, "a"); XCTAssertEqual(t.zero, 89.95, accuracy: 0.01)
        t.feed(hit("b", 5, 11, 10), start: 104); XCTAssertEqual(t.id, "a") // 分不出高下不換
        t.feed(hit("b", 3, 40), start: 106); XCTAssertEqual(t.id, "b") // 很有把握就立刻換歌
        t.feed(hit("b", 60, 40), start: 108); XCTAssertEqual(t.zero, 48, accuracy: 0.01) // 使用者拖動進度
        for _ in 0..<3 { t.feed(nil, start: 110) }; XCTAssertTrue(t.lost)
    }
    func testBilingualLrc() {
        let l = LRC.parse("\u{feff}[ti:x]\n[yt:y]\n[00:01.50]one\n[00:01.50]一\n[00:04.00][01:04.00]two\n[00:09.00]只有中文")
        XCTAssertEqual(l, [Line(t: 1.5, text: "one", zh: "一"), Line(t: 4, text: "two"), Line(t: 9, text: "只有中文"), Line(t: 64, text: "two")])
    }
    @MainActor func testWindowPicture() throws {
        for (i, c) in [("The morning bus is running late again", "早上的公車又遲到了", "I count the lights along the way"), ("A much longer line that keeps going on and on until it has to wrap onto another row", "很長的一句，看會不會超出小視窗的邊界，應該要自動縮小", "next"), ("Only one language", nil, nil)].enumerated() {
            let img = try XCTUnwrap(Floating.image(c.0, c.1, c.2)); XCTAssertNotNil(Floating.frame(c.0, c.1, c.2))
            try UIImage(cgImage: img).pngData()!.write(to: URL(fileURLWithPath: "/tmp/pip\(i).png"))
        }
    }
}
