"""Drives a headless Chromium or Edge over its remote debugging port, with the Python standard library only.

Used by check_screens.py. The browser always gets a new temporary profile folder, so nobody's own browser data or saved
drafts are touched, and only the processes started here are stopped.
"""
import base64
import glob
import http.server
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
import urllib.request

REPOSITORY_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def find_browser_program():
    """The browser named in BROWSER_PROGRAM, a Playwright Chromium build, or Microsoft Edge."""
    candidates = [os.environ.get('BROWSER_PROGRAM', '')]
    local = os.environ.get('LOCALAPPDATA', os.path.expanduser('~/.cache'))
    for pattern in ('ms-playwright/chromium_headless_shell-*/*/*headless-shell*', 'ms-playwright/chromium_headless_shell-*/*/headless_shell*',
                    'ms-playwright/chromium-*/*/chrome*'):
        candidates += [p for p in sorted(glob.glob(os.path.join(local, pattern)), reverse=True) if p.endswith('.exe') or os.access(p, os.X_OK)]
    candidates += [r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
                   '/usr/bin/chromium', '/usr/bin/google-chrome']
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    raise SystemExit('No Chromium or Edge found. Set BROWSER_PROGRAM to the path of one.')


class QuietFileHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=REPOSITORY_ROOT, **kwargs)

    def log_message(self, *args):
        pass


def start_file_server():
    """Serves the repository on a free local port, in a thread that ends with this program. Returns its address."""
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), QuietFileHandler)
    server.daemon_threads = True
    server.handle_error = lambda request, client: None  # the browser drops connections when a page is left
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % server.server_address[1]


class DebuggingSocket:
    """The WebSocket to one page: a request with an id, its reply, and events in between."""

    def __init__(self, address):
        host_and_port, path = address[len('ws://'):].split('/', 1)
        host, port = host_and_port.split(':')
        self.socket = socket.create_connection((host, int(port)), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        self.socket.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                             'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, host_and_port, key)).encode())
        self.unread = b''
        while b'\r\n\r\n' not in self.unread:
            self.unread += self.socket.recv(65536)
        self.unread = self.unread.split(b'\r\n\r\n', 1)[1]

    def read_bytes(self, count):
        while len(self.unread) < count:
            part = self.socket.recv(1 << 20)
            if not part:
                raise ConnectionError('The browser closed the connection.')
            self.unread += part
        out, self.unread = self.unread[:count], self.unread[count:]
        return out

    def send(self, text):
        data = text.encode()
        length = len(data)
        head = b'\x81' + (bytes([0x80 | length]) if length < 126 else
                          b'\xfe' + struct.pack('>H', length) if length < 65536 else b'\xff' + struct.pack('>Q', length))
        # An all-zero mask is allowed and leaves the bytes as they are.
        self.socket.sendall(head + b'\0\0\0\0' + data)

    def receive(self):
        whole = b''
        while True:
            first, second = self.read_bytes(2)
            length = second & 127
            if length == 126:
                length = struct.unpack('>H', self.read_bytes(2))[0]
            elif length == 127:
                length = struct.unpack('>Q', self.read_bytes(8))[0]
            whole += self.read_bytes(length)
            if first & 128:
                return whole.decode('utf-8', 'replace')


NAMED_KEYS = {'Tab': 9, 'Enter': 13, 'Backspace': 8, 'Delete': 46, 'ArrowDown': 40, 'ArrowUp': 38, 'ArrowLeft': 37, 'ArrowRight': 39,
              'Home': 36, 'End': 35, 'Escape': 27}


class HeadlessBrowser:
    def __init__(self, width=1280, height=900):
        self.profile_folder = tempfile.mkdtemp(prefix='screen-check-profile-')
        self.process = subprocess.Popen(
            [find_browser_program(), '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + self.profile_folder, '--no-first-run',
             '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--hide-scrollbars',
             '--lang=en-US', '--window-size=%d,%d' % (width, height), 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port_file = os.path.join(self.profile_folder, 'DevToolsActivePort')
        for _ in range(200):
            if os.path.exists(port_file) and open(port_file).read().strip():
                break
            time.sleep(0.1)
        port = open(port_file).read().split()[0]
        pages = json.load(urllib.request.urlopen('http://127.0.0.1:%s/json/list' % port))
        self.socket = DebuggingSocket(next(p for p in pages if p['type'] == 'page')['webSocketDebuggerUrl'])
        self.next_id = 0
        self.events = []
        self.problems = []  # console errors, exceptions, failed requests
        self.dialog_answers = []  # answers for the next prompts; without one a dialog is accepted
        self.dialogs = []
        for domain in ('Page', 'Runtime', 'Log', 'Network'):
            self.call(domain + '.enable')
        self.set_window(width, height)

    def close(self):
        try:
            self.call('Browser.close')
        except Exception:
            pass
        try:
            self.process.wait(10)
        except subprocess.TimeoutExpired:
            self.process.kill()
        shutil.rmtree(self.profile_folder, ignore_errors=True)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def handle_event(self, message):
        method, data = message.get('method'), message.get('params', {})
        if method == 'Page.javascriptDialogOpening':
            self.dialogs.append((data['type'], data['message']))
            answer = self.dialog_answers.pop(0) if self.dialog_answers else True
            self.send_only('Page.handleJavaScriptDialog', accept=answer is not False, **({'promptText': answer} if isinstance(answer, str) else {}))
        elif method == 'Runtime.exceptionThrown':
            detail = data['exceptionDetails']
            self.problems.append('exception: ' + (detail.get('exception', {}).get('description') or detail.get('text', ''))[:600])
        elif method == 'Runtime.consoleAPICalled' and data['type'] in ('error', 'warning', 'assert'):
            self.problems.append('console %s: %s' % (data['type'], ' '.join(str(a.get('value', a.get('description', ''))) for a in data['args'])[:600]))
        elif method == 'Log.entryAdded' and data['entry']['level'] in ('error', 'warning'):
            self.problems.append('log %s: %s %s' % (data['entry']['level'], data['entry']['text'], data['entry'].get('url', '')))
        self.events.append(method)

    def send_only(self, method, **parameters):
        self.next_id += 1
        self.socket.send(json.dumps({'id': self.next_id, 'method': method, 'params': parameters}))
        return self.next_id

    def call(self, method, **parameters):
        wanted = self.send_only(method, **parameters)
        while True:
            message = json.loads(self.socket.receive())
            if message.get('id') == wanted:
                if 'error' in message:
                    raise RuntimeError('%s: %s' % (method, message['error']))
                return message.get('result', {})
            if 'method' in message:
                self.handle_event(message)

    def set_window(self, width, height, is_phone=False):
        self.call('Emulation.setDeviceMetricsOverride', width=width, height=height, deviceScaleFactor=1, mobile=is_phone)
        self.call('Emulation.setTouchEmulationEnabled', enabled=is_phone)

    def run(self, script, *arguments):
        """Runs an expression, or a function text called with the arguments, and returns its value. Waits for a promise."""
        text = '(%s)(%s)' % (script, ', '.join(json.dumps(a) for a in arguments)) if arguments else script
        out = self.call('Runtime.evaluate', expression=text, returnByValue=True, awaitPromise=True, userGesture=True)
        if 'exceptionDetails' in out:
            detail = out['exceptionDetails']
            raise RuntimeError((detail.get('exception', {}).get('description') or detail['text']) + '\nin: ' + text[:300])
        return out['result'].get('value')

    def open(self, address):
        self.events.clear()
        self.call('Page.navigate', url=address)
        self.wait_until_loaded()

    def reload(self):
        self.events.clear()
        self.call('Page.reload')
        self.wait_until_loaded()

    def wait_until_loaded(self):
        for _ in range(600):
            if 'Page.loadEventFired' in self.events:
                return
            self.run('1')
            time.sleep(0.02)
        raise RuntimeError('The page did not load.')

    def click_at(self, x, y):
        self.call('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y)
        self.call('Input.dispatchMouseEvent', type='mousePressed', x=x, y=y, button='left', clickCount=1)
        self.call('Input.dispatchMouseEvent', type='mouseReleased', x=x, y=y, button='left', clickCount=1)

    def click(self, selector):
        """Scrolls the element into view and clicks its middle. Says what lies on top when something covers it."""
        place = self.run('''async (selector) => {
            let el = typeof selector === 'string' ? document.querySelector(selector) : null;
            if (!el) return { fault: 'missing' };
            // The app brings its results up to date 150 ms after the last change, which can move the page. Nobody finds
            // and clicks the next field that fast, so wait for it first.
            await new Promise(done => setTimeout(done, 170));
            if (!el.isConnected) el = document.querySelector(selector);
            if (!el) return { fault: 'missing' };
            // The page may still be scrolling to something it added: wait until the element stands still.
            let box = null;
            for (let still = 0, tries = 0; still < 2 && tries < 100; tries++) {
                // A panel draws its results again after a pause in typing, which can replace this element.
                if (!el.isConnected) el = document.querySelector(selector);
                if (!el) return { fault: 'missing' };
                el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
                await new Promise(done => setTimeout(done, 8));
                const now = el.getBoundingClientRect();
                still = box && Math.abs(now.top - box.top) < 1 ? still + 1 : 0;
                box = now;
            }
            if (!box.width || !box.height) return { fault: 'not visible' };
            const x = box.left + box.width / 2, y = box.top + box.height / 2;
            const top = document.elementFromPoint(x, y);
            if (!top) return { fault: 'outside the window at ' + Math.round(x) + ',' + Math.round(y) };
            if (top !== el && !el.contains(top) && !top.contains(el)) return { fault: 'covered by ' + top.tagName + '.' + top.className + '#' + top.id };
            return { x, y };
        }''', selector)
        if 'fault' in place:
            raise RuntimeError('%s: %s' % (selector, place['fault']))
        self.click_at(place['x'], place['y'])

    def press(self, key, ctrl=False):
        code = NAMED_KEYS.get(key) or ord(key.upper())
        base = dict(key=key, windowsVirtualKeyCode=code, code=key if key in NAMED_KEYS else 'Key' + key.upper(), modifiers=2 if ctrl else 0)
        text = {'text': '\r'} if key == 'Enter' else {}
        self.call('Input.dispatchKeyEvent', type='keyDown', **base, **text, **({'commands': ['selectAll']} if ctrl and key == 'a' else {}))
        self.call('Input.dispatchKeyEvent', type='keyUp', **base)

    def type_text(self, text):
        """One key press per character, as a person types."""
        for character in text:
            code = ord(character.upper()) if character.isalnum() else {'.': 190, '-': 189, ' ': 32, '/': 191, ',': 188}.get(character, 0)
            self.call('Input.dispatchKeyEvent', type='keyDown', key=character, text=character, unmodifiedText=character, windowsVirtualKeyCode=code)
            self.call('Input.dispatchKeyEvent', type='keyUp', key=character, windowsVirtualKeyCode=code)

    def screenshot(self, path, whole_page=False, clip=None):
        parameters = {'format': 'png'}
        if clip:
            parameters.update(clip=dict(clip, scale=1), captureBeyondViewport=True)
        elif whole_page:
            size = self.call('Page.getLayoutMetrics')['cssContentSize']
            parameters.update(clip=dict(x=0, y=0, width=size['width'], height=min(size['height'], 12000), scale=1), captureBeyondViewport=True)
        with open(path, 'wb') as out:
            out.write(base64.b64decode(self.call('Page.captureScreenshot', **parameters)['data']))
