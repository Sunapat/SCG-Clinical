"""FastAPI contract checks using in-memory image fixtures and a stub stage runner."""
import base64
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from service.app import app
from service import jobs

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.enterContext(patch.object(jobs, 'WORK', directory.name))
        self.enterContext(patch.object(jobs.REGISTRY, '_jobs', {}))
        self.submit = self.enterContext(patch.object(jobs.REGISTRY, 'submit'))

    def upload(self, count=6):
        photos = [('files', (f'fixture-{n}.png', PNG, 'image/png')) for n in range(count)]
        return self.client.post('/jobs', files=photos)

    def test_health(self):
        data = self.client.get('/health').json()
        self.assertTrue(data['ok'])
        self.assertEqual(data['queue'], 0)

    def test_browser_origin(self):
        origin = 'http://127.0.0.1:5173'
        r = self.client.options('/jobs', headers={
            'Origin': origin, 'Access-Control-Request-Method': 'POST'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.headers['access-control-allow-origin'], origin)

    def test_frame_limits(self):
        for count in [5, 13]:
            self.assertEqual(self.upload(count).status_code, 400)
        self.submit.assert_not_called()

    def test_upload_and_status(self):
        for count in [6, 12]:
            r = self.upload(count)
            self.assertEqual(r.status_code, 200, r.text)
            key = r.json()['job_id']
            status = self.client.get(f'/jobs/{key}').json()
            self.assertEqual(status['frames'], count)
            self.assertEqual(status['state'], 'queued')
            self.assertEqual(len(list((self.root/key/'input').glob('*.png'))), count)
            self.assertEqual(self.submit.call_args.args[1], '0')

    def test_unknown_job(self):
        self.assertEqual(self.client.get('/jobs/missing').status_code, 404)

    def test_review_required(self):
        key = self.upload().json()['job_id']
        for endpoint in ['run', 'recut']:
            self.assertEqual(self.client.post(f'/jobs/{key}/{endpoint}', json={}).status_code, 409)
        self.submit.assert_called_once()

    def test_framing_rejection_and_acceptance(self):
        key = self.upload().json()['job_id']
        job = jobs.REGISTRY.get(key)
        job.touch(state='awaiting-framing')
        report = self.root/key/'00_prep'/'framing.json'
        report.parent.mkdir()
        for usable, expected in [(False, 409), (True, 200)]:
            report.write_text(json.dumps({'usable': usable, 'submitted': 6, 'accepted': 6 if usable else 0}))
            r = self.client.post(f'/jobs/{key}/run', json={'strict': True})
            self.assertEqual(r.status_code, expected)
        self.assertEqual(self.submit.call_args.args[1], '1-7')
        self.assertIn('--no-cut', self.submit.call_args.args[2])

    def test_recut_and_artifact(self):
        key = self.upload().json()['job_id']
        jobs.REGISTRY.get(key).touch(state='awaiting-cut', measured=True)
        plane = {'centroid': [0, 5, 0], 'normal': [0, 1, 0]}
        for count, expected in [(3, 400), (1, 200)]:
            r = self.client.post(f'/jobs/{key}/recut', json={'planes': [plane]*count})
            self.assertEqual(r.status_code, expected)
        self.assertEqual(self.submit.call_args.args[1], '5-7')
        target = self.root/key/'07_measure'/'measure.json'
        target.parent.mkdir()
        target.write_text('{"fixture":true}')
        response = self.client.get(f'/jobs/{key}/files/measure.json')
        self.assertEqual(response.json(), {'fixture': True})
        self.assertEqual(response.headers['cache-control'], 'no-store')
