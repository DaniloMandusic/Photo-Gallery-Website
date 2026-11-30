import tempfile
import unittest
import os
from getpass import GetPassWarning
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend.app.auth import AuthConfig, COOKIE, SESSION_SECONDS, password_hash
from backend.app.main import create_app
from backend.app.storage import Storage, connect
from backend.app.hash_password import main as setup_password

PASSWORD = "test-only-owner-password"
ORIGIN = "http://localhost:5173"
CONFIG = AuthConfig(password_hash(PASSWORD), frozenset({ORIGIN}), True)


def login(client):
    client.headers["Origin"] = ORIGIN
    response = client.post("/api/admin/login", json={"password": PASSWORD})
    assert response.status_code == 200, response.text
    return response


class AuthTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.storage = Storage(Path(temp) / "gallery.sqlite3", Path(temp) / "media")
        self.now = 1000
        self.app = create_app(self.storage, CONFIG, clock=lambda: self.now)
        self.client = self.enterContext(TestClient(self.app))
        self.client.headers["Origin"] = ORIGIN

    def test_sessions_logout_expiry_rotation_restart(self):
        self.assertEqual(self.client.get('/api/admin/session').status_code, 401)
        response = login(self.client)
        cookie = response.headers['set-cookie']
        for flag in ('HttpOnly', 'SameSite=strict', 'Path=/api/admin'):
            self.assertIn(flag, cookie)
        for flag in ('Secure', 'Max-Age', 'expires=', 'Domain='):
            self.assertNotIn(flag, cookie)
        old = self.client.cookies.get(COOKIE)
        self.assertEqual(self.client.get('/api/admin/session').status_code, 200)
        login(self.client)
        self.assertEqual(self.client.get('/api/admin/session', headers={'Cookie': f'{COOKIE}={old}'}).status_code, 401)
        current = self.client.cookies.get(COOKIE)
        response = self.client.post('/api/admin/logout')
        self.assertEqual(response.status_code, 200)
        self.assertIn('Max-Age=0', response.headers['set-cookie'])
        self.assertEqual(self.client.delete('/api/admin/albums/test', headers={'Cookie': f'{COOKIE}={current}'}).status_code, 401)
        login(self.client)
        current = self.client.cookies.get(COOKIE)
        with TestClient(create_app(self.storage, CONFIG)) as restarted:
            self.assertEqual(restarted.get('/api/admin/session', headers={'Cookie': f'{COOKIE}={current}'}).status_code, 401)
        self.now += SESSION_SECONDS
        self.assertEqual(self.client.get('/api/admin/session').status_code, 401)
        self.assertEqual(self.client.put('/api/admin/albums/order', json={}).status_code, 401)
        login(self.client)
        self.assertEqual(self.client.get('/api/admin/session').status_code, 200)

    def test_rejected_writes_never_parse_or_touch_storage(self):
        for cookie in ('', 'forged', 'x' * 200):
            with patch('backend.app.cms.connect') as db, patch('backend.app.cms.process_photo') as process, patch('starlette.requests.Request.form') as form:
                for method, path in [('POST', '/api/admin/albums'), ('PUT', '/api/admin/albums/order'), ('DELETE', '/api/admin/albums/cleanup')]:
                    result = self.client.request(method, path, content=b'bad multipart', headers={'Cookie': f'{COOKIE}={cookie}'})
                    self.assertEqual(result.status_code, 401)
                    self.assertEqual(result.headers['cache-control'], 'no-store')
                db.assert_not_called()
                process.assert_not_called()
                form.assert_not_called()
        with connect(self.storage) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM albums').fetchone()[0], 0)
        self.assertEqual(list(self.storage.media.rglob('*.jpg')), [])

    def test_origin_policy_all_mutations(self):
        login(self.client)
        for origin in (None, 'null', 'https://evil.example', ORIGIN + '.evil', ORIGIN + '/'):
            if origin is None:
                self.client.headers.pop('Origin', None)
            else:
                self.client.headers['Origin'] = origin
            for method, path in [('POST', 'login'), ('POST', 'logout'), ('POST', 'albums'), ('PUT', 'albums/order'), ('DELETE', 'albums/test')]:
                response = self.client.request(method, '/api/admin/' + path, json={'password': PASSWORD})
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(self.client.get('/api/admin/session').status_code, 200)
        self.assertEqual(self.client.get('/api/albums').status_code, 200)
        self.client.headers.pop('Origin', None)
        response = self.client.post('/api/admin/logout', headers=[('Origin', ORIGIN), ('Origin', ORIGIN)])
        self.assertEqual(response.status_code, 403)

    def test_environment_defaults_and_interactive_setup(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertFalse(AuthConfig.from_environment().valid())
            os.environ.update(GALLERY_OWNER_PASSWORD_HASH=CONFIG.password_hash, GALLERY_AUTH_LOCAL_HTTP='1')
            local = AuthConfig.from_environment()
            self.assertTrue(local.valid())
            self.assertIn('http://localhost:4173', local.origins)
            self.assertIn('http://127.0.0.1:5173', local.origins)
            os.environ['GALLERY_AUTH_ORIGINS'] = 'http://localhost:5555'
            self.assertEqual(AuthConfig.from_environment().origins, frozenset({'http://localhost:5555'}))
        with patch('backend.app.hash_password.getpass', side_effect=[PASSWORD, PASSWORD]), patch('builtins.print') as output:
            setup_password()
            generated = output.call_args.args[0]
            self.assertNotIn(PASSWORD, generated)
            self.assertNotEqual(generated, CONFIG.password_hash)
            self.assertTrue(AuthConfig(generated, CONFIG.origins, True).valid())
        with patch('backend.app.hash_password.getpass', side_effect=['x', 'x']), patch('builtins.print') as output:
            setup_password()
            config = AuthConfig(output.call_args.args[0], CONFIG.origins, True)
            with TestClient(create_app(self.storage, config)) as client:
                response = client.post('/api/admin/login', headers={'Origin': ORIGIN}, json={'password': 'x'})
                self.assertEqual(response.status_code, 200)
        for entries in ([PASSWORD, 'different'], ['', ''], ['x' * 1025, 'x' * 1025]):
            with patch('backend.app.hash_password.getpass', side_effect=entries), self.assertRaises(SystemExit):
                setup_password()
        with patch('backend.app.hash_password.getpass', side_effect=GetPassWarning), self.assertRaises(SystemExit):
            setup_password()

    def test_throttle_concurrent_and_recovery(self):
        def attempt(_):
            return self.client.post('/api/admin/login', json={'password': 'wrong'}, headers={'X-Forwarded-For': 'different'}).status_code
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(attempt, range(8)))
        self.assertEqual(results.count(401), 5)
        self.assertEqual(results.count(429), 3)
        response = self.client.post('/api/admin/login', json={'password': PASSWORD})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers['Retry-After'], '60')
        self.now += 60
        login(self.client)

    def test_bad_bodies_and_bounded_stream(self):
        for body in (b'', b'not json', b'[]', b'null', b'[' * 2000, b'{"password":1}', b'{"password":""}', b'{"password":"x","extra":1}', b'{"password":"\\ud800"}'):
            response = self.client.post('/api/admin/login', content=body)
            self.assertEqual(response.status_code, 422, body)
            self.assertEqual(response.headers['cache-control'], 'no-store')
        response = self.client.post('/api/admin/login', content=(b'x' * 1024 for _ in range(5)))
        self.assertEqual(response.status_code, 413)

    def test_configuration_fails_closed_public_still_works(self):
        for config in (AuthConfig(), AuthConfig('malformed', CONFIG.origins, True), AuthConfig(CONFIG.password_hash),
                       AuthConfig(CONFIG.password_hash, CONFIG.origins),
                       AuthConfig(CONFIG.password_hash, frozenset({'https://gallery.example'}), True),
                       AuthConfig(CONFIG.password_hash, frozenset({'http://evil.example'}), True)):
            with TestClient(create_app(self.storage, config)) as client:
                self.assertEqual(client.get('/api/albums').status_code, 200)
                self.assertEqual(client.get('/api/health').status_code, 200)
                self.assertEqual(client.get('/api/admin/session').status_code, 503)
                self.assertEqual(client.post('/api/admin/login', json={'password': PASSWORD}).status_code, 503)
                self.assertEqual(client.delete('/api/admin/albums/test').status_code, 503)

    def test_production_cookie_and_origin(self):
        config = AuthConfig(CONFIG.password_hash, frozenset({'https://gallery.example'}))
        with TestClient(create_app(self.storage, config), base_url='https://gallery.example') as client:
            response = client.post('/api/admin/login', headers={'Origin': 'https://gallery.example'}, json={'password': PASSWORD})
            self.assertEqual(response.status_code, 200)
            self.assertIn('Secure', response.headers['set-cookie'])
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertEqual(client.get('/api/admin/session').status_code, 200)
            self.assertEqual(client.put('/api/admin/albums/order', headers={'Origin': 'https://gallery.example'}, json={'ids': [], 'previous': []}).status_code, 200)
            response = client.post('/api/admin/logout', headers={'Origin': 'https://gallery.example'})
            self.assertIn('Secure', response.headers['set-cookie'])

    def test_sessions_bounded(self):
        # Successful logins also consume the throttle; advance a controlled clock.
        for _ in range(35):
            self.now += 61
            self.client.cookies.clear()
            login(self.client)
        auth = next(item.kwargs['auth'] for item in self.app.user_middleware if 'auth' in item.kwargs)
        self.assertEqual(len(auth.sessions), 32)
