# 模擬器測試用的假歌詞庫；歌詞是自己編的
import http.server, json
LRC = "[00:01.00]The morning bus is running late again\n[00:01.00]早上的公車又遲到了\n[00:06.00]I count the lights along the way\n[00:06.00]我數著沿路的燈\n[00:30.00]This is a much longer line that has to wrap onto another row\n[00:30.00]這是一句很長、需要換行的歌詞\n[00:40.00]Home before the rain begins"
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length']))); ok = q.get('k') == 'test'
        b = json.dumps({'at': 5, 'songs': [{'id': 'a', 'title': 'Test Song', 'artist': 'Me', 'lrc': LRC, 'del': False}] if q.get('since', 0) < 5 else []} if ok else {'error': 'denied'}).encode()
        s.send_response(200); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
class G(H):
    def do_GET(s):
        f = s.path.split('?')[0].strip('/'); b = json.dumps({'code': 99, 'name': '9.9', 'note': '測試更新', 'file': 'new.apk'}).encode() if f == 'version.json' else open('out-new.apk', 'rb').read()
        s.send_response(200); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
http.server.ThreadingHTTPServer(('0.0.0.0', 8099), G).serve_forever()
